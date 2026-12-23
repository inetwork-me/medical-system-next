"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { TICK_MS } from "@/lib/integrations/gps"
import { useIsMobile } from "@/hooks/use-media-query"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Segmented } from "@/components/ds/segmented"
import { Button } from "@/components/ui/button"
import { AMB02_ROUTE, BASES, patientOf } from "./data"
import { DefaultActions, HomeCareFrame, useHcDialog } from "./frame"
import { HOME_CARE_HREF, ambulanceHref } from "./href"
import { LiveMap, streetPath, type MapPath, type Pin } from "./map"
import { HcCard, HcNotice, Kpi, Latin, UnitBadge, UnitTile, ltrRun, type Tone } from "./parts"
import { suggestFor } from "./plan"
import { suggested, type Alert } from "./rules"
import { useUnitRows, type UnitRow } from "./rows"
import { useUnits } from "./store"
import { useHc } from "./text"
import type { Visit } from "./types"

/**
 * Home care · Live map: KPIs (On the way · At a patient · Available · Waiting to assign), the live map with its legend
 * (All / On the way), the Ambulances list (tap one to follow it on the map, tap it again to open it), Waiting to assign
 * with the suggested unit and Assign, and Alerts from GPS and on-board equipment.
 */
export function HomeCareLiveMap() {
  return (
    <HomeCareFrame actions={<DefaultActions />}>
      <LiveMapBody />
    </HomeCareFrame>
  )
}

function LiveMapBody() {
  const { t, time, b } = useHc()
  const { rows, alerts, now, visits } = useUnitRows()
  const [followed, setFollowed] = React.useState<string | undefined>(() => rows.find((r) => r.status === "onTheWay")?.u.id ?? "AMB-02")
  const waiting = visits.filter((v) => v.status === "waiting")
  const onWay = rows.filter((r) => r.status === "onTheWay" || r.status === "delayed")
  const atPt = rows.filter((r) => r.status === "atPatient")
  const avail = rows.filter((r) => r.status === "available")
  const nextEta = onWay.map((r) => r.eta).filter((x): x is number => x !== undefined).sort((a, c) => a - c)[0]
  const oldest = waiting.length ? Math.max(...waiting.map((v) => Math.floor(now - v.requestedAt))) : 0

  return (
    <>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi icon="ambulance" tone="info" label={t("kpi.onTheWay")} value={onWay.length} caption={nextEta !== undefined ? t("kpi.nextArrival", { time: ltrRun(time(nextEta)) }) : undefined} />
        <Kpi icon="house" tone="success" label={t("kpi.atPatient")} value={atPt.length} caption={atPt[0] ? <bdi>{t("kpi.onSite", { unit: ltrRun(atPt[0].u.id), n: atPt[0].onSite ?? 0 })}</bdi> : undefined} />
        <Kpi icon="tick-circle" tone="success" label={t("kpi.available")} value={avail.length} caption={avail[0] ? <bdi>{t("kpi.atBase", { unit: ltrRun(avail[0].u.id), base: b(BASES[0].name) })}</bdi> : undefined} />
        <Kpi icon="timer-1" tone="warning" label={t("kpi.waiting")} value={waiting.length} caption={waiting.length ? t("kpi.oldest", { n: oldest }) : t("kpi.noneWaiting")} />
      </div>
      <div className="grid grid-cols-1 gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <MapCard rows={rows} followed={followed} />
        <UnitsCard rows={rows} followed={followed} onFollow={setFollowed} />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        <WaitingCard waiting={waiting} />
        <AlertsCard alerts={alerts} rows={rows} />
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ map */

export const PIN_TONE: Record<UnitRow["status"], Tone> = { onTheWay: "info", atPatient: "success", available: "success", delayed: "warning", maintenance: "destructive" }

function MapCard({ rows, followed }: { rows: UnitRow[]; followed?: string }) {
  const { t, b, p, time } = useHc()
  const router = useRouter()
  const [filter, setFilter] = React.useState<"all" | "onTheWay">("all")
  // Phones: a taller crop of the same streets (Figma mobile map), so the pins don't crowd.
  const mobile = useIsMobile()
  const shown = rows.filter((r) => r.fix && (filter === "all" || r.status === "onTheWay" || r.status === "delayed"))
  const pins: Pin[] = []
  const paths: MapPath[] = []
  for (const r of shown) {
    const tone = PIN_TONE[r.status]
    const open = () => router.push(ambulanceHref(r.u.id))
    if (r.status === "available") {
      pins.push({ id: r.u.id, at: r.pos, kind: "base", tone, label: <>{`${b(BASES[0].name)} · `}<Latin>{r.u.id}</Latin></>, onClick: open, title: r.u.id, strong: followed === r.u.id })
      continue
    }
    const label =
      r.status === "atPatient"
        ? t("map.onSite", { unit: ltrRun(r.u.id), n: r.onSite ?? 0 })
        : r.status === "delayed"
          ? t("map.stopped", { unit: ltrRun(r.u.id) })
          : t("map.minutes", { unit: ltrRun(r.u.id), n: r.minLeft ?? 0 })
    pins.push({ id: r.u.id, at: r.pos, kind: "unit", tone, label, strong: followed === r.u.id, onClick: open, title: r.u.id })
    if (r.cur && r.cur.status === "onTheWay") {
      const home = p(r.cur).loc
      pins.unshift({ id: `home-${r.cur.id}`, at: home, kind: "home", tone, label: r.status === "delayed" ? b(p(r.cur).short) : `${b(p(r.cur).short)} · ${time(r.eta)}` })
      const i = r.u.id === "AMB-02" ? AMB02_ROUTE.findIndex((x) => x.lat === r.pos.lat && x.lng === r.pos.lng) : -1
      paths.push({ pts: i >= 0 ? AMB02_ROUTE.slice(i) : streetPath(r.pos, home), tone, dashed: r.status === "delayed" })
    }
  }
  const onDuty = rows.filter((r) => r.status !== "maintenance").length
  return (
    <section aria-labelledby="hc-map" data-flow="hc-map" className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-wrap items-start gap-3 p-4 md:p-5">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="hc-map" className="text-lg font-semibold text-foreground">
            {t("map.title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("map.text", { n: onDuty })}</p>
        </div>
        <div className="shrink-0" data-flow="hc-map-filter">
          <Segmented
            value={filter}
            onValueChange={setFilter}
            aria-label={t("map.filter")}
            options={[
              { value: "all", label: t("map.all") },
              { value: "onTheWay", label: <span className="whitespace-nowrap">{t("unitStatus.onTheWay")}</span> },
            ]}
          />
        </div>
      </header>
      <LiveMap label={t("map.title")} pins={pins} paths={paths} view={mobile ? { x: 30, y: 10, w: 560, h: 460 } : undefined} gps={t("map.gpsLive", { n: TICK_MS / 1000 })} className="flex-1 border-y" />
      <ul className="flex flex-wrap gap-x-5 gap-y-1 px-4 py-3 text-xs text-muted-foreground md:px-5">
        {(["onTheWay", "atPatient", "available", "delayed"] as const).map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-full", { onTheWay: "bg-primary", atPatient: "bg-success", available: "bg-success", delayed: "bg-warning" }[k])} />
            {t(`unitStatus.${k}`)}
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ------------------------------------------------------------------ units */

/** One unit's two lines: who / where, then ETA, time on site, or the day's count. */
export function useUnitLines() {
  const { t, b, name, time } = useHc()
  return (r: UnitRow) => {
    const area = r.cur ? b(r.cur.area) : ""
    switch (r.status) {
      case "onTheWay":
        return [t("unit.to", { name: name(r.cur!), area }), t("unit.eta", { time: ltrRun(time(r.eta)), n: r.minLeft ?? 0, km: r.kmLeft ?? 0 })]
      case "delayed":
        return [t("unit.to", { name: name(r.cur!), area }), t("unit.etaStopped", { time: ltrRun(time(r.eta)), n: r.stopped ?? 0, reason: r.u.stopReason ? b(r.u.stopReason) : "" })]
      case "atPatient":
        return [`${name(r.cur!)} · ${area}`, t("unit.onSite", { n: r.onSite ?? 0, service: b(r.cur!.service) })]
      case "available":
        return [t("unit.baseReady", { base: b(BASES[0].name) }), t("unit.doneOf", { done: r.done, total: r.total })]
      default:
        return [r.u.maintenance ? b(r.u.maintenance.what) : "", t("unit.backAt", { time: ltrRun(time(r.u.maintenance?.backAt)) })]
    }
  }
}

function UnitsCard({ rows, followed, onFollow }: { rows: UnitRow[]; followed?: string; onFollow: (id: string) => void }) {
  const { t } = useHc()
  const router = useRouter()
  const lines = useUnitLines()
  return (
    <HcCard
      flow="hc-units"
      title={t("units.title")}
      text={t("units.text", { n: rows.length })}
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={`${HOME_CARE_HREF}/ambulances`}>
            {t("map.all")}
            <Icon name="arrow-right-1" size={16} className="rtl:-scale-x-100" />
          </Link>
        </Button>
      }
    >
      <ul className="flex flex-col gap-4">
        {rows.map((r) => {
          const [sub, line] = lines(r)
          const sel = followed === r.u.id
          return (
            <li key={r.u.id}>
              <button
                type="button"
                aria-pressed={sel}
                data-flow={`hc-follow-${r.u.id}`}
                title={sel ? t("units.open", { unit: r.u.id }) : t("units.follow", { unit: r.u.id })}
                onClick={() => (sel ? router.push(ambulanceHref(r.u.id)) : onFollow(r.u.id))}
                className={cn(
                  "flex w-full cursor-pointer flex-col gap-2 rounded-lg border p-3 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  sel && "border-primary bg-accent hover:bg-accent"
                )}
              >
                <span className="flex items-start gap-2">
                  <UnitTile status={r.status} className={cn(sel && "bg-transparent")} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold text-foreground">
                      <Latin>{r.u.id}</Latin>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      <bdi>{sub}</bdi>
                    </span>
                  </span>
                  <UnitBadge status={r.status} className={cn(sel && "bg-transparent")} />
                </span>
                <span className="text-xs text-foreground tabular-nums">
                  <bdi>{line}</bdi>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </HcCard>
  )
}

/* ------------------------------------------------------------------ waiting */

function WaitingCard({ waiting }: { waiting: Visit[] }) {
  const { t, b, name, age, win } = useHc()
  const open = useHcDialog()
  const units = useUnits()
  const { visits, rows, now } = useUnitRows()
  return (
    <HcCard flow="hc-waiting" title={t("waiting.title")} text={t("waiting.text", { n: waiting.length })}>
      {waiting.length === 0 ? (
        <EmptyState icon="tick-circle" title={t("waiting.none")} description={t("waiting.noneText")} className="py-6" />
      ) : (
        <ul className="flex flex-col rounded-lg border">
          {waiting.map((v) => {
            const s = suggested(suggestFor(v, units, visits, Math.floor(now), (u) => rows.find((r) => r.u.id === u.id)!.pos))
            return (
              <li key={v.id} className="flex items-center gap-3 border-b p-3 last:border-b-0">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">
                    <bdi>{`${name(v)} · ${age(v)}`}</bdi>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    <bdi>{[b(v.service), b(v.area), ltrRun(win(v.window)), ...(s ? [t("waiting.suggested", { unit: ltrRun(s.unitId) })] : [])].join(" · ")}</bdi>
                  </span>
                </div>
                <Button size="sm" onClick={() => open({ kind: "assign", visitId: v.id })}>
                  {t("assign.button")}
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </HcCard>
  )
}

/* ------------------------------------------------------------------ alerts */

function AlertsCard({ alerts, rows }: { alerts: Alert[]; rows: UnitRow[] }) {
  const { t, b, first, time } = useHc()
  return (
    <HcCard flow="hc-alerts" title={t("alerts.title")} text={t("alerts.text")}>
      {alerts.length === 0 ? (
        <EmptyState icon="shield-tick" title={t("alerts.none")} className="py-6" />
      ) : (
        <ul className="flex flex-col gap-4">
          {alerts.map((a) => {
            const r = rows.find((x) => x.u.id === a.unitId)!
            const tone: Tone = a.kind === "delayed" ? "warning" : a.kind === "gpsOff" ? "muted" : "destructive"
            const text =
              a.kind === "delayed"
                ? t("alerts.delayed", {
                    n: a.stopped,
                    near: r.u.stopNear ? b(r.u.stopNear) : "",
                    name: r.cur ? first(r.cur) : "",
                    time: ltrRun(time(a.eta)),
                    sex: r.cur ? patientOf(r.cur.patientId)!.sex : "m",
                  })
                : a.kind === "oxygen"
                  ? t("alerts.oxygen", { n: a.level })
                  : a.kind === "coldBox"
                    ? t("alerts.coldBox", { n: a.temp, box: t(`service.${a.box as "labColdBox" | "vaccineColdBox"}`) })
                    : t("alerts.gpsOff", { time: ltrRun(time(a.backAt)) })
            return (
              <li key={`${a.kind}-${a.unitId}`}>
                <HcNotice tone={tone} icon={a.kind === "delayed" ? "timer-1" : a.kind === "gpsOff" ? "gps" : "danger"} title={<Latin>{a.unitId}</Latin>} className="p-4">
                  <bdi>{text}</bdi>
                </HcNotice>
              </li>
            )
          })}
        </ul>
      )}
    </HcCard>
  )
}
