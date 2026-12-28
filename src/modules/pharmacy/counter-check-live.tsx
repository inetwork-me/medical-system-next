"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiCollectorId, ApiSalePayInput, ApiSaleWarning } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { toLatinDigits } from "@/components/ds/date-field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Note, usePharmacyText } from "./parts"

const ID_TYPES: ApiCollectorId[] = ["national", "iqama", "passport"]
const REASON_MAX = 300

export type CounterAnswers = Pick<ApiSalePayInput, "override_keys" | "override_reason" | "collector">

/**
 * What the pharmacist answers before the payment: why the sale goes on with an allergy or an interaction (D324), and the ID of the person who takes a controlled
 * drug away (D323; its type and last four characters, never the whole number).
 */
export function CounterCheckLive({ warnings, controlled, saving, label, onSubmit, onOpenChange }: { /** The button, when it is not the payment that goes on (packing an order of Sales). */ label?: string; warnings: ApiSaleWarning[]; controlled: boolean; saving: boolean; onSubmit: (a: CounterAnswers) => void; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("pharmacy.counter")
  const tl = useTranslations("pharmacy.counter.live")
  const ta = useTranslations("pharmacy.actions")
  const { ar } = usePharmacyText()
  const [reason, setReason] = React.useState("")
  const [type, setType] = React.useState<ApiCollectorId | "">("")
  const [last4, setLast4] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const digits = toLatinDigits(last4).trim().toUpperCase()
  const errs = {
    reason: warnings.length > 0 && !reason.trim() ? tl("reasonNeeded") : undefined,
    type: controlled && !type ? tl("idTypeNeeded") : undefined,
    last4: controlled && !/^[0-9A-Z]{4}$/.test(digits) ? tl("last4Needed") : undefined,
  }
  const submit = () => {
    setTried(true)
    if (saving || errs.reason || errs.type || errs.last4) return
    onSubmit({
      override_keys: warnings.map((w) => w.key),
      override_reason: warnings.length > 0 ? reason.trim() : null,
      collector: controlled && type ? { id_type: type, last4: digits } : null,
    })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      icon={warnings.length > 0 ? "warning-2" : "user"}
      title={warnings.length > 0 ? t("warnTitle") : t("idCheck")}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="ph-pay-confirm" onClick={submit} loading={saving}>
          {label ?? ta("takePayment")}
        </Button>
      }
    >
      {warnings.map((w) => (
        <Note key={w.key} tone="warning">
          {w.kind === "allergy" ? tl("allergy", { name: ar ? w.name_ar : w.name_en, allergy: w.allergy }) : [ar ? w.text_ar : w.text_en, ar ? w.advice_ar : w.advice_en].filter(Boolean).join(" ")}
        </Note>
      ))}
      {warnings.length > 0 && (
        <Field label={t("warnReason")} required error={tried ? errs.reason : undefined}>
          <Textarea value={reason} maxLength={REASON_MAX} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      {controlled && (
        <>
          <Note>{t("controlled")}</Note>
          <div role="group" aria-label={t("idCheck")} className="grid gap-4 sm:grid-cols-2">
            <Field label={warnings.length > 0 ? t("idCheck") : tl("idType")} required error={tried ? errs.type : undefined}>
              {(ctl) => (
                <Select value={type} onValueChange={(v) => setType(v as ApiCollectorId)}>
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
              <Input dir="ltr" autoComplete="off" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value)} />
            </Field>
          </div>
        </>
      )}
    </ResponsiveDialog>
  )
}
