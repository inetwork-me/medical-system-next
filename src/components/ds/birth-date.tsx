"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { DEMO_TODAY } from "@/lib/mock/clock"
import { mainCalendar } from "@/lib/calendar"
import { HIJRI_MONTHS, HIJRI_RANGE, cmpYmd as cmp, fromHijri, hijriMonthLength, isoOf, monthLength, toHijri, weekdayOf, ymdOf, type Ymd } from "@/lib/hijri"
import { Icon } from "@/components/ds/icon"
import { FieldLines, dateOfYmd, fieldInput, fieldShell, useTypedDate, useTypedErrorText } from "@/components/ds/date-field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"

/**
 * The one birth date picker for every person in the app (design v9.1 "Patients · Birth date picker", v9.2 "Doctors · Birth
 * date picker"). Never use a plain month calendar for a birth date.
 *
 * Year first → month → day. Gregorian / Hijri switch (Umm al-Qura; both values are stored), an "Or type it" box
 * (DD/MM/YYYY; a full date jumps to the result), steps that go back when clicked, a 12-year grid around `defaultYear`
 * (else 30 years ago). Desktop: 380 dialog; mobile: bottom sheet. No future dates; warns over 120 years. Grids read right
 * to left in Arabic; arrows move, Enter selects, Esc closes.
 *
 * personType "patient": "Only the year is known" (saved as 1 July, flagged estimated) and the age group + guardian line.
 * personType "staff": staff have an ID card, so no estimated option ("Must match the ID card" instead) and age only.
 */
export type BirthValue = { birthDate: string; birthHijri: string; birthEstimated: boolean }
export type PersonType = "patient" | "staff"

type Cal = "g" | "h"
type Step = "year" | "month" | "day"

const daysIn = (cal: Cal, y: number, m: number) => (cal === "g" ? monthLength(y, m) : hijriMonthLength(y, m))
const toG = (cal: Cal, v: Ymd) => (cal === "g" ? v : fromHijri(v))
/** First year the Umm al-Qura table covers, per calendar. */
const MIN_YEAR: Record<Cal, number> = { g: HIJRI_RANGE.g.from.y, h: HIJRI_RANGE.h.from.y }

/** Whole years from `g` to `today` (ISO). */
export function ageOn(g: Ymd, today = DEMO_TODAY) {
  const t = ymdOf(today)
  return t.y - g.y - (t.m < g.m || (t.m === g.m && t.d < g.d) ? 1 : 0)
}
export const ageGroup = (age: number) => (age < 18 ? "child" : age < 60 ? "adult" : "senior")

/** Month and weekday labels: Gregorian from Intl in the page language (Latin digits); Hijri from the Umm al-Qura names. */
function useCalText() {
  const locale = useLocale()
  const lang = locale === "ar" ? "ar" : "en"
  // Plain "ar" is Gregorian in ICU (ar-SA would default to Hijri); the Hijri names come from the Umm al-Qura table below.
  const tag = lang === "ar" ? "ar" : "en-GB"
  return React.useMemo(() => {
    const month = new Intl.DateTimeFormat(tag, { month: "short", timeZone: "UTC" })
    const monthLong = new Intl.DateTimeFormat(tag, { month: "long", timeZone: "UTC" })
    const wd = new Intl.DateTimeFormat(tag, { weekday: lang === "ar" ? "narrow" : "short", timeZone: "UTC" })
    const wdLong = new Intl.DateTimeFormat(tag, { weekday: "short", timeZone: "UTC" })
    return {
      lang,
      monthName: (cal: Cal, m: number, long = false) => (cal === "h" ? HIJRI_MONTHS[lang][m - 1] : (long ? monthLong : month).format(new Date(Date.UTC(2000, m - 1, 1))).replace("Sept", "Sep")),
      // 2023-01-01 was a Sunday.
      weekdays: Array.from({ length: 7 }, (_, i) => wd.format(new Date(Date.UTC(2023, 0, 1 + i))).slice(0, lang === "ar" ? 1 : 2)),
      weekdayName: (g: Ymd) => wdLong.format(new Date(Date.UTC(g.y, g.m - 1, g.d))),
    }
  }, [lang, tag])
}

/** Arrow keys move inside a grid of buttons (columns `cols`), mirrored in RTL; Enter is the button's own click. */
function gridKeys(cols: number, rtl: boolean) {
  return (e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: cols, ArrowUp: -cols }
    const step = keys[e.key]
    if (!step) return
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = buttons[Math.max(0, Math.min(buttons.length - 1, (i < 0 ? 0 : i) + step))]
    if (next) {
      e.preventDefault()
      next.focus()
    }
  }
}

const cell =
  "flex h-11 items-center justify-center rounded-lg border bg-card text-sm text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"

export function BirthDatePicker({
  value,
  onApply,
  onOpenChange,
  personType = "patient",
  defaultYear,
  today = DEMO_TODAY,
}: {
  value: BirthValue
  onApply: (v: BirthValue) => void
  onOpenChange: (o: boolean) => void
  personType?: PersonType
  /** Gregorian year the year grid opens on when there's no value yet (e.g. from the national ID); else 30 years ago. */
  defaultYear?: number
  /** The app's "today" (ISO) for age and the no-future rule. */
  today?: string
}) {
  const t = useTranslations("common.birth")
  const c = useCalText()
  const rtl = c.lang === "ar"
  const staff = personType === "staff"
  const todayG = React.useMemo(() => ymdOf(today), [today])
  const todayH = React.useMemo(() => toHijri(todayG) ?? todayG, [todayG])
  const initial = value.birthDate ? ymdOf(value.birthDate) : null
  const startYear = initial?.y ?? defaultYear ?? todayG.y - 30
  // v13.5: opens on the main calendar from Settings (Hijri by default).
  const firstCal: Cal = mainCalendar() === "hijri" ? "h" : "g"
  const [cal, setCal] = React.useState<Cal>(firstCal)
  // Opens on the year step, on the saved year's page, or the default year's — in the calendar it opens on.
  const initialIn = initial && firstCal === "h" ? toHijri(initial) ?? initial : initial
  const startIn = initialIn?.y ?? (firstCal === "h" ? toHijri({ y: startYear, m: 7, d: 1 })?.y ?? todayH.y - 31 : startYear)
  const [sel, setSel] = React.useState<Partial<Ymd>>(initialIn && !value.birthEstimated ? initialIn : initialIn ? { y: initialIn.y } : {})
  const [page, setPage] = React.useState(Math.floor(startIn / 12) * 12)
  const [view, setView] = React.useState<{ y: number; m: number }>({ y: startIn, m: initialIn?.m ?? 1 })
  const [step, setStep] = React.useState<Step>("year")
  const [estimated, setEstimated] = React.useState(!staff && value.birthEstimated)
  const [typed, setTyped] = React.useState("")
  const [typedError, setTypedError] = React.useState<string | null>(null)
  const now = cal === "g" ? todayG : todayH
  const age = (g: Ymd) => ageOn(g, today)

  /* ---------- calendar switch: carry the selection over */
  const switchCal = (next: Cal) => {
    if (next === cal) return
    const g = sel.y ? toG(cal, { y: sel.y, m: sel.m ?? 7, d: sel.d ?? 1 }) : null
    const conv = g ? (next === "h" ? toHijri(g) : g) : null
    setCal(next)
    setSel(conv ? (sel.d ? conv : sel.m ? { y: conv.y, m: conv.m } : { y: conv.y }) : {})
    const base = next === "h" ? toHijri({ y: startYear, m: 7, d: 1 })?.y ?? todayH.y - 31 : startYear
    const y = conv?.y ?? base
    setPage(Math.floor(y / 12) * 12)
    setView({ y, m: conv?.m ?? 1 })
    setTyped("")
    setTypedError(null)
  }

  /* ---------- picks */
  // Picking the same year / month again keeps the rest of the saved date (reopen → 1979 → Mar still shows the 15th).
  const pickYear = (y: number) => {
    const same = sel.y === y && !estimated
    setSel(same ? sel : { y })
    setView({ y, m: same && sel.m ? sel.m : 1 })
    if (!estimated) setStep("month")
  }
  const pickMonth = (m: number) => {
    setSel(sel.y === view.y && sel.m === m ? sel : { y: view.y, m })
    setView({ y: view.y, m })
    setStep("day")
  }
  const pickDay = (d: number) => setSel({ y: view.y, m: view.m, d })

  /* ---------- typed date */
  const onType = (v: string) => {
    setTyped(v)
    const m = v.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
    if (!m) {
      setTypedError(v.trim().length >= 10 ? t("typedInvalid") : null)
      return
    }
    const ymd = { y: Number(m[3]), m: Number(m[2]), d: Number(m[1]) }
    if (ymd.m < 1 || ymd.m > 12 || ymd.d < 1 || ymd.d > daysIn(cal, ymd.y, ymd.m)) return setTypedError(t("typedInvalid"))
    if (cmp(ymd, now) > 0) return setTypedError(t("future"))
    const g = toG(cal, ymd)
    if (!g || !toHijri(g)) return setTypedError(t("outOfRange"))
    setTypedError(null)
    setEstimated(false)
    setSel(ymd)
    setView({ y: ymd.y, m: ymd.m })
    setPage(Math.floor(ymd.y / 12) * 12)
    setStep("day")
  }

  /* ---------- result: both calendars, or null when the day is outside the Umm al-Qura table */
  const full = sel.y && sel.m && sel.d ? (sel as Ymd) : null
  const both = (g: Ymd | null) => {
    const h = g ? toHijri(g) : null
    return g && h ? { g, h } : null
  }
  const result: { g: Ymd; h: Ymd } | null = estimated && sel.y ? both(cal === "g" ? { y: sel.y, m: 7, d: 1 } : fromHijri({ y: sel.y, m: 7, d: 1 })) : full ? both(toG(cal, full)) : null
  const years = result ? age(result.g) : null
  const apply = () => {
    if (!result) return
    onApply({ birthDate: isoOf(result.g), birthHijri: isoOf(result.h), birthEstimated: estimated })
    onOpenChange(false)
  }

  /* ---------- texts */
  const subtitle =
    step === "year"
      ? t(cal === "h" ? "subYearHijri" : "subYear")
      : step === "month"
        ? t("subMonth", { year: sel.y ?? view.y })
        : t("subDay", { month: c.monthName(cal, view.m, true), year: view.y })
  const gText = (g: Ymd) => `${c.weekdayName(g)} ${g.d} ${c.monthName("g", g.m)} ${g.y}`
  const hText = (h: Ymd) => `${h.d} ${c.monthName("h", h.m)} ${h.y}`
  // v13.5: the summary leads with the main calendar (Hijri by default); the other calendar is the muted line under it.
  const mainText = (r: { g: Ymd; h: Ymd }) => (firstCal === "h" ? `${c.weekdayName(r.g)} ${hText(r.h)}` : gText(r.g))
  const otherLine = (r: { g: Ymd; h: Ymd }) => (firstCal === "h" ? t("gregorianLine", { date: `${r.g.d} ${c.monthName("g", r.g.m)} ${r.g.y}` }) : t("hijriLine", { date: hText(r.h) }))

  const stepPill = (s: Step, label: string, done: string | null) => {
    const active = step === s
    const reachable = s === "year" || (s === "month" && !!sel.y && !estimated) || (s === "day" && !!sel.m && !estimated)
    return (
      <button
        type="button"
        disabled={!reachable}
        onClick={() => setStep(s)}
        aria-current={active ? "step" : undefined}
        className={cn(
          "flex h-8 min-w-0 flex-1 cursor-pointer items-center justify-between gap-1 rounded-md px-2.5 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default",
          active ? "bg-primary text-primary-foreground" : done ? "bg-accent text-primary" : "bg-muted text-muted-foreground"
        )}
      >
        <span className="truncate">{label}</span>
        {!active && done && <span className="truncate">{done}</span>}
      </button>
    )
  }
  const nav = (onPrev: () => void, onNext: () => void, prevDisabled: boolean, nextDisabled: boolean, title: React.ReactNode, onTitle?: () => void) => (
    <div className="flex items-center gap-2">
      {onTitle ? (
        <button type="button" onClick={onTitle} className="flex cursor-pointer items-center gap-1 rounded-sm text-sm font-medium text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {title}
          <Icon name="arrow-down" size={16} className="text-muted-foreground" />
        </button>
      ) : (
        <span className="text-sm font-medium text-foreground tabular-nums">{title}</span>
      )}
      <span className="flex-1" />
      <Button variant="outline" size="icon-sm" onClick={onPrev} disabled={prevDisabled} aria-label={t("prev")}>
        <Icon name="arrow-left-1" size={18} />
      </Button>
      <Button variant="outline" size="icon-sm" onClick={onNext} disabled={nextDisabled} aria-label={t("next")}>
        <Icon name="arrow-right-1" size={18} />
      </Button>
    </div>
  )

  /* ---------- day grid */
  const dayCells = () => {
    const len = daysIn(cal, view.y, view.m)
    const firstG = toG(cal, { y: view.y, m: view.m, d: 1 })
    const lead = firstG ? weekdayOf(firstG) : 0
    const prevLen = view.m === 1 ? daysIn(cal, view.y - 1, 12) : daysIn(cal, view.y, view.m - 1)
    const total = Math.ceil((lead + len) / 7) * 7
    return Array.from({ length: total }, (_, i) => {
      const d = i - lead + 1
      if (d < 1) return { d: prevLen + d, out: true }
      if (d > len) return { d: d - len, out: true }
      return { d, out: false }
    })
  }
  const minYear = MIN_YEAR[cal]
  const moveMonth = (delta: number) => {
    let m = view.m + delta
    let y = view.y
    if (m < 1) [m, y] = [12, y - 1]
    if (m > 12) [m, y] = [1, y + 1]
    setView({ y, m })
  }

  const primary =
    step === "day" || (step === "year" && estimated) ? (
      <Button onClick={apply} disabled={!result}>
        {t("apply")}
      </Button>
    ) : undefined

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={subtitle}
      icon="calendar-2"
      width="sm:max-w-95"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={primary}
    >
      {step === "year" && (
        <>
          <Segmented<Cal>
            value={cal}
            onValueChange={switchCal}
            options={[
              { value: "h", label: t("hijri") },
              { value: "g", label: t("gregorian") },
            ]}
            aria-label={t("calendar")}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="birth-typed" className="text-sm font-medium text-foreground">
              {t("typeIt")}
            </label>
            <div className="relative" dir="ltr">
              <Icon name="calendar-2" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="birth-typed"
                dir="ltr"
                inputMode="numeric"
                value={typed}
                onChange={(e) => onType(e.target.value)}
                placeholder={cal === "h" ? t("typePhHijri") : t("typePh")}
                aria-invalid={!!typedError || undefined}
                className={cn("ps-9", rtl ? "text-end" : "text-start")}
              />
            </div>
            {typedError && <p className="text-xs text-destructive">{typedError}</p>}
          </div>
        </>
      )}

      <div className="flex gap-2">
        {stepPill("year", t("year"), sel.y ? String(sel.y) : null)}
        {stepPill("month", t("month"), sel.m && !estimated ? (cal === "h" ? String(sel.m) : c.monthName(cal, sel.m)) : null)}
        {stepPill("day", t("day"), sel.d && !estimated ? String(sel.d) : null)}
      </div>

      {step === "year" && (
        <>
          {nav(
            () => setPage((p) => p - 12),
            () => setPage((p) => p + 12),
            page <= minYear,
            page + 12 > now.y,
            <bdi dir="ltr">{`${page} – ${page + 11}`}</bdi>
          )}
          <div role="grid" aria-label={t("year")} className="grid grid-cols-4 gap-2" onKeyDown={gridKeys(4, rtl)}>
            {Array.from({ length: 12 }, (_, i) => page + i).map((y) => (
              <button key={y} type="button" className={cn(cell, "tabular-nums")} aria-pressed={sel.y === y} disabled={y > now.y || y < minYear} onClick={() => pickYear(y)}>
                {y}
              </button>
            ))}
          </div>
          {staff ? (
            <p className="text-xs text-muted-foreground">{t("idCard")}</p>
          ) : (
            <div className="flex items-center gap-2.5">
              <Checkbox
                id="birth-estimated"
                checked={estimated}
                onCheckedChange={(v) => {
                  setEstimated(v === true)
                  setTyped("")
                  setTypedError(null)
                }}
              />
              <label htmlFor="birth-estimated" className="cursor-pointer text-sm text-foreground">
                {t("onlyYear")}
              </label>
            </div>
          )}
          {estimated && result && (
            <Summary text={t("estimatedSummary", { year: sel.y!, age: years! })} sub={otherLine(result)} warn={years! > 120 ? t("over120") : undefined} />
          )}
        </>
      )}

      {step === "month" && (
        <>
          {nav(
            () => setView((v) => ({ ...v, y: v.y - 1 })),
            () => setView((v) => ({ ...v, y: v.y + 1 })),
            view.y <= minYear,
            view.y >= now.y,
            view.y,
            () => {
              setPage(Math.floor(view.y / 12) * 12)
              setStep("year")
            }
          )}
          <div role="grid" aria-label={t("month")} className="grid grid-cols-3 gap-2" onKeyDown={gridKeys(3, rtl)}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <button
                key={m}
                type="button"
                className={cell}
                aria-pressed={sel.y === view.y && sel.m === m}
                disabled={view.y > now.y || (view.y === now.y && m > now.m)}
                onClick={() => pickMonth(m)}
              >
                {c.monthName(cal, m, cal === "g" && c.lang === "ar")}
              </button>
            ))}
          </div>
        </>
      )}

      {step === "day" && (
        <>
          {nav(
            () => moveMonth(-1),
            () => moveMonth(1),
            view.y < minYear || (view.y === minYear && view.m <= 1),
            view.y > now.y || (view.y === now.y && view.m >= now.m),
            `${c.monthName(cal, view.m, true)} ${view.y}`,
            () => setStep("month")
          )}
          <div className="grid grid-cols-7 text-center text-xs text-muted-foreground">
            {c.weekdays.map((w, i) => (
              <span key={i} className="py-1">
                {w}
              </span>
            ))}
          </div>
          <div role="grid" aria-label={t("day")} className="-mt-2 grid grid-cols-7 gap-y-1" onKeyDown={gridKeys(7, rtl)}>
            {dayCells().map((x, i) =>
              x.out ? (
                <span key={i} className="flex h-9 items-center justify-center text-sm text-muted-foreground/70 tabular-nums">
                  {x.d}
                </span>
              ) : (
                <button
                  key={i}
                  type="button"
                  aria-pressed={sel.y === view.y && sel.m === view.m && sel.d === x.d}
                  disabled={cmp({ y: view.y, m: view.m, d: x.d }, now) > 0 || !both(toG(cal, { y: view.y, m: view.m, d: x.d }))}
                  onClick={() => pickDay(x.d)}
                  className="mx-auto flex h-9 w-11 cursor-pointer items-center justify-center rounded-lg text-sm text-foreground tabular-nums outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                >
                  {x.d}
                </button>
              )
            )}
          </div>
          {result && (
            <Summary
              text={staff ? t("summaryStaff", { date: mainText(result), age: years! }) : t("summary", { date: mainText(result), age: years!, group: t(`groups.${ageGroup(years!)}`) })}
              sub={otherLine(result)}
              warn={years! > 120 ? t("over120") : !staff && years! < 18 ? t("guardian") : undefined}
              tone={years! > 120 ? "warning" : "info"}
            />
          )}
        </>
      )}
    </ResponsiveDialog>
  )
}

function Summary({ text, sub, warn, tone = "warning" }: { text: string; sub: string; warn?: string; tone?: "warning" | "info" }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg bg-muted/70 px-3 py-2.5">
      <span className="text-sm text-foreground">{text}</span>
      <span className="text-xs text-muted-foreground">{sub}</span>
      {warn && <span className={cn("pt-1 text-xs", tone === "warning" ? "text-warning-soft-foreground" : "text-info-soft-foreground")}>{warn}</span>}
    </div>
  )
}

/** The Date of birth input for every form: shows the date (or "1988 · estimated"), opens the picker. */
export function BirthDateField({
  value,
  onChange,
  placeholder,
  personType = "patient",
  defaultYear,
  today,
  eitherCalendar,
  ...aria
}: {
  value: BirthValue
  onChange: (v: BirthValue) => void
  placeholder: string
  personType?: PersonType
  defaultYear?: number
  today?: string
  /** Also take a date typed in the other calendar (D544: the tracking page, where a family types it). */
  eitherCalendar?: boolean
  id?: string
  "aria-invalid"?: boolean
  "aria-describedby"?: string
  "aria-required"?: boolean
}) {
  const t = useTranslations("common.birth")
  const tf = useTranslations("common.dateField")
  const dates = useDates()
  const [open, setOpen] = React.useState(false)
  const [focus, setFocus] = React.useState(false)
  const ids = { hint: React.useId(), error: React.useId() }
  const todayIso = today ?? DEMO_TODAY
  // v13.5.1: the trigger is typeable too — dd/mm/yyyy in the main calendar, no future days, inside the Umm al-Qura table.
  const typed = useTypedDate({
    value: value.birthDate && !value.birthEstimated ? dateOfYmd(ymdOf(value.birthDate)) : undefined,
    onCommit: (d) => {
      if (!d) return onChange({ birthDate: "", birthHijri: "", birthEstimated: false })
      const g = { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }
      const h = toHijri(g)
      if (h) onChange({ birthDate: isoOf(g), birthHijri: isoOf(h), birthEstimated: false })
    },
    min: dateOfYmd(HIJRI_RANGE.g.from),
    max: dateOfYmd(ymdOf(todayIso)),
    eitherCalendar,
  })
  const errorText = useTypedErrorText()(typed.error, dateOfYmd(HIJRI_RANGE.g.from), dateOfYmd(ymdOf(todayIso)))
  const hint = typed.current && !value.birthEstimated && dates.hasSecond() ? dates.otherDate(typed.current) : null
  const describedBy = [aria["aria-describedby"], hint && ids.hint, errorText && ids.error].filter(Boolean).join(" ") || undefined
  const picker = open && (
    <BirthDatePicker
      value={value}
      onApply={(v) => {
        typed.show(v.birthDate && !v.birthEstimated ? dateOfYmd(ymdOf(v.birthDate)) : undefined)
        onChange(v)
      }}
      onOpenChange={setOpen}
      personType={personType}
      defaultYear={defaultYear}
      today={today}
    />
  )
  // An estimated date ("Year 1979 · estimated") isn't a day to type over: the field opens the picker, as before.
  if (value.birthDate && value.birthEstimated)
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-3 text-start text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
          {...aria}
        >
          <Icon name="calendar-2" size={16} className="text-muted-foreground" />
          <span className="flex-1 truncate tabular-nums">{t("estimatedValue", { year: dates.year(value.birthDate) })}</span>
        </button>
        {picker}
      </>
    )
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className={fieldShell}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={tf("choose")}
          className="-ms-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Icon name="calendar-2" size={16} />
        </button>
        <input
          {...typed.inputProps}
          id={aria.id}
          aria-invalid={aria["aria-invalid"] || !!typed.error || undefined}
          aria-required={aria["aria-required"]}
          aria-describedby={describedBy}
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
          onClick={() => !typed.text && setOpen(true)}
          onKeyDown={(e) => {
            if (e.altKey && e.key === "ArrowDown") {
              e.preventDefault()
              setOpen(true)
            }
            typed.inputProps.onKeyDown(e)
          }}
        />
      </div>
      <FieldLines hint={hint} hintId={ids.hint} error={errorText} errorId={ids.error} />
      {picker}
    </div>
  )
}
