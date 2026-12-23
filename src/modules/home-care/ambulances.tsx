"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { ButtonGroup } from "@/components/ds/button-group"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { BASES } from "./data"
import { HomeCareFrame } from "./frame"
import { ambulanceHref } from "./href"
import { Initials, Latin, Line, ServiceChip, UNIT_TONE, UnitBadge, UnitTile, ltrRun } from "./parts"
import { planOf, suggestFor } from "./plan"
import { suggested } from "./rules"
import { useUnitRows, type UnitRow } from "./rows"
import { useSends } from "./store"
import { useHc } from "./text"

type Filter = "all" | "onDuty" | "available" | "maintenance"

/**
 * Home care · Ambulances: All · On duty · Available · Maintenance, the base filter, one card per unit (GPS state and
 * status; Now with progress; crew; Services on board; today's count; View queue · Track, or Service log in maintenance)
 * and "Add an ambulance".
 */
export function HomeCareAmbulances() {
  const { t } = useHc()
  const add = () => toast.info(t("ambulances.addTitle"), { description: t("ambulances.addText") })
  return (
    <HomeCareFrame
      actions={
        <Button onClick={add} data-flow="hc-am-add">
          <Icon name="add" size={24} />
          {t("ambulances.add")}
        </Button>
      }
    >
      <Body onAdd={add} />
    </HomeCareFrame>
  )
}

function Body({ onAdd }: { onAdd: () => void }) {
  const { t, b } = useHc()
  const { rows } = useUnitRows()
  const [filter, setFilter] = React.useState<Filter>("all")
  const [base, setBase] = React.useState("olaya")
  const match = (r: UnitRow, f: Filter) => (f === "all" ? true : f === "maintenance" ? r.status === "maintenance" : f === "available" ? r.status === "available" : r.status !== "maintenance")
  const count = (f: Filter) => rows.filter((r) => match(r, f)).length
  const shown = rows.filter((r) => match(r, filter) && (base === "all" || r.u.base === base)).sort((a, c) => a.u.id.localeCompare(c.u.id))
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" data-flow="hc-am-filter">
          <Segmented
            value={filter}
            onValueChange={setFilter}
            aria-label={t("ambulances.filter")}
            className="w-max"
            options={(["all", "onDuty", "available", "maintenance"] as const).map((f) => ({ value: f, label: <span className="whitespace-nowrap">{`${t(`ambulances.f.${f}`)} · ${count(f)}`}</span> }))}
          />
        </div>
        <Select value={base} onValueChange={setBase}>
          <SelectTrigger aria-label={t("ambulances.base")} data-flow="hc-am-base" className="w-full sm:ms-auto sm:w-48">
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <Icon name="buildings" size={18} className="text-muted-foreground" />
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("ambulances.allBases")}</SelectItem>
            {BASES.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                {b(x.name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
        {shown.map((r) => (
          <UnitCard key={r.u.id} r={r} />
        ))}
        {shown.length === 0 && <EmptyState icon="ambulance" title={t("ambulances.none")} className="md:col-span-2 xl:col-span-3" />}
        <button
          type="button"
          onClick={onAdd}
          className="flex min-h-60 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-primary">
            <Icon name="add" size={20} />
          </span>
          <span className="text-sm font-semibold text-foreground">{t("ambulances.addCard")}</span>
          <span className="text-xs text-muted-foreground">{t("ambulances.addCardText")}</span>
        </button>
      </div>
    </>
  )
}

function UnitCard({ r }: { r: UnitRow }) {
  const { t, b, name, time } = useHc()
  const { rows, visits, now } = useUnitRows()
  const sends = useSends()
  const u = r.u
  const tone = UNIT_TONE[r.status]
  const plan = planOf(u, visits, Math.floor(now), r.pos)
  const nextPlan = r.next ? plan.find((p) => p.id === r.next!.id) : undefined
  const waitingFor = visits.filter((v) => v.status === "waiting" && suggested(suggestFor(v, rows.map((x) => x.u), visits, Math.floor(now), (x) => rows.find((y) => y.u.id === x.id)!.pos))?.unitId === u.id).length
  const told = r.cur && sends.find((s) => s.visitId === r.cur!.id && s.kind === "delay")

  const gpsEnd =
    r.status === "maintenance"
      ? "—"
      : r.status === "atPatient"
        ? t("ambulances.parked")
        : r.status === "available"
          ? t("ambulances.atBase")
          : r.status === "delayed"
            ? t("ambulances.stoppedFor", { n: r.stopped ?? 0 })
            : t("kmh", { n: r.fix?.speed ?? u.speed ?? 0 })

  let nowTitle = ""
  let nowText = ""
  if (r.status === "maintenance") {
    nowTitle = u.maintenance ? b(u.maintenance.what) : ""
    nowText = t("ambulances.backWhere", { time: ltrRun(time(u.maintenance?.backAt)), where: u.maintenance ? b(u.maintenance.where) : "" })
  } else if (r.status === "available") {
    nowTitle = t("unit.baseReady", { base: b(BASES[0].name) })
    nowText = waitingFor ? t("ambulances.suggestedFor", { n: waitingFor }) : t("ambulances.free")
  } else if (r.cur) {
    nowTitle = `${name(r.cur)} · ${b(r.cur.area)}`
    nowText =
      r.status === "atPatient"
        ? t("ambulances.onSiteOf", { service: b(r.cur.service), n: r.onSite ?? 0, of: r.cur.duration })
        : r.status === "delayed"
          ? [t("ambulances.eta", { time: ltrRun(time(r.eta)) }), ...(u.stopReason ? [b(u.stopReason)] : []), ...(told ? [t("ambulances.toldBy", { via: t(`via.${told.channel}`) })] : [])].join(" · ")
          : t("unit.eta", { time: ltrRun(time(r.eta)), n: r.minLeft ?? 0, km: r.kmLeft ?? 0 })
  }

  const today =
    r.status === "maintenance"
      ? t("ambulances.noVisits")
      : [t("ambulances.visits", { n: r.total }), t("ambulances.done", { n: r.done }), ...(r.next && nextPlan ? [t("ambulances.next", { time: ltrRun(time(nextPlan.eta)), area: b(r.next.area) })] : [])].join(" · ")

  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4" data-flow={`hc-unit-${u.id}`}>
      <header className="flex items-start gap-3">
        <UnitTile status={r.status} size={40} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-lg font-semibold text-foreground">
            <Latin>{u.id}</Latin>
          </h2>
          <span className="text-xs text-muted-foreground">
            <bdi>
              {t("ambulances.kind")} · <Latin>{u.plate}</Latin>
            </bdi>
          </span>
        </div>
        <UnitBadge status={r.status} />
      </header>

      <div className="flex items-center gap-2 text-xs">
        <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5", r.fix ? "bg-success-soft text-success-soft-foreground" : "bg-muted text-muted-foreground")}>
          <Icon name="gps" size={14} />
          {r.fix ? t("ambulances.gpsLive", { n: u.gpsAge ?? 10 }) : t("ambulances.gpsOff")}
        </span>
        <span className="ms-auto text-foreground tabular-nums">
          <bdi>{gpsEnd}</bdi>
        </span>
      </div>

      <div className="flex flex-col gap-1.5 rounded-lg bg-muted p-3">
        <span className="text-xs text-muted-foreground">{t("ambulances.now")}</span>
        <span className="text-sm font-semibold text-foreground">
          <bdi>{nowTitle}</bdi>
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          <bdi>{nowText}</bdi>
        </span>
        <span className="pt-1">
          <Line value={r.progress} tone={tone} />
        </span>
      </div>

      <div className="flex flex-col gap-2" data-flow={`hc-unit-crew-${u.id}`}>
        <span className="text-xs text-muted-foreground">{t("ambulances.crew")}</span>
        {u.crew.length ? (
          <span className="flex items-center gap-2">
            <span className="flex shrink-0 gap-1">
              {u.crew.map((c) => (
                <Initials key={c.initials} text={c.initials} />
              ))}
            </span>
            <span className="text-xs text-foreground">{u.crew.map((c) => t(`ambulances.crewLine.${c.role}`, { name: b(c.name).split(" ")[0] })).join(" · ")}</span>
          </span>
        ) : (
          <span className="text-xs text-foreground">{t("ambulances.noCrew")}</span>
        )}
      </div>

      <div className="flex flex-col gap-2" data-flow={`hc-unit-services-${u.id}`}>
        <span className="text-xs text-muted-foreground">{t("ambulances.services")}</span>
        <span className="flex flex-wrap gap-1.5">
          {u.services.map((s) => (
            <ServiceChip key={s.key} s={s} />
          ))}
        </span>
      </div>

      <div className="mt-auto flex items-baseline gap-3 pt-2 text-sm">
        <span className="text-muted-foreground">{t("ambulances.today")}</span>
        <span className="ms-auto text-end text-foreground tabular-nums">
          <bdi>{today}</bdi>
        </span>
      </div>

      <ButtonGroup className="*:flex-1">
        <Button variant="outline" asChild data-flow={`hc-unit-queue-${u.id}`}>
          <Link href={`${ambulanceHref(u.id)}#queue`}>
            <Icon name="clipboard-text" size={20} />
            {t("ambulances.viewQueue")}
          </Link>
        </Button>
        {r.status === "maintenance" ? (
          <Button
            variant="outline"
            data-flow={`hc-unit-log-${u.id}`}
            onClick={() => toast.message(t("ambulances.serviceLog"), { description: <bdi>{`${u.maintenance ? b(u.maintenance.what) : ""} · ${u.maintenance ? b(u.maintenance.where) : ""} · ${t("unit.backAt", { time: ltrRun(time(u.maintenance?.backAt)) })}`}</bdi> })}
          >
            <Icon name="setting-2" size={20} />
            {t("ambulances.serviceLog")}
          </Button>
        ) : (
          <Button asChild data-flow={`hc-unit-track-${u.id}`}>
            <Link href={ambulanceHref(u.id)}>
              <Icon name="gps" size={20} />
              {t("ambulances.track")}
            </Link>
          </Button>
        )}
      </ButtonGroup>
    </article>
  )
}
