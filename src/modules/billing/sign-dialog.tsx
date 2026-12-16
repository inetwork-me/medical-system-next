"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { BILL_NOW, CENTER, type Contract } from "./data"
import { KvBox, Strip } from "./claim-dialogs"
import { NafathApproval, NafathOutcome, useNafathSigning } from "@/components/signing/nafath-signing"
import { formatMoney } from "./money"
import { arabicLam, ltrRun, shortPricing } from "./parts"
import { monthlyPay } from "./staff-terms"
import { billCan } from "./roles"
import { canSignNow, insurerFromContract, maskId, nextSigner, pdfHashOf, signContract } from "./rules"
import { clausesOf } from "./templates"
import { useContractTitle } from "./contract-title"
import { getContract, getInsurer, saveContract, saveInsurer, useBillRole, useContract } from "./store"
import { useBillText } from "./text"
import { currentUser } from "./session"

/** "2 years from 1 Dec 2026" from the contract's dates. */
function useTerm() {
  const t = useTranslations("billing.sign")
  const { date } = useBillText()
  return (c: Contract) => {
    const months = (Number(c.end.slice(0, 4)) - Number(c.start.slice(0, 4))) * 12 + (Number(c.end.slice(5, 7)) - Number(c.start.slice(5, 7))) + 1
    return months % 12 === 0 ? t("termValue", { n: months / 12, date: date(c.start) }) : t("termMonths", { n: months, date: date(c.start) })
  }
}

/**
 * Overlay · Sign contract (Sign, Sign with Nafath). Step 1: summary (the other side shows as already signed), "I read
 * the whole contract", the national ID from the profile (masked), what is stored, Send to Nafath. Step 2 (swaps in):
 * the number to pick in Nafath, the expiry countdown, 3 steps, "Waiting for your approval… updates by itself" — polls
 * the Nafath stub until approved (→ contract-signed toast) or expired / declined. Signers sign in order. The Nafath
 * round trip and step 2 are the shared signing pieces (components/signing), which the HR module reuses.
 */
export function SignDialog({ contractNo, onOpenChange, initialStep }: { contractNo: string; onOpenChange: (open: boolean) => void; initialStep?: 2 }) {
  const t = useTranslations("billing.sign")
  const tn = useTranslations("common.nafath")
  const ta = useTranslations("common.availability")
  const { b, locale, date } = useBillText()
  const role = useBillRole()
  const c = useContract(contractNo)
  const term = useTerm()
  const titleOf = useContractTitle()
  const [read, setRead] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const readId = React.useId()
  const me = c ? nextSigner(c) : undefined

  const finish = React.useCallback(
    (no: string, order: number, transId: string) => {
      const cur = getContract(no)
      if (!cur) return
      const next = signContract(cur, order, { at: BILL_NOW, nafathTxn: transId, pdfHash: pdfHashOf(cur, BILL_NOW) })
      saveContract(next)
      // A fully signed insurer agreement becomes the insurer's terms (co-pay, cap, pre-auth, payment days).
      if (next.locked && next.kind === "insurer" && next.terms.insurer) saveInsurer(insurerFromContract(next, getInsurer(next.party.ref ?? "")))
      onOpenChange(false)
      if (next.locked) {
        // "a copy went to Al Borg" / "وانرسلت نسخة للبرج" (لـ + ال → لل).
        const party = b(cur.party.short ?? cur.party.name)
        const to = locale === "ar" ? arabicLam(party) : party
        toast.success(t("toast"), { description: t("toastAll", { n: next.signers.length, to }) })
      } else {
        const n = nextSigner(next)
        toast.success(t("toastNext", { name: n ? b(n.name) : "" }), { description: t("toastNextText") })
      }
    },
    [b, locale, onOpenChange, t]
  )

  const approved = React.useCallback((transId: string) => c && me && finish(c.no, me.order, transId), [c, me, finish])
  const { phase, send: sendNafath, check, restart, blocked } = useNafathSigning({ nationalId: me?.nationalId, requestId: contractNo, locale, onApproved: approved, demo: initialStep === 2 })

  if (!c || !me) return null
  const refusal = canSignNow(c, me)
  // Only the signed-in user signs, and only as an authorized signatory whose turn it is (signers sign in order).
  const user = currentUser()
  const allowed = !refusal && me.side === "center" && me.userId === user?.id && !!user?.signatory && billCan(role, "sign")
  const other = c.signers.find((s) => s.side === "party")
  const clauses = clausesOf(c).length

  const send = async () => {
    setTried(true)
    if (!read || !allowed || busy) return
    setBusy(true)
    try {
      await sendNafath()
    } catch {
      toast.error(tn("failed"), { description: tn("failedText"), retry: () => void send() })
    } finally {
      setBusy(false)
    }
  }

  const close = (
    <Button variant="outline" onClick={() => onOpenChange(false)}>
      {t("cancel")}
    </Button>
  )

  if (phase.step === 1) {
    const rows: [string, React.ReactNode][] = [
      [t("contract"), <bdi key="c">{t("contractValue", { kind: titleOf(c).short, no: ltrRun(c.no) })}</bdi>],
    ]
    if (other)
      rows.push([
        b(c.party.short ?? c.party.name),
        <span key="o" className={cn(other.status === "signed" && "text-success")}>
          {other.status === "signed" && other.signedAt
            ? t("otherSigned", { name: b(other.name), date: date(other.signedAt).replace(/\s\d{4}$/, ""), female: other.female ? "yes" : "no" })
            : t("otherWaiting", { name: b(other.name) })}
        </span>,
      ])
    rows.push([t("term"), term(c)])
    if (c.terms.staff) rows.push([t("pay"), t("payValue", { amount: formatMoney(monthlyPay(c.terms.staff), locale, { whole: true }) })])
    else if (c.terms.partner) rows.push([t("pricing"), <bdi key="p">{shortPricing(b(c.terms.partner.pricing))}</bdi>])

    return (
      <ResponsiveDialog
        open
        onOpenChange={onOpenChange}
        title={t("title")}
        description={<bdi>{t("text", { no: ltrRun(c.no), kind: titleOf(c).lower })}</bdi>}
        icon="finger-scan"
        width="sm:max-w-140"
        secondary={close}
        primary={
          <Button data-flow="bl-sg-send" onClick={() => void send()} disabled={!allowed || busy || blocked} title={blocked ? ta("thirdParty") : undefined}>
            {busy ? tn("sending") : tn("send")}
          </Button>
        }
      >
        <div data-flow="bl-sg-summary">
          <KvBox rows={rows} />
        </div>
        {!allowed && (
          <Strip tone="warning" icon="warning-2">
            {t("notYourTurn")}
          </Strip>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={readId} data-flow="bl-sg-read" className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox id={readId} checked={read} onCheckedChange={(v) => setRead(v === true)} aria-invalid={tried && !read} />
            {t("read", { clauses, pages: c.pages })}
          </label>
          {tried && !read && <p className="text-xs text-destructive">{t("readError")}</p>}
        </div>
        <Field label={t("id")} required helper={t("idHint")}>
          <Input data-flow="bl-sg-id" dir="ltr" readOnly value={maskId(me.nationalId)} startIcon={<Icon name="personalcard" size={20} className="text-muted-foreground" />} className="tabular-nums" />
        </Field>
        <Strip tone="info" icon="info-circle">
          {t("info")}
        </Strip>
        {blocked && (
          <Strip tone="warning" icon="warning-2">
            {ta("thirdParty")}
          </Strip>
        )}
      </ResponsiveDialog>
    )
  }

  if (phase.step === "expired" || phase.step === "rejected") {
    const k = phase.step
    return (
      <ResponsiveDialog
        open
        onOpenChange={onOpenChange}
        title={tn("approveTitle")}
        description={tn("approveText")}
        icon="finger-scan"
        width="sm:max-w-140"
        secondary={close}
        primary={<Button onClick={restart}>{tn("again")}</Button>}
      >
        <NafathOutcome outcome={k} />
      </ResponsiveDialog>
    )
  }

  if (phase.step !== 2) return null
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={tn("approveTitle")}
      description={tn("approveText")}
      icon="finger-scan"
      width="sm:max-w-140"
      secondary={close}
      primary={<Button onClick={() => void check()}>{tn("check")}</Button>}
    >
      <div data-flow="bl-sg-nafath">
        <NafathApproval number={phase.req.random} left={phase.left} requester={b(CENTER.name)} />
      </div>
    </ResponsiveDialog>
  )
}
