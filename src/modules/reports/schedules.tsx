"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { REP_NOW, REP_TODAY, addDays, nextSend, type Schedule } from "./data"
import { useB } from "./parts"
import { repCan } from "./roles"
import { ScheduleDialog } from "./schedule-dialog"
import { SCHEDULES } from "./schedules-data"
import { SchedulesView } from "./schedules-view"
import { logSend, useRepRole, useSavedSchedules, useSchedules } from "./store"

/** "Every Sunday · 08:00" / "Every day · 07:00" / "1st of the month · 09:00" / "Every 3 months" (Riyadh time). */
export function useWhenText() {
  const t = useTranslations("reports.schedules.when")
  const locale = useLocale()
  const ar = locale === "ar"
  return (s: Pick<Schedule, "frequency" | "day" | "time">) => {
    if (s.frequency === "quarterly") return t("quarterly")
    if (s.frequency === "daily") return t("daily", { time: s.time })
    if (s.frequency === "monthly") return s.day === 1 ? t("first", { time: s.time }) : t("monthly", { day: ar ? String(s.day) : ordinal(s.day), time: s.time })
    const wd = new Intl.DateTimeFormat(ar ? "ar" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 22 + s.day, 12)))
    // Arabic reads "كل أحد", not "كل الأحد".
    return t("weekly", { day: ar ? wd.replace(/^ال/, "") : wd, time: s.time })
  }
}
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`

/** Next send: "Today 23:00" / "Tomorrow 07:00" / "Sun 29 Nov" / "1 Dec"; a paused schedule has none ("—"). */
export function useNextText() {
  const t = useTranslations("reports.schedules.next")
  const locale = useLocale()
  const dates = useDates()
  return (s: Schedule) => {
    if (s.status === "paused") return "—"
    const at = nextSend(s, REP_NOW)
    const d = at.slice(0, 10)
    const time = at.slice(11, 16)
    if (d === REP_TODAY) return t("today", { time })
    if (d === addDays(REP_TODAY, 1)) return t("tomorrow", { time })
    if (s.frequency === "weekly") {
      const wd = new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { weekday: locale === "ar" ? "long" : "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))
      return `${wd} ${dates.dayMonth(d)}`
    }
    return dates.dayMonth(d)
  }
}

/**
 * Widget / Rep Schedules: "Scheduled reports · Sent by email as PDF or Excel · times are Riyadh time". Table: Report,
 * When, Sends to (people · format), Next send, Status (Active / Paused / Last send failed + reason) and the action —
 * Send now (active; report-sent, logged), Edit (paused) or Fix (failed) → the Schedule dialog. Compact: a list with the
 * send icon, name, "Every day · 07:00 · 5 people · PDF", the status badge and the action. The sample build only: the real session
 * uses LiveSchedulesList (REP-09).
 */
export function SchedulesList() {
  const t = useTranslations("reports.schedules")
  const b = useB()
  const list = useSchedules()
  // The schedule saved last in this session (not one of the stored six): marked so people (and the guide) find it.
  const last = useSavedSchedules()[0]
  const fresh = last && !SCHEDULES.some((y) => y.id === last.id) ? last.id : undefined
  const when = useWhenText()
  const next = useNextText()
  const role = useRepRole()
  const can = repCan(role, "schedule")
  const [open, setOpen] = React.useState<Schedule | null>(null)
  const to = (s: Schedule) => t("to", { n: s.recipients.length, format: s.format === "pdf" ? "PDF" : "Excel" })
  const sendNow = (s: Schedule) => {
    logSend(s, REP_NOW)
    toast.success(t("sent"), { description: t("sentText") })
  }
  const action = (s: Schedule, compact?: boolean) => {
    if (!can) return null
    const name = b(s.targetName)
    if (s.status === "failed")
      return (
        <Button size="sm" variant={compact ? "outline" : "default"} onClick={() => setOpen(s)} aria-label={t("fixLabel", { name })}>
          {t("fix")}
        </Button>
      )
    if (s.status === "paused")
      return (
        <Button size="sm" variant="outline" onClick={() => setOpen(s)} aria-label={t("editLabel", { name })}>
          {t("edit")}
        </Button>
      )
    return (
      <Button size="sm" variant="outline" onClick={() => sendNow(s)} aria-label={t("sendNowLabel", { name })}>
        {t("sendNow")}
      </Button>
    )
  }

  return (
    <SchedulesView rows={list.map((s) => ({ id: s.id, name: b(s.targetName), when: when(s), to: to(s), next: next(s), status: s.status, reason: s.failure && b(s.failure), fresh: s.id === fresh, action: (compact) => action(s, compact) }))}>
      {open && <ScheduleDialog target={open.target} targetName={open.targetName} existing={open} onOpenChange={(o) => !o && setOpen(null)} />}
    </SchedulesView>
  )
}
