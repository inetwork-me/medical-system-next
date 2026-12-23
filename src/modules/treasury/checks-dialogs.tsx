"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { person } from "./data"
import type { Resolution, TerminalMatch, TreasuryRequest } from "./checks-data"
import { approveRequest, forwardRequest, rejectRequest, resolveDifference, termDiff } from "./checks-store"
import { DISCOUNT_LIMIT_PCT, discountPct, round2 } from "./rules"
import { CodeLine, KvRows, Note, ltr, num, useTreasuryText } from "./parts"

/*
 * Treasury checks dialogs (Figma "Treasury · Overlays"): Discount request, Cancel a receipt, Check a difference.
 * Desktop / tablet = centred dialog (560), mobile = bottom sheet. Every confirm swaps to its toast; errors show on the
 * field plus a destructive strip, never as a toast.
 */

type Open = { onOpenChange: (open: boolean) => void }
const W = "sm:max-w-140"
const sexOf = (id: string) => (person(id).f ? "f" : "m")

/** Note typed in "Your note" (kept with the decision, in both languages as typed). */
const noteOf = (s: string) => (s.trim() ? { en: s.trim(), ar: s.trim() } : undefined)

/** "Discount · 10%" / "Discount · SAR 150". */
export function useRequestTitle() {
  const t = useTranslations("treasuryChecks.req.type")
  const { money } = useTreasuryText()
  return (r: TreasuryRequest) =>
    r.type === "discount" ? (r.pct ? t("discountPct", { n: r.pct }) : t("discountFixed", { amount: money(r.fixed ?? 0, { whole: true }) })) : t(r.type)
}

/* ------------------------------------------------------------------ Discount request */

export function DiscountDialog({ request: r, onOpenChange }: Open & { request: TreasuryRequest }) {
  const t = useTranslations("treasuryChecks.dlg.discount")
  const tt = useTranslations("treasuryChecks.toast")
  const { b, money, minus, name } = useTreasuryText()
  const [note, setNote] = React.useState("")
  const total = r.targetTotal ?? 0
  const off = Math.abs(r.amount ?? 0)
  const pct = r.pct ?? discountPct(off, total)
  const over = pct > DISCOUNT_LIMIT_PCT
  const newTotal = round2(total - off)
  const approve = () => {
    if (over) {
      forwardRequest(r.id, noteOf(note))
      toast.success(tt("discountForwarded"), { description: tt("discountForwardedText", { id: ltr(r.id) }) })
    } else {
      approveRequest(r.id, noteOf(note))
      toast.success(tt("discountApproved"), { description: tt("discountApprovedText", { no: ltr(r.target), amount: money(newTotal) }) })
    }
    onOpenChange(false)
  }
  const reject = () => {
    rejectRequest(r.id, noteOf(note))
    toast.success(tt("discountRejected"), { description: tt("discountRejectedText", { no: ltr(r.target), amount: money(total) }) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="receipt-discount"
      title={t("title")}
      description={<CodeLine code={r.id}>{b(r.patient)}</CodeLine>}
      width={W}
      secondary={
        <Button variant="outline" onClick={reject}>
          {t("reject")}
        </Button>
      }
      primary={
        <Button data-flow="tr-dc-approve" onClick={approve}>
          {over ? t("forward") : t("approve")}
        </Button>
      }
    >
      <div data-flow="tr-dc-summary">
        <KvRows
          boxed
          rows={[
            [t("invoice"), <CodeLine key="i" code={r.target}>{money(total)}</CodeLine>],
            [t("discount"), `${ltr(`${num(pct, 1)}%`)} · ${minus(off)}`],
            [t("newTotal"), money(newTotal)],
            [t("askedBy", { sex: sexOf(r.askedBy) }), `${name(r.askedBy)}${r.askedNote ? ` · ${b(r.askedNote)}` : ""}`],
          ]}
        />
      </div>
      <div data-flow="tr-dc-limit">{over ? <Note tone="warning">{t("overNote", { pct: num(pct, 1) })}</Note> : <Note>{t("limitNote")}</Note>}</div>
      <Field label={t("note")}>
        <Input data-flow="tr-dc-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("optional")} />
      </Field>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Cancel a receipt */

export function CancelReceiptDialog({ request: r, onOpenChange }: Open & { request: TreasuryRequest }) {
  const t = useTranslations("treasuryChecks.dlg.cancel")
  const tt = useTranslations("treasuryChecks.toast")
  const { b, money, name, first } = useTreasuryText()
  const amount = money(r.amount ?? 0, { whole: true })
  const cash = r.method === "cash"
  const sex = sexOf(r.askedBy)
  const confirm = () => {
    // The receipt stays in the log, marked cancelled. Cash stays in the drawer (it's entered again for the right
    // patient); a card payment goes back to the card, so neither moves cash in the treasury.
    approveRequest(r.id)
    toast.success(tt("receiptCancelled"), {
      description: cash ? tt("receiptCancelledCash", { first: first(r.askedBy), sex }) : tt("receiptCancelledCard", { amount }),
    })
    onOpenChange(false)
  }
  const reject = () => {
    rejectRequest(r.id)
    toast.success(tt("cancelRejected"), { description: tt("cancelRejectedText", { receipt: ltr(r.target) }) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="receipt-minus"
      tone="destructive"
      title={t("title")}
      description={<CodeLine code={r.id}>{ltr(r.target)}</CodeLine>}
      width={W}
      secondary={
        <Button variant="outline" onClick={reject}>
          {t("reject")}
        </Button>
      }
      primary={
        <Button data-flow="tr-cr-confirm" variant="destructive" onClick={confirm}>
          {t("confirm")}
        </Button>
      }
    >
      <div data-flow="tr-cr-summary">
        <KvRows
          boxed
          rows={[
            [t("patient"), b(r.patient)],
            [t("amount"), `${amount} · ${t(`method.${r.method ?? "cash"}`)}`],
            [t("reason"), b(r.reason)],
            [t("askedBy", { sex }), `${name(r.askedBy)} · ${r.at}`],
          ]}
        />
      </div>
      <div data-flow="tr-cr-note">
        <Note tone="warning">{cash ? t("noteCash", { first: first(r.askedBy), sex }) : t("noteCard", { amount })}</Note>
      </div>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Check a difference */

/** Terminal name: "mada · Counter 2" / "Cards and Apple Pay · Pharmacy" / "Bank transfers". */
export function useTerminalName() {
  const t = useTranslations("treasuryChecks.recon.kind")
  const { treasuryShort } = useTreasuryText()
  return (m: TerminalMatch) => (m.kind === "transfer" ? t("transfer") : `${t(m.kind)} · ${treasuryShort(m.treasury)}`)
}

export function DiffDialog({ terminal: m, onOpenChange }: Open & { terminal: TerminalMatch }) {
  const t = useTranslations("treasuryChecks.dlg.diff")
  const tt = useTranslations("treasuryChecks.toast")
  const { money, signed, treasuryShort } = useTreasuryText()
  const nameOf = useTerminalName()
  const [what, setWhat] = React.useState<Resolution | "">(m.resolution ?? "")
  const [tried, setTried] = React.useState(false)
  const diff = round2(m.bank.total - m.system.total)
  const open = diff !== 0
  const error = tried && !what ? t("required") : undefined
  const save = () => {
    setTried(true)
    if (!what) return
    resolveDifference(m.id, what)
    toast.success(tt("diffSaved"), {
      description: what === "askBank" ? tt("diffAskBank", { amount: money(Math.abs(diff), { whole: true }) }) : tt("diffSavedText", { desk: treasuryShort(m.treasury) }),
    })
    onOpenChange(false)
  }
  const rows: [React.ReactNode, React.ReactNode][] = [
    [t("system"), t("payments", { amount: money(m.system.total, { whole: true }), n: m.system.count })],
    [t("bank"), t("payments", { amount: money(m.bank.total, { whole: true }), n: m.bank.count })],
  ]
  if (m.missing) rows.push([t("missing"), t("missingValue", { amount: money(m.missing.amount, { whole: true }), time: m.missing.at, code: m.missing.approval })])
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="card-pos"
      title={t("title")}
      description={<bdi>{`${nameOf(m)} · ${open ? signed(diff) : money(0)}`}</bdi>}
      width={W}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {open ? t("cancel") : t("close")}
        </Button>
      }
      primary={
        open ? (
          <Button data-flow="tr-df-save" onClick={save}>
            {t("save")}
          </Button>
        ) : undefined
      }
    >
      <div data-flow="tr-df-summary">
        <KvRows boxed rows={rows} />
      </div>
      {open && (
        <>
          <Field label={t("what")} required error={error}>
            {() => (
              <div data-flow="tr-df-what" className="-mx-1 overflow-x-auto px-1">
                <Segmented
                  value={what as Resolution}
                  onValueChange={(v) => setWhat(v)}
                  aria-label={t("what")}
                  className="w-full max-sm:min-w-max *:flex-1"
                  options={(["declined", "chargedTwice", "askBank"] as Resolution[]).map((v) => ({ value: v, label: t(v) }))}
                />
              </div>
            )}
          </Field>
          {error && <Note tone="destructive">{t("errorStrip")}</Note>}
        </>
      )}
    </ResponsiveDialog>
  )
}

/** Matched rows open the same summary, read only (View). A difference already explained shows what was saved. */
export function terminalNeedsCheck(m: TerminalMatch) {
  return termDiff(m) !== 0 && m.resolution !== "askBank"
}

/* ------------------------------------------------------------------ View a decided request */

export function RequestViewDialog({ request: r, onOpenChange }: Open & { request: TreasuryRequest }) {
  const t = useTranslations("treasuryChecks.req")
  const td = useTranslations("treasuryChecks.dlg")
  const { b, money, minus, name } = useTreasuryText()
  const title = useRequestTitle()
  const sex = sexOf(r.askedBy)
  const rows: [React.ReactNode, React.ReactNode][] = [
    [t("col.target"), <CodeLine key="t" code={r.target}>{r.targetTotal ? money(r.targetTotal) : b(r.patient)}</CodeLine>],
    [td("cancel.patient"), b(r.patient)],
  ]
  if (r.amount) rows.push([t("col.amount"), r.amount < 0 ? minus(r.amount) : money(r.amount, { whole: true })])
  rows.push([t("col.reason"), b(r.reason)], [td("discount.askedBy", { sex }), `${name(r.askedBy)} · ${r.at}`])
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon={r.type === "reprint" ? "printer" : r.type === "discount" ? "receipt-discount" : "receipt-minus"}
      title={title(r)}
      description={<bdi dir="ltr">{r.id}</bdi>}
      width={W}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {td("diff.close")}
        </Button>
      }
    >
      <KvRows boxed rows={rows} />
    </ResponsiveDialog>
  )
}
