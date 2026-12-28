"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { endHomecareMaintenance, type ApiHomecareUnit, type ApiHomecareUnitFilter } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { Unavailable } from "@/components/auth/parts"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { ButtonGroup } from "@/components/ds/button-group"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HomeCareLiveFrame } from "./live-frame"
import { initials, minutesSince, useHcLive } from "./live-text"
import { Initials, Latin, ServiceChip, UnitBadge, UnitTile, ltrRun } from "./parts"
import type { ServiceKey } from "./types"
import { useUnits } from "./use-units"

/* The windows load when they are opened. */
const UnitForm = dynamic(() => import("./dialogs/unit-form-live").then((m) => m.UnitFormLive), { ssr: false })
const CrewWindow = dynamic(() => import("./dialogs/crew-live").then((m) => m.CrewLive), { ssr: false })
const CheckWindow = dynamic(() => import("./dialogs/check-live").then((m) => m.CheckLive), { ssr: false })
const MaintenanceWindow = dynamic(() => import("./dialogs/maintenance-live").then((m) => m.MaintenanceLive), { ssr: false })
const LogWindow = dynamic(() => import("./dialogs/maintenance-live").then((m) => m.ServiceLogLive), { ssr: false })

const FILTERS = [
  ["all", "all"],
  ["on_duty", "onDuty"],
  ["available", "available"],
  ["maintenance", "maintenance"],
] as const satisfies readonly (readonly [ApiHomecareUnitFilter, string])[]
const KEY: Record<ApiHomecareUnit["services"][number], ServiceKey> = { ecg: "ecg", defib: "defib", oxygen: "oxygen", iv_pump: "ivPump", ventilator: "ventilator", nebuliser: "nebuliser", lab_cold_box: "labColdBox", vaccine_cold_box: "vaccineColdBox", wound_kit: "woundKit" }
const STATUS = { available: "available", on_the_way: "onTheWay", at_patient: "atPatient", delayed: "delayed", maintenance: "maintenance" } as const
const ALL = "__all__"

type Open = { kind: "add" } | { kind: "change" | "crew" | "check" | "maintenance" | "log"; unit: ApiHomecareUnit } | null

/**
 * Home care · Ambulances on the API: the ambulances of the session branch, 12 at a time, with the server's counts and today's visits. GPS is not connected and the
 * ambulance page is not built, so both say so and show no figure.
 */
export function AmbulancesLive() {
  const { tl, refusal } = useHcLive()
  const ta = useTranslations("homeCare.ambulances")
  const tc = useTranslations("common.actions")
  const canEdit = holdsPermission("homecare.units.edit")
  const [filter, setFilter] = React.useState<ApiHomecareUnitFilter>("all")
  const [base, setBase] = React.useState<string | null>(null)
  const [open, setOpen] = React.useState<Open>(null)
  const { rows, meta, phase, more, showMore, saved, reload } = useUnits(filter, base)
  const close = (o: boolean) => {
    if (!o) setOpen(null)
  }
  const add = () => setOpen({ kind: "add" })

  const end = async (unit: ApiHomecareUnit) => {
    try {
      saved((await endHomecareMaintenance(unit.id)).data)
      toast.success(tl("backDone", { unit: ltrRun(unit.number) }))
    } catch (e) {
      const why = refusal(e)
      if (why) {
        toast.warning(why)
        reload()
      } else toast.error(tl("saveFailed"), { description: tl("saveFailedText"), retry: () => void end(unit) })
    }
  }

  return (
    <HomeCareLiveFrame
      actions={
        canEdit && (
          <Button onClick={add}>
            <Icon name="add" size={24} />
            {ta("add")}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <Segmented
            value={filter}
            onValueChange={setFilter}
            aria-label={ta("filter")}
            className="w-max"
            options={FILTERS.map(([value, key]) => ({ value, label: <span className="whitespace-nowrap">{meta ? `${ta(`f.${key}`)} · ${meta.counts[value]}` : ta(`f.${key}`)}</span> }))}
          />
        </div>
        <Select value={base ?? ALL} onValueChange={(v) => setBase(v === ALL ? null : v)}>
          <SelectTrigger aria-label={ta("base")} className="w-full sm:ms-auto sm:w-48">
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <Icon name="buildings" size={18} className="text-muted-foreground" />
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{ta("allBases")}</SelectItem>
            {(meta?.bases ?? []).map((x) => (
              <SelectItem key={x} value={x}>
                {x}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {phase === "error" ? (
        <EmptyState
          icon="danger"
          title={tl("loadFailed")}
          description={tl("loadFailedText")}
          className="py-12"
          actions={
            <Button variant="outline" size="sm" onClick={reload}>
              {tc("tryAgain")}
            </Button>
          }
        />
      ) : phase === "loading" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3" role="status" aria-label={tl("loading")}>
          {Array.from({ length: 6 }, (_, i) => (
            <SkeletonCard key={i} className="min-h-80" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
          {rows.map((u) => (
            <UnitCard key={u.id} u={u} minOxygen={meta?.min_oxygen ?? 40} canEdit={canEdit} onOpen={setOpen} onEnd={() => void end(u)} />
          ))}
          {rows.length === 0 && <EmptyState icon="ambulance" title={ta(meta?.counts.all === 0 ? "emptyAll" : "none")} className="md:col-span-2 xl:col-span-3" />}
          {canEdit && (
            <button
              type="button"
              onClick={add}
              className="flex min-h-60 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-primary">
                <Icon name="add" size={20} />
              </span>
              <span className="text-sm font-semibold text-foreground">{ta("addCard")}</span>
              <span className="text-xs text-muted-foreground">{ta("addCardText")}</span>
            </button>
          )}
        </div>
      )}
      {phase === "ready" && meta && meta.page < meta.last_page && (
        <div className="flex flex-col items-center gap-2">
          <p className="text-xs text-muted-foreground tabular-nums">{tl("showing", { shown: rows.length, total: meta.total })}</p>
          {more === "failed" && <p className="text-xs text-destructive">{tl("loadFailed")}</p>}
          <Button variant="outline" size="sm" onClick={showMore} loading={more === "loading"}>
            {tl("showMore")}
          </Button>
        </div>
      )}

      {(open?.kind === "add" || open?.kind === "change") && <UnitForm unit={open.kind === "change" ? open.unit : null} bases={meta?.bases ?? []} onOpenChange={close} onSaved={(u) => (open.kind === "add" ? reload() : saved(u))} onStale={reload} />}
      {open?.kind === "crew" && <CrewWindow unit={open.unit} onOpenChange={close} onSaved={saved} />}
      {open?.kind === "check" && <CheckWindow unit={open.unit} minOxygen={meta?.min_oxygen ?? 40} canRelease={canEdit} onOpenChange={close} onSaved={saved} />}
      {open?.kind === "maintenance" && <MaintenanceWindow unit={open.unit} onOpenChange={close} onSaved={saved} />}
      {open?.kind === "log" && <LogWindow unit={open.unit} onOpenChange={close} />}
    </HomeCareLiveFrame>
  )
}

function UnitCard({ u, minOxygen, canEdit, onOpen, onEnd }: { u: ApiHomecareUnit; minOxygen: number; canEdit: boolean; onOpen: (o: Open) => void; onEnd: () => void }) {
  const { t, tl, name, when } = useHcLive()
  const ta = useTranslations("homeCare.ambulances")
  const tc = useTranslations("common.availability")
  const canCheck = canEdit || holdsPermission("homecare.units.check.own")
  const canLog = holdsPermission("homecare.view")
  const repair = u.maintenance
  const check = u.check
  const hours = u.shift ? `${ltrRun(`${when(u.shift.starts_at)} – ${when(u.shift.ends_at)}`)}` : null

  const visit = u.visit
  const patient = visit && name({ name_en: visit.patient_en, name_ar: visit.patient_ar })
  // An ambulance on a visit names it; a free one says what waits for it, or who checked it.
  const visitText = visit
    ? u.status === "at_patient" && visit.arrived_at
      ? ta("onSiteOf", { service: name({ name_en: visit.service_en, name_ar: visit.service_ar }), n: minutesSince(visit.arrived_at), of: visit.minutes })
      : [!!visit.planned_at && ta("planned", { time: when(visit.planned_at) }), !!visit.told_at && t("assign.toldByPhone", { time: when(visit.told_at) })].filter(Boolean).join(" · ")
    : null
  const nowTitle = repair ? repair.reason : visit ? `${patient} · ${visit.district}` : u.status === "available" ? t("unit.baseReady", { base: u.base }) : tl("noShift")
  const checked = check ? t("crew.checked", { time: when(check.at), name: name({ name_en: check.by_en, name_ar: check.by_ar }) }) : ta("noCheck")
  const nowText = repair
    ? ta(repair.overdue ? "backOverdue" : "backWhere", { time: when(repair.expected_back_at), where: u.base })
    : (visitText ?? (u.status === "available" ? [u.waiting > 0 ? ta("suggestedFor", { n: u.waiting }) : ta("free"), checked].join(" · ") : check ? checked : (hours ?? u.base)))
  const cold = [check?.lab_out ? check.lab_temp : null, check?.vaccine_out ? check.vaccine_temp : null].filter((x): x is number => x !== null)
  const warnings = repair ? [] : [check?.oxygen_low && ta("oxygenLow", { n: minOxygen }), ...cold.map((n) => ta("coldOut", { n: ltrRun(String(n)) })), u.vaccines_aside && tl("aside")].filter((x): x is string => !!x)

  const todayText = [ta("visits", { n: u.visits_today }), ta("done", { n: u.visits_done }), u.next && ta("next", { time: u.next.planned_at ? when(u.next.planned_at) : "", area: u.next.district })].filter(Boolean).join(" · ")

  const items: (ActionItem | false)[][] = [
    [
      canCheck && u.status !== "maintenance" && u.status !== "no_shift" && { key: "check", icon: "clipboard-tick", label: ta("checkTitle"), onSelect: () => onOpen({ kind: "check", unit: u }) },
      canEdit && { key: "crew", icon: "people", label: tl("crewTitle"), onSelect: () => onOpen({ kind: "crew", unit: u }) },
      canEdit && { key: "change", icon: "edit-2", label: tl("change"), onSelect: () => onOpen({ kind: "change", unit: u }) },
    ],
    [
      canEdit && !repair && { key: "maintenance", icon: "setting-2", label: ta("maintenanceTitle"), onSelect: () => onOpen({ kind: "maintenance", unit: u }) },
      canEdit && !!repair && { key: "back", icon: "tick-circle", label: tl("back"), onSelect: onEnd },
      canLog && !repair && { key: "log", icon: "document-text", label: ta("logTitle"), onSelect: () => onOpen({ kind: "log", unit: u }) },
    ],
  ]

  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4">
      <header className="flex items-start gap-3">
        {u.status === "no_shift" ? (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Icon name="ambulance" size={20} />
          </span>
        ) : (
          <UnitTile status={STATUS[u.status]} size={40} />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-lg font-semibold text-foreground">
            <Latin>{u.number}</Latin>
          </h2>
          <span className="text-xs text-muted-foreground">
            <bdi>
              {ta("kind")} · <Latin>{u.plate}</Latin>
            </bdi>
          </span>
        </div>
        {u.status === "no_shift" ? <StatusBadge tone="neutral">{tl("noShift")}</StatusBadge> : <UnitBadge status={STATUS[u.status]} />}
        {items.some((g) => g.some(Boolean)) && (
          <ActionMenu
            title={<Latin>{u.number}</Latin>}
            groups={items}
            trigger={
              <Button variant="ghost" size="icon-sm" className="-me-1.5 -mt-1" aria-label={tl("actionsFor", { unit: u.number })}>
                <Icon name="more" size={16} />
              </Button>
            }
          />
        )}
      </header>

      <div className="flex items-center gap-2 text-xs">
        <span className="inline-flex min-h-6 items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
          <Icon name="gps" size={14} className="shrink-0" />
          {tc("thirdParty")}
        </span>
        <span className="ms-auto text-foreground">—</span>
      </div>

      <div className="flex flex-col gap-1.5 rounded-lg bg-muted p-3">
        <span className="text-xs text-muted-foreground">{ta("now")}</span>
        <span className="text-sm font-semibold break-words text-foreground">
          <bdi>{nowTitle}</bdi>
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          <bdi>{nowText}</bdi>
        </span>
        {warnings.map((w) => (
          <span key={w} className="flex items-start gap-1.5 text-xs text-destructive tabular-nums">
            <Icon name="warning-2" size={14} className="mt-px shrink-0" />
            <span>{w}</span>
          </span>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">{ta("crew")}</span>
        {u.shift?.crew.length && !repair ? (
          <span className="flex items-center gap-2">
            <span className="flex shrink-0 gap-1">
              {u.shift.crew.map((c) => (
                <Initials key={c.doctor_id} text={initials(name(c))} />
              ))}
            </span>
            <span className="text-xs text-foreground">{u.shift.crew.map((c) => ta(`crewLine.${c.role}`, { name: name(c).split(" ")[0] })).join(" · ")}</span>
          </span>
        ) : (
          <span className="text-xs text-foreground">{repair ? ta("noCrew") : tl("noCrewSet")}</span>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">{ta("services")}</span>
        <span className="flex flex-wrap gap-1.5">
          {u.services.length === 0 && <span className="text-xs text-foreground">—</span>}
          {u.services.map((s) =>
            s === "oxygen" && check?.oxygen == null && check?.items.oxygen !== "in_service" ? (
              <span key={s} className="inline-flex h-6 items-center rounded-md bg-secondary px-2 text-xs text-muted-foreground">
                {tl("oxygen")}
              </span>
            ) : (
              <ServiceChip key={s} s={{ key: KEY[s], state: check?.items[s] === "in_service" ? "inService" : check?.items[s] === "restocked" ? "restocked" : "ready", level: s === "oxygen" ? (check?.oxygen ?? undefined) : undefined }} />
            )
          )}
        </span>
      </div>

      <div className="mt-auto flex items-baseline gap-3 pt-2 text-sm">
        <span className="text-muted-foreground">{ta("today")}</span>
        <span className="ms-auto text-end text-foreground">{repair ? ta("noVisits") : todayText}</span>
      </div>

      {repair && canLog ? (
        <ButtonGroup className="items-start *:flex-1">
          <Unavailable reason="notAvailable">
            <Button variant="outline" disabled className="w-full">
              <Icon name="clipboard-text" size={20} />
              {ta("viewQueue")}
            </Button>
          </Unavailable>
          <Button variant="outline" onClick={() => onOpen({ kind: "log", unit: u })}>
            <Icon name="setting-2" size={20} />
            {ta("serviceLog")}
          </Button>
        </ButtonGroup>
      ) : (
        <Unavailable reason="notAvailable">
          <ButtonGroup className="*:flex-1">
            <Button variant="outline" disabled>
              <Icon name="clipboard-text" size={20} />
              {ta("viewQueue")}
            </Button>
            <Button disabled>
              <Icon name="gps" size={20} />
              {ta("track")}
            </Button>
          </ButtonGroup>
        </Unavailable>
      )}
    </article>
  )
}
