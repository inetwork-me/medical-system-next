"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { getHelpStatus, listPastHelpIncidents, type ApiHelpIncident, type ApiHelpMaintenance, type ApiHelpPastIncident, type ApiHelpStatus } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Unavailable } from "@/components/auth/parts"
import { usePageTitle } from "@/components/shell/page-title"
import { useSampleData } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { HelpLoadFailed, both, useHelpRead } from "./live"
import { StatusTab } from "./news"
import { Card, HelpFrame, Note, useHelpText } from "./parts"

const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]
const riyadhToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date())

/** "10:20" today, "12 Nov 10:20" on another day, and the day of the week in front of a planned time. */
function useStatusTimes() {
  const { ar, date } = useHelpText()
  const clock = (at: string) => at.slice(11, 16)
  const isToday = (at: string) => at.slice(0, 10) === riyadhToday()
  const stamp = (at: string) => (isToday(at) ? clock(at) : `${date(at)} ${clock(at)}`)
  const day = (at: string) => `${(ar ? DAYS_AR : DAYS_EN)[new Date(`${at.slice(0, 10)}T00:00:00Z`).getUTCDay()]} ${date(at)}`
  const range = (from: string, to: string) => (from.slice(0, 10) === to.slice(0, 10) ? `${day(from)} · ${clock(from)}–${clock(to)}` : `${day(from)} · ${clock(from)} – ${day(to)} · ${clock(to)}`)
  return { isToday, clock, stamp, range }
}

function Banner({ x }: { x: ApiHelpIncident }) {
  const t = useTranslations("help.statusPage")
  const { b } = useHelpText()
  const { stamp } = useStatusTimes()
  return (
    <div className="flex items-center gap-3 rounded-xl bg-warning-soft p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card text-warning">
        <Icon name="danger" size={20} />
      </span>
      <div className="flex flex-col gap-0.5">
        <span className="text-lg font-semibold text-warning-soft-foreground">{b(both(x.title_en, x.title_ar))}</span>
        <span className="text-xs text-warning-soft-foreground">{t("byTeam", { time: stamp(x.updated_at) })}</span>
      </div>
    </div>
  )
}

/** Every service with the reason nothing is said about it. Nothing measures them, so there is no bar, percentage or state. */
function Services({ services }: { services: ApiHelpStatus["services"] }) {
  const t = useTranslations("help.statusPage")
  const ta = useTranslations("common.availability")
  return (
    <Card title={t("services")} description={t("notMeasured")}>
      <ul className="flex flex-col">
        {services.map((s) => (
          <li key={s.key} className="flex flex-col gap-x-3 gap-y-1 border-b py-3 first:pt-0 last:border-b-0 md:flex-row md:items-center">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm text-foreground">{t(`service.${s.key}.name`)}</span>
              <span className="text-xs text-muted-foreground">{t(`service.${s.key}.usedFor`)}</span>
            </div>
            <span className="text-xs text-muted-foreground">{ta(s.reason === "third_party" ? "thirdParty" : "notAvailable")}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Incident({ x }: { x: ApiHelpIncident }) {
  const t = useTranslations("help.statusPage")
  const { b } = useHelpText()
  const { stamp, isToday, clock } = useStatusTimes()
  return (
    <Card title={t("incident", { title: b(both(x.title_en, x.title_ar)) })} description={isToday(x.started_at) ? t("since", { time: clock(x.started_at) }) : t("sinceDay", { time: stamp(x.started_at) })}>
      <ol className="flex flex-col gap-3">
        {x.updates.map((u, i) => (
          <li key={u.id} className="flex gap-3">
            <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", i === 0 ? "bg-warning" : "bg-border")} aria-hidden />
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-foreground">{t("stage", { time: stamp(u.at), stage: t(`stages.${u.step}`) })}</span>
              <span className="text-sm text-muted-foreground">{b(both(u.text_en, u.text_ar))}</span>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}

function Maintenance({ rows }: { rows: ApiHelpMaintenance[] }) {
  const t = useTranslations("help.statusPage")
  const { b } = useHelpText()
  const { range, stamp } = useStatusTimes()
  const updated = rows.reduce((last, m) => (m.updated_at > last ? m.updated_at : last), "")
  return (
    <Card title={t("maintenance")} description={t("byTeam", { time: stamp(updated) })}>
      <ul className="flex flex-col gap-3">
        {rows.map((m) => (
          <li key={m.id} className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
              <Icon name="calendar-2" size={18} />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm text-foreground">{b(both(m.title_en, m.title_ar))}</span>
              <span className="text-sm text-foreground">{range(m.starts_at, m.ends_at)}</span>
              <span className="text-xs text-muted-foreground">{b(both(m.text_en, m.text_ar))}</span>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** The last 90 days, five at a time. */
function Past({ first }: { first: ApiHelpStatus["past"] }) {
  const t = useTranslations("help.statusPage")
  const ta = useTranslations("help.actions")
  const { b, date } = useHelpText()
  const [more, setMore] = React.useState<{ page: number; rows: ApiHelpPastIncident[] }>({ page: 1, rows: [] })
  const [busy, setBusy] = React.useState(false)
  const rows = [...first.data, ...more.rows]
  const showMore = async () => {
    setBusy(true)
    try {
      const page = more.page + 1
      const res = await listPastHelpIncidents(page)
      // An incident solved in the meantime moves the pages by one: no row shows twice.
      setMore((m) => ({ page, rows: [...m.rows, ...res.data.filter((x) => ![...first.data, ...m.rows].some((y) => y.id === x.id))] }))
    } catch {
      toast.error(t("moreFailed"), { retry: () => void showMore() })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card title={t("past")}>
      <ul className="flex flex-col">
        {rows.map((p) => (
          <li key={p.id} className="flex flex-col gap-0.5 border-b py-3 first:pt-0 last:border-b-0">
            <span className="text-sm text-foreground">{b(both(p.title_en, p.title_ar))}</span>
            <span className="text-xs text-muted-foreground">{t("solved", { date: date(p.solved_at) })}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">{t("showing", { n: rows.length, total: first.meta.total })}</p>
        {more.page * first.meta.per_page < first.meta.total && (
          <Button variant="outline" size="sm" loading={busy} onClick={showMore}>
            {ta("showMore")}
          </Button>
        )}
      </div>
    </Card>
  )
}

function StatusLoading() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-4 xl:gap-6">
      <Skeleton className="h-18 w-full rounded-xl" />
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
        <Skeleton className="h-6 w-40" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  )
}

/** System status on a real session (HLP-04, D453): only what our team wrote. Status messages wait for a mail and SMS service (D454). */
export function LiveStatusTab() {
  const t = useTranslations("help.statusPage")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("help.tabs")
  usePageTitle({ title: tt("status"), crumbs: [{ label: tn("help"), href: "/help" }] })
  const status = useHelpRead("status", (_, signal) => getHelpStatus(signal).then((r) => r.data))
  const d = status.data
  return (
    <HelpFrame
      actions={
        <Unavailable reason="thirdParty">
          <Button variant="outline" disabled>
            <Icon name="notification" size={18} />
            {t("getUpdates")}
          </Button>
        </Unavailable>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          {status.state === "loading" && <StatusLoading />}
          {(status.state === "error" || status.state === "missing") && <HelpLoadFailed onRetry={status.reload} />}
          {d && (
            <>
              {d.incidents.map((x) => (
                <Banner key={x.id} x={x} />
              ))}
              {d.incidents.length === 0 && d.maintenance.length === 0 && <Note>{t("nothing")}</Note>}
              <Services services={d.services} />
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          {d?.incidents.map((x) => <Incident key={x.id} x={x} />)}
          {!!d?.maintenance.length && <Maintenance rows={d.maintenance} />}
          {!!d?.past.data.length && <Past first={d.past} />}
          <Unavailable reason="thirdParty">
            <Button variant="outline" disabled className="w-full">
              <Icon name="notification" size={18} />
              {t("getStatusUpdates")}
            </Button>
          </Unavailable>
        </div>
      </div>
    </HelpFrame>
  )
}

/** The API on a real session, the sample content in the sample build. */
export function StatusRoute() {
  return useSampleData() ? <StatusTab /> : <LiveStatusTab />
}
