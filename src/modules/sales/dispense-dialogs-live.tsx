"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, dispenseSalesPrescription, type ApiCollectorId, type ApiRxDispense, type ApiRxDispenseChoice, type ApiRxDispenseItem, type ApiRxDispenseName, type ApiSaleMethod } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { formatMoney, round2 } from "@/modules/billing/money"
import { useWarningText } from "./dispense-warning"
import { KvRows, Latin, Note, ltr } from "./parts"

/* The dialogs of the dispense page on the API: swap, dispense, take payment. Errors show on the fields; a save that fails keeps the dialog with everything typed. */

const ID_TYPES: ApiCollectorId[] = ["national", "iqama", "passport"]
const REASON_MAX = 300

/** The card machine is not connected: every choice that charges a card stays visible, switched off (D49, D562, D564). */
const cardOff: boolean = true

function Check({ checked, onChange, disabled, hint, children }: { checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean; hint?: string; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-start gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} aria-describedby={hint ? `${id}-h` : undefined} onCheckedChange={(v) => onChange?.(v === true)} />
      <div className="flex flex-col gap-0.5">
        <Label htmlFor={id} className="text-sm font-normal">
          {children}
        </Label>
        {hint && (
          <span id={`${id}-h`} className="text-xs text-muted-foreground">
            {hint}
          </span>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Swap */

/** A cheaper product of the same medicine, strength and form (D321). The patient has to agree. */
export function SwapDialogLive({ item, onSwap, onOpenChange }: { item: ApiRxDispenseItem; onSwap: () => void; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("sales.dialog.swap")
  const ta = useTranslations("sales.actions")
  const locale = useLocale()
  const short = (x: ApiRxDispenseName) => (locale === "ar" ? x.short_ar : x.short_en)
  const [agreed, setAgreed] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const swap = () => {
    setTried(true)
    if (agreed) onSwap()
  }
  if (!item.swap) return null
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="arrow-swap-horizontal"
      title={t("title")}
      description={short(item)}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={<Button onClick={swap}>{t("swap")}</Button>}
    >
      <KvRows
        boxed
        rows={[
          [t("prescribed"), `${short(item)} · ${formatMoney(item.price ?? 0, locale)}`],
          [t("generic"), `${short(item.swap)} · ${formatMoney(item.swap.price, locale)}`, "success"],
          [t("same"), t("sameText")],
        ]}
      />
      <Check checked={agreed} onChange={setAgreed}>
        {t("agreed")}
      </Check>
      {tried && !agreed && <Note tone="destructive">{t("errAgreed")}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Dispense and pay */

/** Money typed by hand; NaN when it is not an amount. */
const amountOf = (s: string) => {
  const v = toLatinDigits(s).trim().replace(/,/g, "")
  return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN
}

type Props = {
  rx: ApiRxDispense & { version: string }
  choices: ApiRxDispenseChoice[]
  onOpenChange: (open: boolean) => void
  onDone: () => void
  /** Something changed since the page was read: read it again. */
  onStale: () => void
}

/**
 * Hand over: now and later, the reason for a warning (D324), who collects a controlled drug (D323), counselled; then the payment when there is an amount. One press is one
 * sale: the same key goes with every try until something in it changes.
 */
export function DispenseFlow({ rx, choices, onOpenChange, onDone, onStale }: Props) {
  const t = useTranslations("sales.dialog.dispense")
  const tp = useTranslations("sales.dialog.pay")
  const td = useTranslations("sales.dispense")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const tc = useTranslations("pharmacy.counter")
  const tl = useTranslations("pharmacy.counter.live")
  const tn = useTranslations("treasury.pay")
  const off = useTranslations("common.availability")
  const locale = useLocale()
  const ar = locale === "ar"
  const warningText = useWarningText()
  const keyOf = useRequestKey()
  const [stage, setStage] = React.useState<"dispense" | "pay">("dispense")
  const [counselled, setCounselled] = React.useState(false)
  const [reason, setReason] = React.useState("")
  const [idType, setIdType] = React.useState<ApiCollectorId | "">("")
  const [last4, setLast4] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [method, setMethod] = React.useState<ApiSaleMethod>(cardOff ? "cash" : "card")
  const [cash, setCash] = React.useState("")
  const [triedPay, setTriedPay] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  const money = (n: number) => formatMoney(n, locale)
  const short = (x: ApiRxDispenseName) => (ar ? x.short_ar : x.short_en)
  const name = ar ? rx.patient.name_ar : rx.patient.name_en
  const insurer = rx.patient.insurance ? short(rx.patient.insurance) : ""
  const now = rx.items.filter((i) => i.now)
  const later = rx.items.filter((i) => !i.now && i.left > 0)
  const waits = later.filter((i) => i.why === "needs_approval")
  const others = later.filter((i) => i.why !== "needs_approval")
  const names = (list: ApiRxDispenseItem[]) => list.map(short).join(" · ")
  const warnings = rx.check?.warnings ?? []
  const pays = rx.totals.patient_pays
  const digits = toLatinDigits(last4).trim().toUpperCase()
  const errs = {
    counselled: counselled ? undefined : t("errCounselled"),
    reason: warnings.length > 0 && !reason.trim() ? tl("reasonNeeded") : undefined,
    type: rx.controlled && !idType ? tl("idTypeNeeded") : undefined,
    last4: rx.controlled && !/^[0-9A-Z]{4}$/.test(digits) ? tl("last4Needed") : undefined,
  }
  const cashPart = amountOf(cash)
  const errCash = method === "split" && !(cashPart >= 1 && cashPart < pays) ? tp("errCash", { max: money(pays) }) : undefined

  const save = async () => {
    const split = pays > 0 && method === "split"
    const body = {
      items: choices,
      version: rx.version,
      counselled: true as const,
      expected: pays,
      method: pays > 0 ? method : null,
      cash: split ? cashPart : null,
      card: split ? round2(pays - cashPart) : null,
      override_keys: warnings.map((w) => w.key),
      override_reason: warnings.length > 0 ? reason.trim() : null,
      collector: rx.controlled && idType ? { id_type: idType, last4: digits } : null,
    }
    setSaving(true)
    try {
      const { data } = await dispenseSalesPrescription(rx.no, { ...body, request_key: keyOf(body) })
      toast.success(tt("dispensed", { n: now.length }), {
        description: waits.length > 0 ? tt("dispensedWaits", { item: names(waits), insurer }) : data.left_items > 0 ? td("leftToGive", { n: data.left_items }) : tt("dispensedAll", { name }),
      })
      onDone()
    } catch (e) {
      setSaving(false)
      refused(e)
    }
  }
  const refused = (e: unknown) => {
    switch (e instanceof ApiError ? e.code : null) {
      case "no_open_shift":
        return void toast.warning(tn("noShift"))
      case "split_sum":
        return void toast.warning(tc("splitSum", { amount: money(pays) }))
      case "controlled_not_allowed":
        return void toast.warning(tl("controlledNo", { name: names(now.filter((i) => i.controlled)) }))
      case "amount_changed":
        toast.warning(tl("amountChanged"), { description: tl("amountChangedText") })
        return onStale()
      case "prescription_closed":
        toast.warning(td("closed"))
        return onStale()
      case "swap_gone":
      case "agree_needed":
      case "nothing_now":
      case "plan_changed":
      case "check_needed":
      case "collector_needed":
      case "product_gone":
      case "batch_gone":
      case "not_enough":
      case "no_price":
      case "reason_needed":
      case "not_on_rx":
      case "over_rx":
        toast.warning(td("planChanged"))
        return onStale()
    }
    // The answer may have been lost: the same key goes with the next try.
    toast.error(tl("payFailed"), { description: tl("payFailedText"), retry: () => void save() })
  }

  const confirm = () => {
    setTried(true)
    if (saving || errs.counselled || errs.reason || errs.type || errs.last4) return
    if (pays > 0) setStage("pay")
    else void save()
  }
  const charge = () => {
    setTriedPay(true)
    if (!saving && !errCash) void save()
  }
  const cancel = (onClick: () => void) => (
    <Button variant="outline" onClick={onClick} disabled={saving}>
      {ta("cancel")}
    </Button>
  )

  if (stage === "pay") {
    const back = () => setStage("dispense")
    return (
      <ResponsiveDialog
        open
        onOpenChange={(o) => !o && !saving && back()}
        icon="card"
        title={tp("title")}
        description={tp("sub", { amount: money(pays), name })}
        width="sm:max-w-140"
        secondary={cancel(back)}
        primary={
          <Button data-flow="sl-charge" onClick={charge} loading={saving}>
            {tp("charge", { amount: money(pays) })}
          </Button>
        }
      >
        <RadioGroup data-flow="sl-pay-method" value={method} onValueChange={(v) => setMethod(v as ApiSaleMethod)} aria-label={tp("title")} disabled={saving} className="grid gap-2 sm:grid-cols-2">
          <RadioOption value="card" title={tp("card")} description={cardOff ? `${tp("cardSub")} · ${off("thirdParty")}` : tp("cardSub")} disabled={cardOff} />
          <RadioOption value="cash" title={tp("cash")} description={tp("cashSub")} />
          <RadioOption value="split" title={tp("split")} description={cardOff ? `${tp("splitSub")} · ${off("thirdParty")}` : tp("splitSub")} disabled={cardOff} />
          <RadioOption value="points" title={tp("points")} description={off("notAvailable")} disabled />
        </RadioGroup>
        {method === "split" && (
          <Field label={tp("cashPart")} required error={triedPay ? errCash : undefined} helper={!errCash ? tp("cardRest", { amount: money(round2(pays - cashPart)) }) : undefined}>
            <Input inputMode="decimal" dir="ltr" value={cash} disabled={saving} onChange={(e) => setCash(e.target.value)} placeholder="0.00" />
          </Field>
        )}
        {rx.patient.mobile && (
          <Check checked={false} disabled hint={off("thirdParty")}>
            {tp("sms", { mobile: ltr(rx.patient.mobile) })}
          </Check>
        )}
        <Note>{tp("zatca")}</Note>
        {triedPay && errCash && <Note tone="destructive">{tp("errFix")}</Note>}
      </ResponsiveDialog>
    )
  }

  const laterText = [waits.length > 0 && t("laterText", { items: names(waits), insurer }), others.length > 0 && names(others)].filter(Boolean).join(" · ")
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon="tick-circle"
      title={t("title", { name })}
      description={<Latin>{rx.no}</Latin>}
      width="sm:max-w-140"
      secondary={cancel(() => onOpenChange(false))}
      primary={
        <Button data-flow="sl-dd-confirm" onClick={confirm} loading={saving}>
          {t("dispense")}
        </Button>
      }
    >
      <KvRows boxed rows={[[t("now"), names(now)], ...(laterText ? [[t("later"), laterText] as [string, string]] : []), [t("pays"), t("copay", { amount: money(pays) })]]} />
      {warnings.map((w) => (
        <Note key={w.key} tone="warning">
          {warningText(w)}
        </Note>
      ))}
      {warnings.length > 0 && (
        <Field label={tc("warnReason")} required error={tried ? errs.reason : undefined}>
          <Textarea value={reason} maxLength={REASON_MAX} disabled={saving} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      {rx.controlled && (
        <>
          <Note>{tc("controlled")}</Note>
          <div role="group" aria-label={tc("idCheck")} className="grid gap-4 sm:grid-cols-2">
            <Field label={tc("idCheck")} required error={tried ? errs.type : undefined}>
              {(ctl) => (
                <Select value={idType} disabled={saving} onValueChange={(v) => setIdType(v as ApiCollectorId)}>
                  <SelectTrigger {...ctl} className="w-full">
                    <SelectValue placeholder={tl("idType")} />
                  </SelectTrigger>
                  <SelectContent>
                    {ID_TYPES.map((k) => (
                      <SelectItem key={k} value={k}>
                        {tl(`ids.${k}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={tl("last4")} required error={tried ? errs.last4 : undefined}>
              <Input dir="ltr" autoComplete="off" maxLength={4} value={last4} disabled={saving} onChange={(e) => setLast4(e.target.value)} />
            </Field>
          </div>
        </>
      )}
      <div data-flow="sl-dd-counselled">
        <Check checked={counselled} onChange={setCounselled} disabled={saving}>
          {t("counselled")}
        </Check>
      </div>
      <div data-flow="sl-dd-refill">
        <Check checked={false} disabled hint={off("notAvailable")}>
          {t("refill")}
        </Check>
      </div>
      {tried && errs.counselled && (
        <Note tone="destructive">
          {t("errFix")} {errs.counselled}
        </Note>
      )}
    </ResponsiveDialog>
  )
}
