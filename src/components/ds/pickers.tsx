"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates, type Dates } from "@/i18n/dates"
import type { DateRange } from "react-day-picker"

import { cn } from "@/lib/utils"
import type { MainCalendar } from "@/lib/calendar"
import { Icon } from "@/components/ds/icon"
import { HijriCalendar } from "@/components/ds/hijri-calendar"
import { FieldLines, fieldInput, fieldShell, useTypedDate, useTypedErrorText } from "@/components/ds/date-field"
import { Segmented } from "@/components/ds/segmented"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Command, CommandCheck, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

const triggerClass =
  "flex h-9 w-full cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-3 text-start text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive data-[placeholder]:text-muted-foreground"

/** Hijri | Gregorian switch on top of the picker (v13.5). Hijri first, so it's rightmost in Arabic. */
function CalendarSwitch({ value, onChange }: { value: MainCalendar; onChange: (c: MainCalendar) => void }) {
  const t = useTranslations("common.birth")
  return (
    <Segmented<MainCalendar>
      value={value}
      onValueChange={onChange}
      options={[
        { value: "hijri", label: t("hijri") },
        { value: "gregory", label: t("gregorian") },
      ]}
      aria-label={t("calendar")}
      className="w-full [&>*]:flex-1"
    />
  )
}

/** "Wed, 8 Jumada II 1448 · 18 Nov" / «الأربعاء 8 جمادى الآخرة 1448 · 18 نوفمبر» — the Hijri footer of the picker. */
const hijriFooter = (dates: Dates, d: Date, ar: boolean) =>
  `${ar ? dates.g.weekdayLong(d) : `${dates.g.weekdayShort(d)},`} ${dates.h.dayMonth(d)} ${dates.h.year(d)} · ${dates.g.dayMonth(d)}`

type FieldAria = { id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string; "aria-required"?: boolean }
const joinIds = (...ids: (string | false | null | undefined)[]) => ids.filter(Boolean).join(" ") || undefined

/** The calendar button at the start of the field: "Choose date" / «اختر التاريخ» (v13.5.1). Same icon and place as before. */
function CalendarButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("common.dateField")
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("choose")}
      className="-ms-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <Icon name="calendar-2" size={16} />
    </button>
  )
}

/** Alt+↓ opens the picker from the input. */
const altDown = (open: () => void) => (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.altKey && e.key === "ArrowDown") {
    e.preventDefault()
    open()
  }
}

/**
 * DS sheet 10 · Date Picker (single), v13.5.1: the system date field is a real input — type dd/mm/yyyy in the main calendar
 * (08/06/1448), or open the popover (304 wide, p-4, gap-3, rounded-xl, shadow-md) from the calendar button, Alt+↓ or a
 * click on the empty field. The popover has the Hijri | Gregorian switch (opens on the main calendar), the calendar and a
 * footer: selected date (12 muted) + "Apply" (primary sm). Under the field: the other calendar as a muted hint (unless
 * Settings turns it off) and the typing error. The value stays a Gregorian Date.
 */
export function DatePicker({
  value,
  onChange,
  placeholder,
  className,
  min,
  max,
  calendar,
  hint: lockedHint,
  eitherCalendar,
  ...aria
}: {
  value?: Date
  onChange: (d: Date | undefined) => void
  placeholder: string
  className?: string
  min?: Date
  max?: Date
  /**
   * Lock the field to one calendar (v16.0: "gregory" for a pack expiry, as printed on the pack): typing and the grid use
   * it and the Hijri | Gregorian switch is hidden. Omitted = the main calendar from prefs, with the switch (unchanged).
   */
  calendar?: MainCalendar
  /** With a locked calendar: the line under the field (e.g. "Gregorian, as printed on the pack") instead of the other-calendar hint. */
  hint?: string
  /** Also take a date typed in the other calendar, told by its year (D554: the patient forms). */
  eitherCalendar?: boolean
} & FieldAria) {
  const t = useTranslations("common.actions")
  const tf = useTranslations("common.dateField")
  const ar = useLocale() === "ar"
  const dates = useDates()
  const ids = { hint: React.useId(), error: React.useId() }
  const [open, setOpen] = React.useState(false)
  const [focus, setFocus] = React.useState(false)
  const [draft, setDraft] = React.useState<Date | undefined>(value)
  const [cal, setCal] = React.useState<MainCalendar>(calendar ?? dates.calendar)
  // A date typed while the picker is open becomes its selected day, so Apply keeps it.
  const commitTyped = (d: Date | undefined) => {
    setDraft(d)
    onChange(d)
  }
  const typed = useTypedDate({ value, onCommit: commitTyped, min, max, calendar, eitherCalendar })
  const errorText = useTypedErrorText()(typed.error, min, max)
  const hint = calendar ? (lockedHint ?? null) : typed.current && dates.hasSecond() ? dates.otherDate(typed.current) : null
  const openPicker = () => {
    setDraft(value)
    setCal(calendar ?? dates.calendar)
    setOpen(true)
  }

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      <Popover open={open} onOpenChange={(o) => (o ? openPicker() : setOpen(false))}>
        <PopoverAnchor asChild>
          <div className={fieldShell}>
            <CalendarButton onClick={openPicker} />
            <input
              {...typed.inputProps}
              id={aria.id}
              aria-invalid={aria["aria-invalid"] || !!typed.error || undefined}
              aria-required={aria["aria-required"]}
              aria-describedby={joinIds(aria["aria-describedby"], hint && ids.hint, errorText && ids.error)}
              placeholder={focus ? tf("mask") : placeholder}
              className={fieldInput}
              onFocus={() => {
                typed.inputProps.onFocus()
                setFocus(true)
              }}
              onBlur={() => {
                typed.inputProps.onBlur()
                setFocus(false)
              }}
              onClick={() => !typed.text && openPicker()}
              onKeyDown={(e) => {
                altDown(openPicker)(e)
                typed.inputProps.onKeyDown(e)
              }}
            />
          </div>
        </PopoverAnchor>
        <PopoverContent align="start" className="w-76 gap-3 shadow-md" onOpenAutoFocus={(e) => e.preventDefault()}>
          {!calendar && <CalendarSwitch value={cal} onChange={setCal} />}
          {cal === "hijri" ? (
            <HijriCalendar mode="single" selected={draft} onSelect={setDraft} defaultMonth={draft} />
          ) : (
            <Calendar mode="single" selected={draft} onSelect={setDraft} defaultMonth={draft} />
          )}
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums">
              {draft && (cal === "hijri" ? hijriFooter(dates, draft, ar) : dates.g.weekday(draft))}
            </span>
            <Button
              size="sm"
              onClick={() => {
                setOpen(false)
                // A wrong typed date stays with its message unless another day was picked.
                if (typed.error && draft?.getTime() === value?.getTime()) return
                typed.show(draft)
                onChange(draft)
              }}
            >
              {t("apply")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <FieldLines hint={hint} hintId={ids.hint} error={errorText} errorId={ids.error} />
    </div>
  )
}

/**
 * Range variant (reports, filters): two typeable halves (from – to) with the same mask and checks; "to" can't be before
 * "from". The popover footer shows "8 – 22 Jumada II 1448 · 15 days".
 */
export function DateRangePicker({
  value,
  onChange,
  placeholder,
  daysLabel,
  className,
  min,
  max,
  ...aria
}: {
  value?: DateRange
  onChange: (r: DateRange | undefined) => void
  placeholder: string
  /** e.g. (n) => t("days", { n }) — module supplies the plural string. */
  daysLabel: (days: number) => string
  className?: string
  min?: Date
  max?: Date
} & FieldAria) {
  const t = useTranslations("common.actions")
  const tf = useTranslations("common.dateField")
  const dates = useDates()
  const ids = { hint: React.useId(), error: React.useId() }
  const [open, setOpen] = React.useState(false)
  const [focus, setFocus] = React.useState(false)
  const [draft, setDraft] = React.useState<DateRange | undefined>(value)
  const [cal, setCal] = React.useState<MainCalendar>(dates.calendar)
  const key = (d?: Date) => (d ? d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate() : 0)
  // A range typed while the picker is open becomes its selected range, so Apply keeps it.
  const set = (r: DateRange) => {
    const next = r.from || r.to ? r : undefined
    setDraft(next)
    onChange(next)
  }
  const from = useTypedDate({ value: value?.from, onCommit: (d) => set({ from: d, to: value?.to }), min, max, check: (d) => (value?.to && key(d) > key(value.to) ? "order" : null) })
  const to = useTypedDate({ value: value?.to, onCommit: (d) => set({ from: value?.from, to: d }), min, max, check: (d) => (value?.from && key(d) < key(value.from) ? "order" : null) })
  const errText = useTypedErrorText()
  const errorText = errText(from.error, min, max) ?? errText(to.error, min, max)
  const label = (r?: DateRange, f: Pick<Dates, "numeric"> = dates) =>
    r?.from && r.to ? `${f.numeric(r.from)} – ${f.numeric(r.to)}` : r?.from ? f.numeric(r.from) : ""
  const days = draft?.from && draft.to ? Math.round((+draft.to - +draft.from) / 86_400_000) + 1 : 0
  const hint = from.current && to.current && dates.hasSecond() ? `${dates.otherDayMonth(from.current)} – ${dates.otherDate(to.current)}` : null
  const openPicker = () => {
    setDraft(value)
    setCal(dates.calendar)
    setOpen(true)
  }
  const half = (h: typeof from, which: "from" | "to") => (
    <input
      {...h.inputProps}
      id={which === "from" ? aria.id : undefined}
      aria-label={tf(which)}
      aria-invalid={aria["aria-invalid"] || !!h.error || undefined}
      aria-required={aria["aria-required"]}
      aria-describedby={joinIds(aria["aria-describedby"], hint && ids.hint, errorText && ids.error)}
      placeholder={focus ? tf("mask") : which === "from" ? placeholder : ""}
      className={cn(fieldInput, "w-0")}
      onFocus={() => {
        h.inputProps.onFocus()
        setFocus(true)
      }}
      onBlur={() => {
        h.inputProps.onBlur()
        setFocus(false)
      }}
      onClick={() => !from.text && !to.text && openPicker()}
      onKeyDown={(e) => {
        altDown(openPicker)(e)
        h.inputProps.onKeyDown(e)
      }}
    />
  )
  const empty = !from.text && !to.text && !focus

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      <Popover open={open} onOpenChange={(o) => (o ? openPicker() : setOpen(false))}>
        <PopoverAnchor asChild>
          <div className={fieldShell}>
            <CalendarButton onClick={openPicker} />
            {half(from, "from")}
            <span aria-hidden className={cn("text-muted-foreground", empty && "invisible")}>
              –
            </span>
            {half(to, "to")}
          </div>
        </PopoverAnchor>
        <PopoverContent align="start" className="w-76 gap-3 shadow-md" onOpenAutoFocus={(e) => e.preventDefault()}>
          <CalendarSwitch value={cal} onChange={setCal} />
          {cal === "hijri" ? (
            <HijriCalendar mode="range" selected={draft} onSelect={(r) => setDraft(r?.from ? { from: r.from, to: r.to } : undefined)} defaultMonth={draft?.from} />
          ) : (
            <Calendar mode="range" selected={draft} onSelect={setDraft} defaultMonth={draft?.from} />
          )}
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums">
              {days > 0 && draft?.from && draft.to && `${cal === "hijri" ? dates.h.dayRange(draft.from, draft.to) : label(draft, dates.g)} · ${daysLabel(days)}`}
            </span>
            <Button
              size="sm"
              onClick={() => {
                setOpen(false)
                // A wrong typed date stays with its message unless another range was picked.
                if ((from.error || to.error) && key(draft?.from) === key(value?.from) && key(draft?.to) === key(value?.to)) return
                from.show(draft?.from)
                to.show(draft?.to)
                onChange(draft)
              }}
            >
              {t("apply")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <FieldLines hint={hint} hintId={ids.hint} error={errorText} errorId={ids.error} />
    </div>
  )
}

export type ComboOption = { value: string; label: string; group?: string }

/**
 * DS sheet 10 · Combobox: input-style trigger → searchable options list (Command) in a popover the width
 * of the trigger. Selected option = accent + tick-circle.
 */
export function Combobox({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  className,
  onSearch,
  flow,
  ...aria
}: {
  options: ComboOption[]
  value?: string
  onChange: (v: string) => void
  placeholder: string
  searchPlaceholder: string
  emptyText: string
  className?: string
  /** Server-side search: the list is the server's answer to the typed text, so the built-in filter is switched off. */
  onSearch?: (q: string) => void
  "aria-invalid"?: boolean
  id?: string
  /** Guided-flow hooks (v17.0): `data-flow` on the trigger, `<flow>-list` on the options list, `<flow>-opt-<value>` on each option. */
  flow?: string
}) {
  const [open, setOpen] = React.useState(false)
  const selected = options.find((o) => o.value === value)
  const groups = Array.from(new Set(options.map((o) => o.group ?? "")))

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          className={cn(triggerClass, className)}
          data-placeholder={!selected || undefined}
          data-flow={flow}
          {...aria}
        >
          <span className="flex-1 truncate">{selected?.label ?? placeholder}</span>
          <Icon name="arrow-down" size={16} className="text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-60 p-0">
        <Command shouldFilter={!onSearch}>
          <CommandInput placeholder={searchPlaceholder} onValueChange={onSearch} />
          <CommandList data-flow={flow && `${flow}-list`}>
            <CommandEmpty>{emptyText}</CommandEmpty>
            {groups.map((g) => (
              <CommandGroup key={g || "_"} heading={g || undefined}>
                {options
                  .filter((o) => (o.group ?? "") === g)
                  .map((o) => (
                    <CommandItem
                      key={o.value}
                      value={o.label}
                      data-checked={o.value === value}
                      data-flow={flow && `${flow}-opt-${o.value}`}
                      onSelect={() => {
                        onChange(o.value)
                        setOpen(false)
                      }}
                    >
                      <span className="flex-1">{o.label}</span>
                      <CommandCheck checked={o.value === value} />
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
