"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { isModuleEnabled } from "@/lib/modules"
import { ActionMenu } from "@/components/ds/action-menu"
import { ButtonGroup } from "@/components/ds/button-group"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Segmented } from "@/components/ds/segmented"
import { Button } from "@/components/ui/button"
import { DefaultActions, HomeCareFrame, useHcDialog } from "./frame"
import { HcCard, HcNotice, Kpi, Latin, PriorityChip, SOURCE_ICON, VisitBadge, ltrRun } from "./parts"
import { suggestFor } from "./plan"
import { suggested } from "./rules"
import { useUnitRows } from "./rows"
import { useLaterRequests } from "./store"
import { useDates } from "@/i18n/dates"
import { useHc } from "./text"
import type { Source, Visit } from "./types"

/** Average time from request to assignment today (minutes; from the request log). */
const AVG_ASSIGN_MIN = 14
const TARGET_ASSIGN_MIN = 20
type Filter = "all" | "waiting" | "assigned" | "done"
const inFilter = (v: Visit, f: Filter) =>
  f === "all" ? true : f === "waiting" ? v.status === "waiting" : f === "done" ? v.status === "done" : v.status === "assigned" || v.status === "onTheWay" || v.status === "atPatient"

/**
 * Home care · Requests: 4 KPIs, Requests today (newest first, All / Waiting / Assigned / Done) with the suggested unit and
 * Assign, or the unit and its status; then "Where requests come from" and "How we suggest a unit".
 */
export function HomeCareRequests() {
  return (
    <HomeCareFrame actions={<DefaultActions />}>
      <Body />
    </HomeCareFrame>
  )
}

function Body() {
  const { t } = useHc()
  const { visits, now } = useUnitRows()
  const today = visits.filter((v) => !v.earlier).sort((a, b) => b.requestedAt - a.requestedAt)
  const by = (s: Source) => today.filter((v) => v.source === s).length
  const waiting = today.filter((v) => v.status === "waiting")
  const onWay = visits.filter((v) => v.status === "onTheWay").length
  const atPt = visits.filter((v) => v.status === "atPatient").length
  const oldest = waiting.length ? Math.max(...waiting.map((v) => Math.floor(now - v.requestedAt))) : 0
  return (
    <>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi icon="clipboard-text" tone="info" label={t("requests.kpi.today")} value={today.length} caption={t("requests.kpi.todayText", { app: by("nabdiApp"), appt: by("appointments"), calls: by("callCentre") })} />
        <Kpi icon="timer-1" tone="warning" label={t("kpi.waiting")} value={waiting.length} caption={waiting.length ? t("kpi.oldest", { n: oldest }) : t("kpi.noneWaiting")} />
        <Kpi icon="ambulance" tone="success" label={t("requests.kpi.progress")} value={onWay + atPt} caption={t("requests.kpi.progressText", { way: onWay, at: atPt })} />
        <Kpi icon="tick-circle" tone="success" label={t("requests.kpi.avg")} value={t("min", { n: AVG_ASSIGN_MIN })} caption={t("requests.kpi.target", { n: TARGET_ASSIGN_MIN })} />
      </div>
      <RequestsTable list={today} />
      <LaterCard />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        <SourcesCard counts={{ nabdiApp: by("nabdiApp"), appointments: by("appointments"), callCentre: by("callCentre") }} />
        <HowCard />
      </div>
    </>
  )
}

function RequestsTable({ list }: { list: Visit[] }) {
  const { t, b, p, name, age, need, time, win } = useHc()
  const open = useHcDialog()
  const { rows, visits, now } = useUnitRows()
  const [filter, setFilter] = React.useState<Filter>("all")
  const shown = list.filter((v) => inFilter(v, filter))
  // The request just taken by phone (newest first), for the guide and the eye.
  const fresh = list.find((v) => v.id.startsWith("v-new-"))?.id
  const units = rows.map((r) => r.u)
  const sug = (v: Visit) => suggested(suggestFor(v, units, visits, Math.floor(now), (u) => rows.find((r) => r.u.id === u.id)!.pos))
  const sub = (v: Visit) => {
    const patient = p(v)
    return [age(v), ...(patient.guardian ? [t("requests.guardian", { name: b(patient.guardian.name) })] : patient.note ? [b(patient.note)] : [])].join(" · ")
  }
  const unitCell = (v: Visit) => {
    if (v.status === "waiting") {
      const s = sug(v)
      return (
        <span className="flex items-center justify-end gap-3">
          {s && (
            <span className="text-xs whitespace-nowrap text-muted-foreground">
              <bdi>{t("requests.suggested", { unit: ltrRun(s.unitId) })}</bdi>
            </span>
          )}
          <ButtonGroup>
            <RowMenu v={v} />
            <Button size="sm" onClick={() => open({ kind: "assign", visitId: v.id })} data-flow="hc-assign">
              {t("assign.button")}
            </Button>
          </ButtonGroup>
        </span>
      )
    }
    if (v.status === "cancelled") return <VisitBadge status="cancelled" />
    return (
      <span className="flex items-center justify-end gap-3">
        {v.ambulanceId && (
          <span className="text-sm font-medium">
            <Latin>{v.ambulanceId}</Latin>
          </span>
        )}
        <VisitBadge status={v.status} />
        {v.status === "assigned" && <RowMenu v={v} />}
      </span>
    )
  }
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <HcCard
      title={t("requests.title")}
      text={t("requests.text")}
      className="@container/rq"
      flow="hc-requests"
      action={
        <div className="hidden md:block" data-flow="hc-filter">
          <FilterSeg filter={filter} setFilter={setFilter} list={list} />
        </div>
      }
    >
      <div className="-mx-4 overflow-x-auto px-4 md:hidden" data-flow="hc-filter">
        <FilterSeg filter={filter} setFilter={setFilter} list={list} />
      </div>
      {shown.length === 0 ? (
        <EmptyState icon="clipboard-text" title={t("requests.none")} className="py-8" />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border @3xl/rq:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[12%]" />
                <col className="w-[16%]" />
                <col className="w-[15%]" />
                <col className="w-[13%]" />
                <col className="w-[11%]" />
                <col />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["requested", "patient", "service", "area", "priority"] as const).map((k) => (
                    <th key={k} className={th}>
                      {t(`requests.col.${k}`)}
                    </th>
                  ))}
                  <th className={cn(th, "text-end")}>{t("requests.col.ambulance")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((v) => (
                  <tr key={v.id} data-flow={v.id === fresh ? "hc-new-row" : undefined} className={cn("border-t", v.id === fresh && "bg-accent/50")}>
                    <td className={td}>
                      <span className="flex flex-col">
                        <Latin>{time(v.requestedAt)}</Latin>
                        <span className="text-xs text-muted-foreground">{t(`source.${v.source}`)}</span>
                      </span>
                    </td>
                    <td className={td}>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{name(v)}</span>
                        <span className="truncate text-xs text-muted-foreground">{sub(v)}</span>
                      </span>
                    </td>
                    <td className={td}>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{b(v.service)}</span>
                        <span className="truncate text-xs text-muted-foreground">{need(v.needs[0])}</span>
                      </span>
                    </td>
                    <td className={td}>
                      <span className="flex flex-col">
                        <span className="truncate">{b(v.area)}</span>
                        <Latin className="text-xs text-muted-foreground">{win(v.window)}</Latin>
                      </span>
                    </td>
                    <td className={td}>
                      <PriorityChip priority={v.priority} />
                    </td>
                    <td className={td}>{unitCell(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col rounded-lg border @3xl/rq:hidden">
            {shown.map((v) => (
              <li key={v.id} data-flow={v.id === fresh ? "hc-new-row" : undefined} className={cn("flex flex-col gap-2 border-b p-3 last:border-b-0", v.id === fresh && "bg-accent/50")}>
                <div className="flex items-start gap-2">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">
                      <bdi>{`${name(v)} · ${sub(v)}`}</bdi>
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>{[b(v.service), b(v.area), ltrRun(win(v.window))].join(" · ")}</bdi>
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>{`${ltrRun(time(v.requestedAt))} · ${t(`source.${v.source}`)}`}</bdi>
                    </span>
                  </div>
                  <PriorityChip priority={v.priority} />
                </div>
                <div className="flex justify-end">{unitCell(v)}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </HcCard>
  )
}

/** ⋯ on a request that hasn't started (waiting or assigned): Cancel visit (v17.1). */
function RowMenu({ v }: { v: Visit }) {
  const { t, b, name, win } = useHc()
  const open = useHcDialog()
  return (
    <ActionMenu
      title={name(v)}
      description={<bdi>{[b(v.service), ltrRun(win(v.window))].join(" · ")}</bdi>}
      width="w-56"
      trigger={
        <Button variant="outline" size="icon-sm" aria-label={t("requests.more", { name: name(v) })} data-flow="hc-more">
          <Icon name="more" size={18} />
        </Button>
      }
      groups={[[{ key: "cancel", icon: "close-circle", label: t("cancelVisit.menu"), destructive: true, onSelect: () => open({ kind: "cancel", visitId: v.id }), flow: "hc-cancel" }]]}
    />
  )
}

function FilterSeg({ filter, setFilter, list }: { filter: Filter; setFilter: (f: Filter) => void; list: Visit[] }) {
  const { t } = useHc()
  return (
    <Segmented
      value={filter}
      onValueChange={setFilter}
      aria-label={t("requests.filter")}
      className="w-max"
      options={(["all", "waiting", "assigned", "done"] as const).map((f) => ({ value: f, label: <span className="whitespace-nowrap">{`${t(`requests.f.${f}`)} · ${list.filter((v) => inFilter(v, f)).length}`}</span> }))}
    />
  )
}

function SourcesCard({ counts }: { counts: Record<Source, number> }) {
  const { t } = useHc()
  const apptsOn = isModuleEnabled("appointments")
  return (
    <HcCard title={t("sources.title")} text={t("sources.text")} className="h-full">
      <ul className="flex flex-col rounded-lg border">
        {(["nabdiApp", "appointments", "callCentre"] as const).map((s) => (
          <li key={s} className={cn("flex items-center gap-3 border-b p-3 last:border-b-0", s === "appointments" && !apptsOn && "opacity-50")}>
            <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", s === "nabdiApp" ? "bg-success-soft text-success" : s === "appointments" ? "bg-info-soft text-info" : "bg-muted text-muted-foreground")}>
              <Icon name={SOURCE_ICON[s]} size={18} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">{t(`sources.${s}`)}</span>
              <span className="text-xs text-muted-foreground">{s === "appointments" && !apptsOn ? t("sources.off") : t(`sources.${s}Text`)}</span>
            </div>
            <span className="text-sm font-semibold tabular-nums">{counts[s]}</span>
          </li>
        ))}
      </ul>
      <HcNotice tone="info">{t("sources.notice")}</HcNotice>
    </HcCard>
  )
}

function HowCard() {
  const { t } = useHc()
  return (
    <HcCard title={t("how.title")} text={t("how.text")} className="h-full">
      <ol className="flex flex-col rounded-lg border">
        {([1, 2, 3] as const).map((n) => (
          <li key={n} className="flex flex-col gap-0.5 border-b p-3 last:border-b-0">
            <span className="text-sm font-medium text-foreground">{t(`how.s${n}`)}</span>
            <span className="text-xs text-muted-foreground">{t(`how.s${n}Text`)}</span>
          </li>
        ))}
      </ol>
    </HcCard>
  )
}

/** Requests booked for a later day: not in today's queue or counts; each joins the requests on its own day. */
function LaterCard() {
  const { t, b, name, win } = useHc()
  const dates = useDates()
  const later = useLaterRequests()
  if (!later.length) return null
  return (
    <HcCard title={t("requests.later.title")} text={t("requests.later.text")}>
      <ul className="flex flex-col overflow-hidden rounded-lg border">
        {[...later]
          .sort((x, y) => x.date.localeCompare(y.date) || x.window.from - y.window.from)
          .map((v) => (
            <li key={v.id} className="flex items-center gap-3 border-b p-3 last:border-b-0">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{name(v)}</span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{[b(v.service), b(v.area)].join(" · ")}</bdi>
                </span>
              </div>
              <span className="inline-flex h-5 items-center rounded-sm bg-secondary px-2 text-xs whitespace-nowrap text-muted-foreground">
                <bdi>{`${dates.dayMonth(v.date)} · ${ltrRun(win(v.window))}`}</bdi>
              </span>
            </li>
          ))}
      </ul>
    </HcCard>
  )
}
