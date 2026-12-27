"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import type { ApiPharmacyLookups } from "@/lib/api"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/* What Receive a batch and Add a product share on the API session. */

/** Typed money / count: Latin or Arabic-Indic digits, up to 2 decimals. NaN when it isn't a number. */
export const parseNum = (v: string) => {
  const s = toLatinDigits(v).trim().replace(/,/g, "")
  return /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : NaN
}
export const fixed = (n: number | null | undefined) => (typeof n === "number" ? n.toFixed(2) : "")

/** One key per opened dialog: the same save sent twice gives one batch or one product. */
export const newRequestKey = () => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`
}

type InputProps = { value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<"input">, "onChange" | "value">

/** Money input: amount + the currency at the end ("SAR" / «ر.س»). */
export function MoneyInput({ value, onChange, ...aria }: InputProps) {
  const ar = useLocale() === "ar"
  return <Input {...aria} inputMode="decimal" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} end={<span className="text-sm text-muted-foreground">{ar ? "ر.س" : "SAR"}</span>} />
}

export function PacksInput({ value, onChange, ...aria }: InputProps) {
  const t = useTranslations("pharmacy.receive")
  return <Input {...aria} inputMode="numeric" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} end={<span className="text-sm text-muted-foreground">{t("packs")}</span>} />
}

/** The suppliers of the group; the value is the supplier's id as text, "" while none is picked. */
export function SupplierSelect({ suppliers, value, onChange, label, error }: { suppliers: ApiPharmacyLookups["suppliers"]; value: string; onChange: (v: string) => void; label: string; error?: string }) {
  const t = useTranslations("pharmacy.receive")
  const ar = useLocale() === "ar"
  const picked = suppliers.find((s) => String(s.id) === value)
  return (
    <Field label={label} required error={error}>
      {(c) => (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger {...c} className="w-full">
            <SelectValue placeholder={t("supplierPh")}>{picked ? (ar ? picked.name_ar : picked.name_en) : undefined}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {suppliers.map((s) => (
              <SelectItem key={s.id} value={String(s.id)}>
                {ar ? s.name_ar : s.name_en}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
}
