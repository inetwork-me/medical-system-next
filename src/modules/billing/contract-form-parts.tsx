"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import { cn } from "@/lib/utils"
import { bi, type Bi } from "@/lib/mock/bi"
import { Field } from "@/components/ds/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"

/*
 * New contract's building blocks (cards, rows, select / number / switch fields, ISO ↔ Date), shared by the partner and
 * insurer form (new-contract) and the staff form (staff-form, v13.4).
 */

/** A two-language value in the reader's language. */
export function useBi() {
  const locale = useLocale()
  return { locale, ar: locale === "ar", b: (v: Bi) => bi(v, locale) }
}

export function Card({ title, description, action, children, className }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-xl border bg-card p-4 @xl/nc:p-6", className)}>
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

export const Row = ({ children, three }: { children: React.ReactNode; three?: boolean }) => (
  <div className={cn("grid gap-4 @xl/nc:gap-3", three ? "@xl/nc:grid-cols-3" : "@xl/nc:grid-cols-2")}>{children}</div>
)

export function SelectField({
  label,
  value,
  onChange,
  options,
  required,
  error,
  helper,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  required?: boolean
  error?: string
  helper?: string
}) {
  return (
    <Field label={label} required={required} error={error} helper={helper}>
      {(fp) => (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger {...fp} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
}

/** A number field: bare value (percent fields carry the unit in the label), or with the currency inside ("SAR 24,000"). */
export function NumberInput({ value, onChange, currency }: { value: string; onChange: (v: string) => void; currency?: boolean }) {
  const { ar } = useBi()
  const unit = currency ? <span className="shrink-0 text-sm text-foreground ltr:-me-1 rtl:-ms-1">{ar ? "ر.س" : "SAR"}</span> : undefined
  return (
    <Input
      inputMode="decimal"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
      startIcon={!ar ? unit : undefined}
      end={ar ? unit : undefined}
      className="tabular-nums"
    />
  )
}

export function SwitchRow({ label, hint, checked, onCheckedChange }: { label: string; hint: string; checked: boolean; onCheckedChange: (v: boolean) => void }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-3 rounded-[10px] border p-3">
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5">
        <span className="text-sm text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}

export function useDates() {
  const toDate = (iso: string) => (iso ? new Date(`${iso}T12:00`) : undefined)
  const fromDate = (d: Date | undefined) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "")
  return { toDate, fromDate }
}

