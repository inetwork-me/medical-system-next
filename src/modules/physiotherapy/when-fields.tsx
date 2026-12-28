"use client"

import * as React from "react"

import { DatePicker } from "@/components/ds/pickers"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Input } from "@/components/ui/input"
import { validTime } from "@/modules/imaging/dialogs/start-scan"
import { riyadhTime, riyadhToday } from "@/modules/labs/worklist-source"

const dateOf = (iso: string) => (iso ? new Date(`${iso}T00:00:00`) : undefined)
const isoOf = (d: Date | undefined) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "")

/** Now on the clinic's clock, for a new form. */
export const nowHere = () => ({ date: riyadhToday(), time: riyadhTime(Date.now()) })
/** A day and a time that are complete and not in the future. */
export const pastMoment = (date: string, time: string) => {
  const now = nowHere()
  return !!date && validTime(time) && `${date} ${time}` <= `${now.date} ${now.time}`
}

export function TimeInput({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<typeof Input>, "value" | "onChange">) {
  return (
    <Input
      {...rest}
      inputMode="numeric"
      maxLength={5}
      placeholder="HH:MM"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d:]/g, ""))}
      aria-invalid={!validTime(value) || undefined}
      dir="ltr"
      startIcon={<Icon name="clock" size={20} />}
      className="tabular-nums rtl:text-right"
    />
  )
}

/** The day and the time something was done: today and now to begin with, never later. */
export function WhenFields({ date, time, min, dateLabel, timeLabel, error, onDate, onTime }: { date: string; time: string; min?: string; dateLabel: string; timeLabel: string; error?: string; onDate: (v: string) => void; onTime: (v: string) => void }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label={dateLabel} required>
        {(f) => <DatePicker {...f} value={dateOf(date)} onChange={(d) => onDate(isoOf(d))} placeholder="dd/mm/yyyy" min={min ? dateOf(min) : undefined} max={dateOf(riyadhToday())} className="w-full" />}
      </Field>
      <Field label={timeLabel} required error={error}>
        {(f) => <TimeInput {...f} value={time} onChange={onTime} />}
      </Field>
    </div>
  )
}
