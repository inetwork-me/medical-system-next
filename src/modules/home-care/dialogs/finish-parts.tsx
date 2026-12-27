"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiHomecareBatch, ApiHomecareSite } from "@/lib/api"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { RadioOption } from "@/components/ds/radio-option"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useHcLive } from "../live-text"
import { HcNotice, ltrRun } from "../parts"

/** The parts of the visit form that the visit by ambulance and the visit by a nurse or therapist share: vaccine, pain, payment and signature. */
export type Pay = "mada" | "cash" | "later"
export type Vaccine = { batch: string; site: ApiHomecareSite | ""; watched: boolean }

const SITES: ApiHomecareSite[] = ["left_arm", "right_arm", "left_thigh", "right_thigh"]
const TRIGGER = "w-full max-sm:h-11"
const digits = (v: string, max: number) => toLatinDigits(v).replace(/\D/g, "").slice(0, max)

function Wrong({ show, children }: { show: boolean; children: React.ReactNode }) {
  return show ? <p className="text-xs text-destructive">{children}</p> : null
}

/** "Flu vaccine · lot 24-118 · exp 08/2027" */
export function useBatchName() {
  const tv = useTranslations("appointments.home.complete")
  const { name } = useHcLive()
  return (b: ApiHomecareBatch) => tv("batchOption", { name: name(b), lot: ltrRun(b.batch_no), exp: ltrRun(`${b.expires_on.slice(5, 7)}/${b.expires_on.slice(0, 4)}`) })
}

/** The batch out of the clinic's stock, where it was given and the wait after it (D434). */
export function VaccineFields({ batches, watchMinutes, required, value, onChange, bad, none, watched }: { batches: ApiHomecareBatch[]; watchMinutes: number; required: boolean; value: Vaccine; onChange: (v: Partial<Vaccine>) => void; bad: { batch: boolean; site: boolean; watched: boolean }; /** Said when there is no batch, and beside the tick, where the visit is not an ambulance's. */ none?: string; watched?: string }) {
  const { t } = useHcLive()
  const tv = useTranslations("appointments.home.complete")
  const batchName = useBatchName()
  return (
    <section className="flex flex-col gap-3">
      {batches.length === 0 ? (
        <HcNotice tone="warning" title={tv("batch")}>
          {none ?? t("finish.batchNone")}
        </HcNotice>
      ) : (
        <Field label={tv("batch")} required={required} error={bad.batch ? tv("batchRequired") : undefined}>
          {(p) => (
            <Select value={value.batch} onValueChange={(x) => onChange({ batch: x })}>
              <SelectTrigger {...p} className={TRIGGER}>
                <SelectValue placeholder={tv("batchPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {batches.map((b) => (
                  <SelectItem key={b.id} value={String(b.id)}>
                    <bdi>{batchName(b)}</bdi>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      <Field label={tv("site")} required={required} error={bad.site ? tv("siteRequired") : undefined}>
        {(p) => (
          <Select value={value.site} onValueChange={(x) => onChange({ site: x as ApiHomecareSite })}>
            <SelectTrigger {...p} className={TRIGGER}>
              <SelectValue placeholder={tv("sitePlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {SITES.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`finish.site.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={value.watched} onCheckedChange={(x) => onChange({ watched: x === true })} />
        {watched ?? t("finish.watched", { n: watchMinutes })}
      </label>
      <Wrong show={bad.watched}>{t("finish.watchedBad")}</Wrong>
    </section>
  )
}

/** Pain before and after, 0 to 10. */
export function PainFields({ before, after, onChange, required, bad }: { before: string; after: string; onChange: (v: { painBefore?: string; painAfter?: string }) => void; required: boolean; bad: boolean }) {
  const { t } = useHcLive()
  const tv = useTranslations("appointments.home.complete")
  const field = (key: "painBefore" | "painAfter", value: string) => (
    <Field label={tv(key)} required={required}>
      {(p) => (
        <Select value={value} onValueChange={(x) => onChange({ [key]: x })}>
          <SelectTrigger {...p} className={TRIGGER}>
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: 11 }, (_, n) => (
              <SelectItem key={n} value={String(n)}>
                {tv("painValue", { n })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        {field("painBefore", before)}
        {field("painAfter", after)}
      </div>
      <Wrong show={bad}>{t("finish.painBad")}</Wrong>
    </div>
  )
}

/** Paid by mada with the number of the receipt, in cash into the custody of who takes it, or left on the invoice (D420). */
export function PayFields({ title, mada, cash, pay, onPay, receipt, onReceipt, bad }: { title: string; mada?: string; cash?: string; pay: Pay; onPay: (v: Pay) => void; receipt: string; onReceipt: (v: string) => void; bad: boolean }) {
  const { t } = useHcLive()
  const tv = useTranslations("appointments.home.complete")
  const id = React.useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-sm font-semibold text-foreground">
        {title}
      </h3>
      <RadioGroup value={pay} onValueChange={(x) => onPay(x as Pay)} aria-labelledby={id} className="gap-2">
        <RadioOption value="mada" title={mada ?? t("finish.mada")} />
        <RadioOption value="cash" title={cash ?? tv("pay.cashOnly")} />
        <RadioOption value="later" title={tv("pay.later")} />
      </RadioGroup>
      {pay === "mada" && (
        <Field label={t("finish.receipt")} required error={bad ? t("finish.receiptBad") : undefined}>
          <Input value={receipt} onChange={(e) => onReceipt(digits(e.target.value, 6))} inputMode="numeric" dir="ltr" className="max-sm:h-11 rtl:text-right" />
        </Field>
      )}
    </section>
  )
}

/** The signature: "I reviewed the note", and the PIN when the clinic asks for one. */
export function SignFields({ reviewed, onReviewed, reviewedBad, pinRequired, pin, onPin, pinBad, pinWrong }: { reviewed: boolean; onReviewed: (v: boolean) => void; reviewedBad: boolean; pinRequired: boolean; pin: string; onPin: (v: string) => void; pinBad: boolean; pinWrong: boolean }) {
  const { t } = useHcLive()
  const ts = useTranslations("records.sign")
  return (
    <>
      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={reviewed} onCheckedChange={(x) => onReviewed(x === true)} />
          {t("finish.reviewed")}
        </label>
        <Wrong show={reviewedBad}>{ts("reviewedError")}</Wrong>
      </div>
      {pinRequired && (
        <Field label={ts("pin")} required error={pinWrong ? ts("pinWrong") : pinBad ? ts("pinError") : undefined}>
          <Input type="password" autoComplete="off" value={pin} onChange={(e) => onPin(digits(e.target.value, 4))} inputMode="numeric" dir="ltr" className="max-sm:h-11 rtl:text-right" />
        </Field>
      )}
    </>
  )
}

/** The allergies on file, above every visit form. */
export function AllergyNote({ patient }: { patient: { allergies: string[]; no_known_allergies: boolean } }) {
  const { t } = useHcLive()
  return patient.allergies.length > 0 ? (
    <HcNotice tone="destructive" title={t("finish.allergies")}>
      <bdi>{patient.allergies.join(" · ")}</bdi>
    </HcNotice>
  ) : (
    <HcNotice tone="muted" icon="info-circle">
      {t(patient.no_known_allergies ? "finish.noKnown" : "finish.noneOnFile")}
    </HcNotice>
  )
}
