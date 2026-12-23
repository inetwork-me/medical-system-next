"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { ApiError, listReportSchedules, sendReportScheduleNow, type ApiReportScheduleRow } from "@/lib/api"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { useRepAccess } from "./access"
import { useB } from "./parts"
import { LiveScheduleDialog } from "./schedule-live-dialog"
import { useWhenText } from "./schedules"
import { appendRows, nextSendOf } from "./schedules-live"
import { SchedulesView } from "./schedules-view"

/** Next send: "Today 23:00" / "Tomorrow 07:00" / "Sun 29 Nov" / "1 Dec", from the API's instant; "—" while paused. */
function useLiveNext() {
  const t = useTranslations("reports.schedules.next")
  const locale = useLocale()
  const dates = useDates()
  return (s: ApiReportScheduleRow) => {
    if (!s.next_send_at || s.status === "paused") return "—"
    const { kind, day, time } = nextSendOf(s.next_send_at)
    if (kind !== "date") return t(kind, { time })
    if (s.frequency !== "weekly") return dates.dayMonth(day)
    const wd = new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { weekday: locale === "ar" ? "long" : "short", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`))
    return `${wd} ${dates.dayMonth(day)}`
  }
}

type Got = { rows: ApiReportScheduleRow[]; page: number; last: number }

/**
 * Widget / Rep Schedules on the real session (REP-09). The API sends a page at a time; the design has no pager, so the next page is
 * read when the end of the list comes into view. Send now queues the files; mail is not connected yet, which the card and the toast say.
 */
export function LiveSchedulesList({ saved, onSaved }: { saved: number | null; onSaved: (id: number) => void }) {
  const t = useTranslations("reports.schedules")
  const tl = useTranslations("reports.schedules.live")
  const ta = useTranslations("common.availability")
  const tc = useTranslations("common.actions")
  const b = useB()
  const when = useWhenText()
  const next = useLiveNext()
  const can = useRepAccess().can("schedule")
  const [got, setGot] = React.useState<Got | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [open, setOpen] = React.useState<ApiReportScheduleRow | null>(null)
  const [sending, setSending] = React.useState<number | null>(null)
  const [moreFailed, setMoreFailed] = React.useState(false)

  React.useEffect(() => {
    const ctl = new AbortController()
    listReportSchedules(1, ctl.signal).then(
      (res) => setGot({ rows: res.data, page: 1, last: res.meta.last_page }),
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [attempt])
  const reload = () => {
    setFailed(false)
    setGot(null)
    setMoreFailed(false)
    setAttempt((n) => n + 1)
  }

  // The next page, when the end of the list is near the screen.
  const end = React.useRef<HTMLDivElement>(null)
  const page = got?.page ?? 0
  const more = !!got && page < got.last && !moreFailed
  React.useEffect(() => {
    const el = end.current
    if (!more || !el) return
    const ctl = new AbortController()
    let asked = false
    const seen = new IntersectionObserver(
      (entries) => {
        if (asked || !entries.some((e) => e.isIntersecting)) return
        asked = true
        listReportSchedules(page + 1, ctl.signal).then(
          (res) => setGot((g) => g && { rows: appendRows(g.rows, res.data), page: page + 1, last: res.meta.last_page }),
          () => {
            if (!ctl.signal.aborted) setMoreFailed(true)
          }
        )
      },
      { rootMargin: "400px" }
    )
    seen.observe(el)
    return () => {
      seen.disconnect()
      ctl.abort()
    }
  }, [more, page])

  const sendNow = (s: ApiReportScheduleRow) => {
    if (sending !== null) return
    setSending(s.id)
    sendReportScheduleNow(s.id).then(
      () => {
        setSending(null)
        toast.success(t("sent"), { description: `${t("sentText")} · ${ta("thirdParty")}` })
      },
      (e) => {
        setSending(null)
        // Paused or failed since the list was read: show it as it is now.
        if (e instanceof ApiError && e.fieldErrors?.status) {
          toast.warning(tl("notActive"), { description: tl("notActiveText") })
          reload()
        } else toast.error(tl("sendFailed"), { description: tl("errorText"), retry: () => sendNow(s) })
      }
    )
  }

  const action = (s: ApiReportScheduleRow, compact: boolean) => {
    if (!can) return null
    const name = b(s.name)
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
      <Button size="sm" variant="outline" onClick={() => sendNow(s)} disabled={sending === s.id} aria-label={t("sendNowLabel", { name })}>
        {t("sendNow")}
      </Button>
    )
  }

  const body = failed ? (
    <EmptyState icon="danger" title={tl("error")} description={tl("errorText")} actions={<Button onClick={reload}>{tc("tryAgain")}</Button>} className="py-12" />
  ) : !got ? (
    <div className="flex flex-col" role="status" aria-label={tl("loading")}>
      {Array.from({ length: 6 }, (_, i) => (
        <SkeletonRow key={i} cells={[140, 90, 90, 72]} />
      ))}
    </div>
  ) : undefined

  return (
    <SchedulesView
      note={ta("thirdParty")}
      body={body}
      rows={(got?.rows ?? []).map((s) => ({
        id: String(s.id),
        name: b(s.name),
        when: when(s),
        to: t("to", { n: s.people, format: s.format === "pdf" ? "PDF" : "Excel" }),
        next: next(s),
        status: s.status,
        reason: s.failure ? tl(`failure.${s.failure}`) : undefined,
        fresh: s.id === saved,
        action: (compact) => action(s, compact),
      }))}
    >
      {more && (
        <div ref={end} role="status" aria-label={tl("loading")}>
          <SkeletonRow cells={[140, 90, 90, 72]} />
        </div>
      )}
      {moreFailed && (
        <div role="alert" className="flex items-center gap-2 text-xs text-muted-foreground">
          {tl("moreFailed")}
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setMoreFailed(false)}>
            {tc("tryAgain")}
          </Button>
        </div>
      )}
      {open && <LiveScheduleDialog target={open.target} targetName={open.name} onOpenChange={(o) => !o && setOpen(null)} onSaved={onSaved} />}
    </SchedulesView>
  )
}
