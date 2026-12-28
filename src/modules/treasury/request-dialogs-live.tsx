"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, approveTreasuryRequest, getTreasuryRequest, rejectTreasuryRequest, type ApiTreasuryRequest, type ApiTreasuryRequestDetail } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { treasuryCan } from "./frame"
import { clock, useLiveText } from "./live-parts"
import { CodeLine, KvRows, ltr, Note, num } from "./parts"
import { RequestBadge, isWithdrawn, useRequestText } from "./requests-live"

const WIDTH = "sm:max-w-140"
const ICON = { discount: "receipt-discount", cancel_receipt: "receipt-minus", reprint: "printer" } as const
const CARD = ["mada", "card", "applepay"]
const pctText = (n: number) => ltr(`${num(n, 1)}%`)

/** The words of a refusal, or null when it is not one of ours (the decision failed). */
function useRefusal() {
  const t = useTranslations("treasuryChecks.req.live")
  const { sar } = useLiveText()
  return (e: unknown, r: ApiTreasuryRequest): string | null => {
    if (!(e instanceof ApiError)) return null
    switch (e.code) {
      case "already_decided":
        return t("alreadyDecided")
      case "own_request":
        return t("ownRequest")
      case "took_part":
        return t("tookPart")
      case "over_limit":
        return t("overLimit")
      case "invoice_changed":
        return t("changed")
      case "over_balance":
        return t("overBalance")
      case "payment_cancelled":
        return t("paymentCancelled")
      case "payment_refunded":
        return t("paymentRefunded")
      case "shift_closed":
        return t("shiftClosed")
      case "shift_cash_short":
        return t("shiftShort", { amount: sar(r.amount) })
      default:
        return null
    }
  }
}

/** What the invoice looks like after the refusal: these read the request again, so the dialog shows the new amounts or the decision. */
const STALE: readonly string[] = ["already_decided", "invoice_changed", "over_balance", "payment_cancelled", "over_limit"]

/** Under the rows of a discount and a copy: this person's limit, or who it goes to above it. */
function LimitNote({ d }: { d: ApiTreasuryRequestDetail }) {
  const t = useTranslations("treasuryChecks.req.live")
  if (d.can === "send_on" && d.next_role) {
    if (d.type === "reprint") return <Note tone="warning">{t("overCopy", { n: d.copy_no ?? 0, limit: d.limit ?? 0, role: d.next_role })}</Note>
    if (d.type === "cancel_receipt") return <Note tone="warning">{t("overCancel", { role: d.next_role })}</Note>
    return <Note tone="warning">{t("overNote", { pct: pctText(d.now.percent ?? 0), limit: pctText(d.limit ?? 0), role: d.next_role })}</Note>
  }
  if (d.type === "reprint") return <Note>{t("copyNote", { n: d.copy_no ?? 0 })}</Note>
  if (d.type === "cancel_receipt") return null
  return <Note>{d.limit !== null && d.next_role ? t("limitNote", { pct: pctText(d.limit), role: d.next_role }) : t("noLimitNote")}</Note>
}

/** What cancelling the receipt does with the money: cash stays or leaves the drawer; a card is paid back by a service that is not connected. */
function MoneyNote({ r }: { r: ApiTreasuryRequest }) {
  const t = useTranslations("treasuryChecks.req.live")
  const tc = useTranslations("treasuryChecks.dlg.cancel")
  const ta = useTranslations("common.availability")
  const { sar, firstOf } = useLiveText()
  const method = r.receipt?.method ?? "cash"
  const amount = sar(r.amount)
  if (CARD.includes(method))
    return (
      <Note tone="warning">
        {t("noteCard", { amount, method })} <span className="block font-medium">{ta("thirdParty")}</span>
      </Note>
    )
  if (method === "transfer") return <Note tone="warning">{t("noteTransfer", { amount })}</Note>
  if (r.cash_returned) return <Note tone="warning">{t("noteCashBack", { amount })}</Note>
  return <Note tone="warning">{r.reason === "wrong_patient" ? tc("noteCash", { first: firstOf(r.asked_by), sex: "other" }) : t("noteCashKept")}</Note>
}

/**
 * One request: Review with approve (or send on, above this person's limit) and reject for a person who may decide it, and the same request to read for
 * everybody else. It opens with the row and reads the request with the amounts of the invoice as they are now; nothing can be approved before they show.
 */
export function RequestLive({ row, onOpenChange, onDecided }: { row: ApiTreasuryRequest; onOpenChange: (open: boolean) => void; onDecided: () => void }) {
  const t = useTranslations("treasuryChecks.req")
  const tl = useTranslations("treasuryChecks.req.live")
  const td = useTranslations("treasuryChecks.dlg.discount")
  const tc = useTranslations("treasuryChecks.dlg.cancel")
  const tx = useTranslations("treasuryChecks.dlg.diff")
  const tt = useTranslations("treasuryChecks.toast")
  const ta = useTranslations("common.availability")
  const { sar, minus, who, named, firstOf } = useLiveText()
  const text = useRequestText()
  const dates = useDates()
  const refusal = useRefusal()
  const [detail, setDetail] = React.useState<ApiTreasuryRequestDetail | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState<"approve" | "reject" | null>(null)
  const [refused, setRefused] = React.useState<string | null>(null)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    getTreasuryRequest(row.id, ctl.signal).then(
      (res) => {
        if (ctl.signal.aborted) return
        setDetail(res.data)
        setFailed(false)
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [row.id, tick])

  const r: ApiTreasuryRequest = detail ?? row
  const receipt = ltr(text.paper(r))

  const said = (d: ApiTreasuryRequestDetail, kind: "approve" | "reject"): [string, string] => {
    if (d.status === "waiting") return [tl("sentOn", { role: d.waits_for ?? "admin" }), tl("sentOnText", { id: ltr(d.no) })]
    if (d.type === "discount") return [tt(kind === "approve" ? "discountApproved" : "discountRejected"), tt(kind === "approve" ? "discountApprovedText" : "discountRejectedText", { no: ltr(d.invoice.no), amount: sar(d.now.share) })]
    if (d.type === "reprint")
      return kind === "approve"
        ? [tl("reprintApproved", { n: d.copy_no ?? 0 }), tl("reprintApprovedText", { name: firstOf(d.asked_by) })]
        : [tl("reprintRejected", { n: d.copy_no ?? 0 }), tl("reprintRejectedText", { receipt })]
    if (kind === "reject") return [tt("cancelRejected"), tt("cancelRejectedText", { receipt })]
    const card = CARD.includes(d.receipt?.method ?? "")
    return [tt("receiptCancelled"), `${tl("cancelledText", { receipt })}${card ? ` · ${ta("thirdParty")}` : ""}`]
  }

  const decide = (kind: "approve" | "reject") => {
    if (busy || !detail) return
    const words = note.trim()
    if (kind === "reject" && !words) return setTried(true)
    setRefused(null)
    setBusy(kind)
    const call = kind === "approve" ? approveTreasuryRequest(r.id, { note: words || null, left: detail.now.left }) : rejectTreasuryRequest(r.id, words)
    call.then(
      ({ data }) => {
        const [title, description] = said(data, kind)
        toast.success(title, { description })
        onOpenChange(false)
        onDecided()
      },
      (e: unknown) => {
        setBusy(null)
        const known = refusal(e, r)
        if (!known) return toast.error(tl("decisionFailed"), { description: tl("failedText"), retry: () => decide(kind) })
        setRefused(known)
        if (e instanceof ApiError && STALE.includes(e.code)) {
          setTick((n) => n + 1)
          onDecided()
        }
      }
    )
  }

  const review = r.status === "waiting" && treasuryCan("approve") && (detail ? detail.can !== null : r.can_review)
  const askedAt = `${who(r.asked_by)} · ${r.asked_today ? clock(r.asked_at) : dates.dayMonth(r.asked_at)}`
  const why = <bdi key="w">{r.details ? `${text.reason(r)} · ${r.details}` : text.reason(r)}</bdi>
  const name = <bdi key="p">{named(r.patient)}</bdi>
  const paid = `${sar(r.amount)} · ${tl("method", { method: r.receipt?.method ?? "cash" })}`

  const rows = (): [React.ReactNode, React.ReactNode, ("warning" | "success")?][] => {
    if (!review) {
      const amount = text.amount(r)
      const list: [React.ReactNode, React.ReactNode, ("warning" | "success")?][] = [
        [t("col.target"), <CodeLine key="t" code={text.paper(r)}>{sar(text.total(r))}</CodeLine>],
        [tc("patient"), name],
      ]
      if (amount !== null) list.push([t("col.amount"), amount])
      if (r.copy_no !== null) list.push([tl("copy"), tl("copyValue", { n: r.copy_no })])
      list.push([t("col.reason"), why], [td("askedBy", { sex: "other" }), askedAt], [tl("status"), <RequestBadge key="s" r={r} />])
      if (r.decided_by && r.status !== "logged") list.push([tl("decidedBy"), `${who(r.decided_by)}${r.decided_at ? ` · ${dates.dayMonth(r.decided_at)} ${clock(r.decided_at)}` : ""}`])
      if (isWithdrawn(r)) list.push([tl("note"), tl("withdrawn")])
      if (r.decision_note) list.push([r.status === "rejected" ? tl("rejectedWhy") : tl("note"), <bdi key="n">{r.decision_note}</bdi>])
      return list
    }
    if (r.type === "discount") {
      const now = detail?.now ?? { share: r.invoice.share, amount: r.amount, percent: r.percent }
      return [
        [td("invoice"), <CodeLine key="i" code={r.invoice.no}>{sar(now.share)}</CodeLine>],
        [td("discount"), `${now.percent === null ? "" : `${pctText(now.percent)} · `}${minus(now.amount / 100)}`],
        [td("newTotal"), sar(Math.max(0, now.share - now.amount))],
        [
          td("askedBy", { sex: "other" }),
          <bdi key="a">
            {who(r.asked_by)} · {why}
          </bdi>,
        ],
      ]
    }
    const list: [React.ReactNode, React.ReactNode][] = [
      [tc("patient"), name],
      [tc("amount"), paid],
    ]
    if (r.type === "reprint") list.push([tl("copy"), tl("copyValue", { n: r.copy_no ?? 0 })])
    return [...list, [tc("reason"), why], [tc("askedBy", { sex: "other" }), askedAt]]
  }

  const sendOn = detail?.can === "send_on" && detail.next_role
  const approveLabel = sendOn ? tl("sendTo", { role: sendOn }) : r.type === "discount" ? td("approve") : r.type === "reprint" ? tl("approveReprint") : tc("confirm")
  const cancels = r.type === "cancel_receipt"
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon={ICON[r.type]}
      tone={review && cancels ? "destructive" : undefined}
      title={!review || r.type === "reprint" ? text.title(r) : cancels ? tc("title") : td("title")}
      description={review ? <CodeLine code={r.no}>{r.type === "discount" ? named(r.patient) : receipt}</CodeLine> : <bdi dir="ltr">{r.no}</bdi>}
      width={WIDTH}
      secondary={
        review ? (
          <Button variant="outline" onClick={() => decide("reject")} loading={busy === "reject"} disabled={!detail || busy === "approve"}>
            {td("reject")}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tx("close")}
          </Button>
        )
      }
      primary={
        review ? (
          <Button data-flow="tr-dc-approve" variant={cancels && !sendOn ? "destructive" : undefined} onClick={() => decide("approve")} loading={busy === "approve"} disabled={!detail || busy === "reject"}>
            {approveLabel}
          </Button>
        ) : undefined
      }
    >
      <div data-flow="tr-dc-summary">
        <KvRows boxed rows={rows()} />
      </div>
      {review && (
        <>
          {cancels && <MoneyNote r={r} />}
          {detail?.changed && !refused && <Note tone="warning">{tl("changed")}</Note>}
          {detail ? (
            <div data-flow="tr-dc-limit" className="empty:hidden">
              <LimitNote d={detail} />
            </div>
          ) : failed ? (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <Note tone="destructive">{tl("detailFailed")}</Note>
              </div>
              <Button variant="outline" size="sm" onClick={() => setTick((n) => n + 1)}>
                {tl("retry")}
              </Button>
            </div>
          ) : (
            <Skeleton className="h-10 w-full rounded-lg" />
          )}
          <Field label={td("note")} error={tried && !note.trim() ? tl("errReject", { name: firstOf(r.asked_by) }) : undefined}>
            <Input data-flow="tr-dc-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={td("optional")} />
          </Field>
        </>
      )}
      {refused && <Note tone="destructive">{refused}</Note>}
    </ResponsiveDialog>
  )
}
