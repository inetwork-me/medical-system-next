"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, askSalesCancel, getSalesReturnable, returnSaleItem, type ApiSalesCancelReason, type ApiSalesReturnable } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Radios, Shown, WIDTH, useDialogActions, usePaidBy, type Open } from "./dialog-parts-live"
import { codeOf, useSalesLive } from "./live"
import { KvRows, Note, ltr } from "./parts"

/* Returns at the counter and the cancelled receipt on the API (SAL-01). */

const SEARCH_WAIT = 300
/** What the API gives back to a card (D543). */
const CARD_METHODS: ApiSalesReturnable["paid_by"] = ["card", "mada", "applepay"]
type Refund = "cash" | "card" | "points" | "credit"

/**
 * Return items: one item of a receipt of this branch and how many packs of it. The server works out the refund from what was really paid. Above the refund
 * limit the money and the packs wait for the approval.
 */
export function ReturnLive({ onOpenChange, treasury, onReturned }: Open & { treasury: boolean; onReturned: () => void }) {
  const t = useTranslations("sales.dialog.return")
  const tc = useTranslations("sales.counter")
  const tv = useTranslations("sales.counter.live")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const tp = useTranslations("treasury.pay")
  const av = useTranslations("common.availability")
  const { money, named, longDay, clock } = useSalesLive()
  const saveKey = useRequestKey()
  const paidBy = usePaidBy()
  const [text, setText] = React.useState("")
  const [found, setFound] = React.useState<{ key: string; data: ApiSalesReturnable | null } | null>(null)
  const [failed, setFailed] = React.useState("")
  const [round, setRound] = React.useState(0)
  const [picked, setPicked] = React.useState<number | null>(null)
  const [count, setCount] = React.useState(1)
  const [to, setTo] = React.useState<Refund>("cash")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [cancelling, setCancelling] = React.useState(false)
  const key = text.trim().toUpperCase()
  const long = key.length >= 4
  const known = found?.key === key

  React.useEffect(() => {
    if (!long) return
    const c = new AbortController()
    const done = (data: ApiSalesReturnable | null) => {
      if (c.signal.aborted) return
      setFound({ key, data })
      setFailed("")
    }
    const timer = window.setTimeout(() => {
      getSalesReturnable(key, c.signal).then(
        (res) => done(res.data),
        (e: unknown) => {
          if (e instanceof ApiError && e.status === 404) return done(null)
          if (!c.signal.aborted) setFailed(key)
        }
      )
    }, SEARCH_WAIT)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [key, long, round])

  const r = long && known ? (found?.data ?? null) : null
  const searching = long && !known && failed !== key
  const item = r ? (r.items.find((x) => x.product_id === picked) ?? r.items.find((x) => !x.medicine && x.left > 0) ?? r.items[0]) : undefined
  const qty = item ? Math.min(Math.max(1, count), Math.max(1, item.left)) : 1
  const amount = item?.amounts[qty - 1] ?? 0
  const byCard = !!r?.paid_by.some((m) => CARD_METHODS.includes(m))
  const method = to === "card" && byCard ? "card" : "cash"

  const errReceipt = (): string | undefined => {
    if (!r) return t("errReceipt", { id: ltr(key || "—") })
    if (r.cancelled) return t("cancelled")
    if (r.too_late) return t("tooLate", { n: r.days })
    if (!item) return t("noItems")
    if (r.items.every((x) => x.left <= 0)) return t("done")
    if (item.medicine) return t("errMedicine", { name: named(item) })
    return item.left <= 0 ? t("itemDone", { name: named(item) }) : undefined
  }
  const err = errReceipt()
  // A receipt that was found says at once why nothing of it can come back; a wrong number does when the person goes on.
  const shown = err && (r || tried) && !searching ? err : undefined

  const again = () => setRound((n) => n + 1)
  const refund = () => {
    setTried(true)
    if (err || !r || !item || saving) return
    const input = { receipt: r.no, product_id: item.product_id, qty, method: method as "cash" | "card", expected: amount }
    setSaving(true)
    returnSaleItem({ ...input, request_key: saveKey(input) }).then(
      ({ data }) => {
        // Without a credit note the points paid for it, and they went back.
        const note = data.credit_note ? { description: tt("refundedText", { id: ltr(data.credit_note) }) } : undefined
        if (data.state === "requested") toast.info(t("waiting"), note)
        else toast.success(tt("refunded", { amount: money(data.amount) }), note)
        onReturned()
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        switch (codeOf(e)) {
          case "no_open_shift":
            return void toast.warning(tp("refundNoShift"))
          case "shift_cash_short":
            return void toast.warning(tp("refundShort"))
          case "card_not_paid":
            setTo("cash")
            return void toast.warning(t("cardUnpaid"))
          case "receipt_missing":
          case "too_late":
          case "not_on_receipt":
          case "medicine":
          case "nothing_to_credit":
          case "already_returned":
          case "amount_changed":
          case "payment_cancelled":
            toast.warning(t("changed"))
            return again()
        }
        toast.error(t("failed"), { description: tv("retryText"), retry: refund })
      }
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: refund, label: t("refund", { amount: money(amount) }), saving, disabled: searching })

  // A receipt entered by mistake isn't returned but cancelled: Treasury decides, and it stays in the log.
  if (cancelling && r) return <CancelReceiptLive sale={r} treasury={treasury} onOpenChange={onOpenChange} />

  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="refresh" title={t("title")} description={t("sub")} width={WIDTH} {...a}>
      <Field label={t("receipt")} error={shown}>
        <Input
          dir="ltr"
          autoFocus
          autoComplete="off"
          maxLength={40}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setPicked(null)
            setCount(1)
            setTo("cash")
            setTried(false)
          }}
          startIcon={<Icon name="scan-barcode" size={16} />}
        />
      </Field>
      {searching && <Skeleton className="h-20 rounded-[10px]" />}
      {long && !known && failed === key && (
        <div className="flex flex-col gap-2">
          <Note tone="destructive">{t("loadFailed")}</Note>
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => {
              setFailed("")
              again()
            }}
          >
            {tv("retry")}
          </Button>
        </div>
      )}
      {r && r.items.length > 1 && (
        <Field label={t("pick")} required>
          {() => (
            <Radios
              label={t("pick")}
              value={String(item?.product_id ?? "")}
              onChange={(v) => {
                setPicked(Number(v))
                setCount(1)
              }}
              options={r.items.map((x) => ({ value: String(x.product_id), title: named(x), description: `${x.left} / ${x.sold}`, disabled: x.left <= 0 }))}
            />
          )}
        </Field>
      )}
      {r && item && (
        <KvRows
          boxed
          rows={[
            [t("item"), t("unopened", { name: named(item) })],
            [t("bought"), t("boughtText", { when: `${longDay(r.sold_at)} ${clock(r.sold_at)}`, how: paidBy(r.paid_by, t) })],
          ]}
        />
      )}
      {!err && item && item.left > 1 && (
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 text-sm font-medium text-foreground">{tc("qty", { name: named(item) })}</span>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="icon" className="size-8" disabled={qty <= 1 || saving} aria-label={ta("decrease", { name: named(item) })} onClick={() => setCount(qty - 1)}>
              <Icon name="minus" size={16} />
            </Button>
            <span className="w-5 text-center text-sm tabular-nums">{qty}</span>
            <Button variant="outline" size="icon" className="size-8" disabled={qty >= item.left || saving} aria-label={ta("increase", { name: named(item) })} onClick={() => setCount(qty + 1)}>
              <Icon name="add" size={16} />
            </Button>
          </div>
        </div>
      )}
      <Field label={t("refundTo")} required>
        {() => (
          <Radios
            label={t("refundTo")}
            value={method as Refund}
            onChange={setTo}
            options={[
              { value: "cash" as Refund, title: t("cash") },
              ...(byCard ? [{ value: "card" as Refund, title: t("card"), description: av("thirdParty") }] : []),
              { value: "points" as Refund, title: t("points"), description: av("notAvailable"), disabled: true },
              { value: "credit" as Refund, title: t("credit"), description: av("notAvailable"), disabled: true },
            ]}
          />
        )}
      </Field>
      <Note tone="warning">{t("rule")}</Note>
      {tried && err && !searching && <Note tone="destructive">{t("errFix")}</Note>}
      <Button variant="outline" className="w-full" disabled={!r || r.cancelled || saving} onClick={() => setCancelling(true)}>
        {ta("askCancel")}
      </Button>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Cancel a receipt */

const WHY: ApiSalesCancelReason[] = ["wrong_customer", "paid_twice", "wrong_items"]
const WHY_KEY = { wrong_customer: "wrongCustomer", paid_twice: "paidTwice", wrong_items: "wrongItems" } as const

/** Cancel a receipt entered by mistake: always a request somebody else decides. The receipt stays in the log and the packs come back when it is approved. */
export function CancelReceiptLive({ onOpenChange, sale, treasury, onAsked }: Open & { sale: Pick<ApiSalesReturnable, "no" | "invoice_no" | "sold_at" | "total" | "paid_by" | "seller">; treasury: boolean; onAsked?: () => void }) {
  const t = useTranslations("sales.dialog.cancelReceipt")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const tr = useTranslations("sales.dialog.return")
  const tb = useTranslations("billing.req.live")
  const tv = useTranslations("sales.counter.live")
  const { money, named, clock } = useSalesLive()
  const saveKey = useRequestKey()
  const paidBy = usePaidBy()
  const [why, setWhy] = React.useState<ApiSalesCancelReason | "">("")
  const [details, setDetails] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)
  const errReason = !why ? t("errReason") : undefined
  const words = (code: string | null): string | null => {
    switch (code) {
      case "already_waiting":
        return t("already", { id: ltr(sale.invoice_no) })
      case "payment_cancelled":
        return tr("cancelled")
      case "payment_refunded":
        return tb("paymentRefunded")
      case "shift_closed":
        return tb("shiftClosed")
      case "nothing_to_credit":
        return tr("done")
      default:
        return null
    }
  }
  const send = () => {
    setTried(true)
    if (!why || saving) return
    const input = { reason: why, details: details.trim() || null }
    setSaving(true)
    setRefused(null)
    askSalesCancel(sale.no, { ...input, request_key: saveKey(input) }).then(
      ({ data }) => {
        const id = ltr(data.request_no)
        toast.success(tt("cancelSent"), { description: treasury ? tt("cancelSentText", { id }) : tt("cancelSentManager", { id }) })
        onAsked?.()
        onOpenChange(false)
      },
      (e: unknown) => {
        setSaving(false)
        const known = words(codeOf(e))
        if (known) setRefused(known)
        else toast.error(t("failed"), { description: tv("retryText"), retry: send })
      }
    )
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: send, label: ta("sendRequest"), saving, disabled: !!refused })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="receipt-minus" title={t("title")} description={<bdi>{t("sub", { id: ltr(sale.invoice_no), amount: money(sale.total) })}</bdi>} width={WIDTH} {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("sale")}>{t("saleValue", { amount: money(sale.total), how: paidBy(sale.paid_by, t), time: clock(sale.sold_at) })}</Shown>
        <Shown label={t("cashier")}>{sale.seller ? named(sale.seller) : "—"}</Shown>
      </div>
      <Field label={t("reason")} required error={tried ? errReason : undefined}>
        {() => <Segmented value={why as ApiSalesCancelReason} onValueChange={setWhy} aria-label={t("reason")} className="w-full *:flex-1" options={WHY.map((w) => ({ value: w, label: t(WHY_KEY[w]) }))} />}
      </Field>
      <Field label={t("details")} labelEnd={<span className="text-xs text-muted-foreground">{t("optional")}</span>}>
        <Textarea rows={2} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
      </Field>
      {refused ? (
        <Note tone="warning">{refused}</Note>
      ) : tried && errReason ? (
        <Note tone="destructive">{t("errFix")}</Note>
      ) : (
        <Note tone="warning" icon="warning-2">
          {treasury ? t("note") : t("noteManager")}
        </Note>
      )}
    </ResponsiveDialog>
  )
}
