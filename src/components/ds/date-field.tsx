"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import type { MainCalendar } from "@/lib/calendar"
import { fromHijri, hijriMonthLength, monthLength, type Ymd } from "@/lib/hijri"
import { useDates } from "@/i18n/dates"

/**
 * v13.5.1 · The typeable system date field (DS Date Picker 1:6229, component description): a real text input with the
 * mask dd/mm/yyyy in the main calendar (Hijri by default: 08/06/1448). Slashes go in by themselves, only digits are kept
 * and Arabic-Indic digits become Latin. Checked on blur / Enter: the day must exist in that month (Umm al-Qura for Hijri:
 * 30/06/1448 doesn't, Jumada II 1448 has 29 days) and sit inside min/max. The value in and out stays a Gregorian Date
 * (local midnight, like the calendar grids); the picker itself is opened by the field's calendar button, Alt+↓ or a
 * click on the empty field.
 */

/** "٠٨٠٦١٤٤٨" → "08061448" (Arabic-Indic and Eastern Arabic-Indic digits). */
export const toLatinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0))

/** Digits only, at most 8, with the slashes put in: "08061448" → "08/06/1448". */
export function maskDate(raw: string) {
  const d = toLatinDigits(raw).replace(/\D/g, "").slice(0, 8)
  return d.slice(0, 2) + (d.length > 2 ? `/${d.slice(2, 4)}` : "") + (d.length > 4 ? `/${d.slice(4)}` : "")
}

/** A typed dd/mm/yyyy in `cal` → the Gregorian day, or null when that day doesn't exist. */
export function parseTyped(text: string, cal: MainCalendar): Ymd | null {
  const m = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return null
  const v = { y: Number(m[3]), m: Number(m[2]), d: Number(m[1]) }
  if (v.m < 1 || v.m > 12 || v.d < 1) return null
  if (cal === "hijri") return v.d > hijriMonthLength(v.y, v.m) ? null : fromHijri(v)
  return v.y < 1 || v.d > monthLength(v.y, v.m) ? null : v
}

/** The calendar a full typed date is in, by its year: Hijri years are far below any Gregorian year in use (1318 to 1500 against 1900 on). */
const calendarOfTyped = (text: string): MainCalendar => (Number(text.slice(6)) < 1700 ? "hijri" : "gregory")

export const dateOfYmd = (g: Ymd) => new Date(g.y, g.m - 1, g.d)
const dayKey = (d: Date) => d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate()

export type TypedError = "invalid" | "tooEarly" | "tooLate" | "outOfRange" | "order" | null

/**
 * The text, error and handlers of one typeable date input. `commit` gets the parsed day (or undefined when cleared) on
 * blur / Enter; while the field has focus the parent's value doesn't overwrite what is being typed.
 */
export function useTypedDate({
  value,
  onCommit,
  min,
  max,
  check,
  calendar,
  eitherCalendar = false,
}: {
  value?: Date
  onCommit: (d: Date | undefined) => void
  min?: Date
  max?: Date
  /** An extra rule after the date is valid (range: "to" can't be before "from"). */
  check?: (d: Date) => TypedError
  /** Lock the typed calendar (e.g. "gregory" for a pack expiry as printed); defaults to the main calendar from prefs. */
  calendar?: MainCalendar
  /** Also take a date typed in the other calendar, told by its year (D544). Once committed it is shown in the field's own calendar, like a picked day. */
  eitherCalendar?: boolean
}) {
  const dates = useDates()
  const cal = calendar ?? dates.calendar
  const numeric = cal === "gregory" ? dates.g.numeric : dates.numeric
  const parse = (s: string) => parseTyped(s, eitherCalendar ? calendarOfTyped(s) : cal)
  const shown = value ? numeric(value) : ""
  const [text, setText] = React.useState(shown)
  const [error, setError] = React.useState<TypedError>(null)
  const focused = React.useRef(false)
  // The value changed from outside (the picker, a reset): show it.
  React.useEffect(() => {
    if (!focused.current) setText(shown)
  }, [shown])
  const commit = () => {
    if (!text) {
      setError(null)
      if (value) onCommit(undefined)
      return
    }
    const g = parse(text)
    if (!g) return setError("invalid")
    const d = dateOfYmd(g)
    const lo = min && dayKey(d) < dayKey(min)
    const hi = max && dayKey(d) > dayKey(max)
    if (lo || hi) return setError(min && max ? "outOfRange" : lo ? "tooEarly" : "tooLate")
    const extra = check?.(d) ?? null
    if (extra) return setError(extra)
    setError(null)
    setText(numeric(d))
    if (!value || dayKey(value) !== dayKey(d)) onCommit(d)
  }
  const parsed = error ? null : parse(text)
  return {
    text,
    error,
    setError,
    /** The day the text shows right now (parsed as it is typed), or undefined while it is partial or wrong: the hint follows it, never a stale value. */
    current: parsed ? dateOfYmd(parsed) : undefined,
    /** Show a picked day at once (the picker's Apply). */
    show: (d?: Date) => {
      setText(d ? numeric(d) : "")
      setError(null)
    },
    inputProps: {
      value: text,
      inputMode: "numeric" as const,
      autoComplete: "off",
      dir: "ltr" as const,
      onFocus: () => {
        focused.current = true
      },
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        setText(maskDate(e.target.value))
        if (error) setError(null)
      },
      onBlur: () => {
        focused.current = false
        commit()
      },
      onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") {
          e.preventDefault()
          commit()
        }
      },
    },
  }
}

/** The error text under a field, in the page language. */
export function useTypedErrorText() {
  const t = useTranslations("common.dateField")
  const dates = useDates()
  return (e: TypedError, min?: Date, max?: Date) =>
    !e ? null : e === "invalid" || e === "order" ? t(e) : t(e, { min: min ? dates.numeric(min) : "", max: max ? dates.numeric(max) : "" })
}

/** Field shell: the DS input look (h-9, border, card, focus ring) around the inputs and the calendar button. */
export const fieldShell =
  "flex h-9 w-full items-center gap-2 rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-[input[aria-invalid=true]]:border-destructive data-[disabled]:opacity-50"

export const fieldInput = "min-w-0 flex-1 bg-transparent text-start tabular-nums outline-none placeholder:text-muted-foreground rtl:text-right"

/** Muted hint and error lines under a date field (ids for aria-describedby). */
export function FieldLines({ hint, hintId, error, errorId, className }: { hint?: string | null; hintId: string; error?: string | null; errorId: string; className?: string }) {
  if (!hint && !error) return null
  return (
    <div className={cn("flex flex-col gap-0.5 text-xs", className)}>
      {hint && (
        <span id={hintId} className="text-muted-foreground tabular-nums">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </div>
  )
}
