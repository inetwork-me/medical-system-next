"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import { cn } from "@/lib/utils"
import { clinicToday, hijriMonthName, hYmd } from "@/lib/calendar"
import { HIJRI_RANGE, fromHijri, hijriMonthLength, type Ymd } from "@/lib/hijri"
import { Icon } from "@/components/ds/icon"
import { buttonVariants } from "@/components/ui/button"

/**
 * DS sheet 10 · Date Picker · Calendar = Hijri (v13.5): the Umm al-Qura month grid with the same surface as the Gregorian
 * <Calendar> — header "Jumada II 1448" at the start, outline prev/next at the end (one Hijri month each), weekdays from
 * Sunday, days of the previous and next months muted, today ringed, selected / range ends primary, range middle accent.
 * Values in and out are Gregorian Dates (local midnight, like react-day-picker); only the grid is Hijri.
 */
type Range = { from?: Date; to?: Date }

const DAY = 86_400_000
/** Gregorian Ymd → local-midnight Date (what the Gregorian calendar hands back). */
const dateOf = (g: Ymd) => new Date(g.y, g.m - 1, g.d)
const key = (d: Date) => d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate()
const addMonths = (v: { y: number; m: number }, n: number) => {
  const i = v.y * 12 + (v.m - 1) + n
  return { y: Math.floor(i / 12), m: (i % 12) + 1 }
}

export function HijriCalendar(
  props: { className?: string; defaultMonth?: Date } & (
    | { mode: "single"; selected?: Date; onSelect: (d: Date | undefined) => void }
    | { mode: "range"; selected?: Range; onSelect: (r: Range | undefined) => void }
  )
) {
  const locale = useLocale()
  const ar = locale === "ar"
  const today = clinicToday()
  const anchor = props.defaultMonth ?? today
  const start = hYmd(anchor) ?? hYmd(today)!
  const [view, setView] = React.useState({ y: start.y, m: start.m })
  const todayKey = Number(today.replaceAll("-", ""))

  const first = fromHijri({ y: view.y, m: view.m, d: 1 })
  const len = hijriMonthLength(view.y, view.m)
  const prevLen = hijriMonthLength(addMonths(view, -1).y, addMonths(view, -1).m)
  const firstDate = first ? dateOf(first) : new Date()
  const lead = firstDate.getDay()
  const total = Math.ceil((lead + len) / 7) * 7
  const cells = Array.from({ length: total }, (_, i) => {
    const date = new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate() - lead + i)
    const n = i - lead + 1
    const outside = n < 1 || n > len
    const day = n < 1 ? prevLen + n : n > len ? n - len : n
    return { date, day, outside }
  })
  const weeks = Array.from({ length: total / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
  // 2023-01-01 was a Sunday.
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2023, 0, 1 + i)
    return ar ? new Intl.DateTimeFormat("ar", { weekday: "narrow" }).format(d) : new Intl.DateTimeFormat("en", { weekday: "short" }).format(d).slice(0, 2)
  })

  const sel = props.selected
  const single = props.mode === "single" ? (sel as Date | undefined) : undefined
  const range = props.mode === "range" ? (sel as Range | undefined) : undefined
  const state = (d: Date) => {
    const k = key(d)
    if (props.mode === "single") return single && key(single) === k ? "single" : null
    const f = range?.from ? key(range.from) : null
    const t = range?.to ? key(range.to) : null
    if (f === k && (t === null || t === k)) return "single"
    if (f === k) return "start"
    if (t === k) return "end"
    if (f !== null && t !== null && k > f && k < t) return "middle"
    return null
  }
  const pick = (d: Date) => {
    if (props.mode === "single") return props.onSelect(d)
    const from = range?.from
    if (!from || range?.to) return props.onSelect({ from: d, to: undefined })
    return props.onSelect(+d < +from ? { from: d, to: from } : { from, to: d })
  }

  const canPrev = view.y * 12 + view.m > HIJRI_RANGE.h.from.y * 12 + 1
  const canNext = view.y * 12 + view.m < HIJRI_RANGE.h.to.y * 12 + 12
  const navBtn = cn(buttonVariants({ variant: "outline", size: "icon-sm" }), "select-none disabled:opacity-50")

  return (
    <div data-slot="calendar" data-calendar="hijri" dir={ar ? "rtl" : "ltr"} className={cn("flex w-full flex-col gap-3", props.className)}>
      <div className="flex h-8 items-center gap-2">
        <span className="flex-1 text-sm font-medium text-foreground select-none" aria-live="polite">
          {hijriMonthName(view.m, locale)} {view.y}
        </span>
        <div className="flex items-center gap-1.5">
          <button type="button" className={navBtn} disabled={!canPrev} onClick={() => setView((v) => addMonths(v, -1))} aria-label={ar ? "الشهر السابق" : "Previous month"}>
            <Icon name="arrow-left-1" size={16} />
          </button>
          <button type="button" className={navBtn} disabled={!canNext} onClick={() => setView((v) => addMonths(v, 1))} aria-label={ar ? "الشهر الجاي" : "Next month"}>
            <Icon name="arrow-right-1" size={16} />
          </button>
        </div>
      </div>
      <div role="grid" aria-label={`${hijriMonthName(view.m, locale)} ${view.y}`} className="w-full">
        <div role="row" className="flex gap-0.5">
          {weekdays.map((w, i) => (
            <span key={i} role="columnheader" className="flex-1 text-center text-xs font-normal text-muted-foreground select-none">
              {w}
            </span>
          ))}
        </div>
        {weeks.map((week, wi) => (
          <div key={wi} role="row" className="mt-1 flex w-full gap-0.5">
            {week.map((c) => {
              const s = state(c.date)
              return (
                <div key={+c.date / DAY} role="gridcell" className="relative h-8.5 flex-1 p-0 text-center select-none">
                  <button
                    type="button"
                    onClick={() => pick(c.date)}
                    data-day={`${c.date.getFullYear()}-${String(c.date.getMonth() + 1).padStart(2, "0")}-${String(c.date.getDate()).padStart(2, "0")}`}
                    data-today={key(c.date) === todayKey || undefined}
                    data-outside={c.outside || undefined}
                    data-selected-single={s === "single" || undefined}
                    data-range-start={s === "start" || undefined}
                    data-range-end={s === "end" || undefined}
                    data-range-middle={s === "middle" || undefined}
                    aria-pressed={s !== null}
                    className={cn(
                      "flex size-full cursor-pointer items-center justify-center rounded-md text-xs text-foreground tabular-nums transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
                      "data-[outside]:text-muted-foreground",
                      "data-[today]:ring-1 data-[today]:ring-primary data-[today]:ring-inset",
                      "data-[range-middle]:bg-accent data-[range-middle]:text-accent-foreground",
                      "data-[selected-single]:bg-primary data-[selected-single]:font-medium data-[selected-single]:text-primary-foreground",
                      "data-[range-start]:bg-primary data-[range-start]:font-medium data-[range-start]:text-primary-foreground",
                      "data-[range-end]:bg-primary data-[range-end]:font-medium data-[range-end]:text-primary-foreground"
                    )}
                  >
                    {c.day}
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
