"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import type { ApiHomecareAlert, ApiHomecareOverviewData, ApiHomecareRequest } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Unavailable } from "@/components/auth/parts"
import { Icon, type IconName } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { HOME_CARE_HREF, ambulanceHref } from "./href"
import { HomeCareLiveFrame } from "./live-frame"
import { minutesSince, useHcLive, windowOf } from "./live-text"
import { HcCard, HcNotice, Kpi, Latin, UnitBadge, UnitTile, ltrRun, type Tone } from "./parts"
import { useOverview } from "./use-overview"
import { useLookups } from "./use-requests"

/* The windows load when they are opened. */
const RequestForm = dynamic(() => import("./dialogs/request-form-live").then((m) => m.RequestFormLive), { ssr: false })
const AssignWindow = dynamic(() => import("./dialogs/assign-live").then((m) => m.AssignLive), { ssr: false })

type Data = ApiHomecareOverviewData
type Unit = Data["units"][number]
const STATUS = { available: "available", on_the_way: "onTheWay", at_patient: "atPatient", delayed: "delayed", maintenance: "maintenance" } as const
const BOX = { lab_cold_box: "labColdBox", vaccine_cold_box: "vaccineColdBox" } as const
const ALERT: Record<ApiHomecareAlert["kind"], [Tone, IconName]> = {
  urgent_waiting: ["destructive", "danger"],
  late: ["warning", "timer-1"],
  oxygen: ["destructive", "danger"],
  cold_box: ["destructive", "danger"],
  over_time: ["warning", "timer-1"],
  no_check: ["warning", "warning-2"],
  maintenance: ["warning", "setting-2"],
}
const tel = (phone: string) => `tel:${phone.replace(/\s/g, "")}`

/**
 * Home care · Live map on the API: the cards, the ambulances, what waits and what needs action in the session branch. No map and no GPS is connected, so
 * the map card says so, the times are planned times, and the alerts come from the steps and checks of the crew.
 */
export function OverviewLive() {
  const { t, tl, name, when } = useHcLive()
  const tc = useTranslations("common.actions")
  const { data, readAt, lost, read, retry, drop } = useOverview()
  const [open, setOpen] = React.useState<"new" | ApiHomecareRequest | null>(null)
  const lookups = useLookups(open === "new")
  const close = (o: boolean) => {
    if (!o) setOpen(null)
  }

  // A visit that became late since the last read pops up once. What was late when the page opened stands in the card.
  const seen = React.useRef<Set<string> | null>(null)
  const pop = React.useEffectEvent((a: Extract<ApiHomecareAlert, { kind: "late" }>) =>
    toast.warning(t("delayed.title", { unit: ltrRun(a.unit.number), n: minutesSince(a.at) }), { description: t("late.notTold", { name: name({ name_en: a.patient_en, name_ar: a.patient_ar }) }) })
  )
  const alerts = data?.alerts
  React.useEffect(() => {
    if (!alerts) return
    const before = seen.current
    for (const a of alerts) if (before && a.kind === "late" && !before.has(a.key)) pop(a)
    seen.current = new Set([...(before ?? []), ...alerts.map((a) => a.key)])
  }, [alerts])

  return (
    <HomeCareLiveFrame
      actions={
        <>
          {holdsPermission("homecare.assign") && (
            <Unavailable reason="thirdParty">
              <Button variant="outline" disabled className="w-full">
                <Icon name="routing-2" size={24} />
                {t("sendLink")}
              </Button>
            </Unavailable>
          )}
          {holdsPermission("homecare.requests.create") && (
            <Button onClick={() => setOpen("new")}>
              <Icon name="add" size={24} />
              {t("newRequest.button")}
            </Button>
          )}
        </>
      }
    >
      {data ? (
        <>
          {lost && (
            <HcNotice tone="warning" title={readAt && t("map.lastRead", { time: when(readAt) })}>
              {tl("loadFailedText")}
            </HcNotice>
          )}
          <Cards data={data} />
          {/* On a phone: what waits, the alerts, the ambulances, and the map last. */}
          <div className="grid grid-cols-1 gap-4 max-md:order-last md:gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <MapCard data={data} />
            <UnitsCard data={data} />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
            <WaitingCard data={data} onAssign={setOpen} />
            <AlertsCard data={data} />
          </div>
        </>
      ) : lost ? (
        <EmptyState
          icon="danger"
          title={tl("loadFailed")}
          description={tl("loadFailedText")}
          className="py-12"
          actions={
            <Button variant="outline" size="sm" onClick={retry}>
              {tc("tryAgain")}
            </Button>
          }
        />
      ) : (
        <div role="status" aria-label={tl("loading")} className="flex flex-col gap-4 md:gap-6">
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonCard key={i} className="min-h-60" />
            ))}
          </div>
        </div>
      )}

      {open === "new" && <RequestForm row={null} lookups={lookups} onOpenChange={close} onStale={read} onSaved={read} />}
      {open !== null && open !== "new" && (
        <AssignWindow
          row={open}
          onOpenChange={close}
          onStale={read}
          onSaved={(row) => {
            drop(row.number)
            read()
          }}
        />
      )}
    </HomeCareLiveFrame>
  )
}

function Cards({ data }: { data: Data }) {
  const { t, when } = useHcLive()
  const { counts: c, next_arrival: next, on_site: site, free, oldest_at: oldest } = data
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <Kpi icon="ambulance" tone="info" label={t("kpi.onTheWay")} value={c.on_the_way} caption={next ? t("kpi.nextArrival", { time: when(next) }) : undefined} />
      <Kpi icon="house" tone="success" label={t("kpi.atPatient")} value={c.at_patient} caption={site ? <bdi>{t("kpi.onSite", { unit: ltrRun(site.unit), n: minutesSince(site.arrived_at) })}</bdi> : undefined} />
      <Kpi icon="tick-circle" tone="success" label={t("kpi.available")} value={c.available} caption={free ? <bdi>{t("kpi.atBase", { unit: ltrRun(free.unit), base: free.base })}</bdi> : undefined} />
      <Kpi icon="timer-1" tone="warning" label={t("kpi.waiting")} value={c.waiting} caption={oldest ? t("kpi.oldest", { n: minutesSince(oldest) }) : t("kpi.noneWaiting")} />
    </div>
  )
}

/* ------------------------------------------------------------------ map */

function MapCard({ data }: { data: Data }) {
  const { t, name } = useHcLive()
  const tc = useTranslations("common.availability")
  return (
    <section aria-labelledby="hc-map" className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card max-md:order-last">
      <header className="flex flex-wrap items-start gap-3 p-4 md:p-5">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="hc-map" className="text-lg font-semibold text-foreground">
            {t("map.title")}
          </h2>
          <p className="text-xs text-muted-foreground">
            <bdi>{t("map.textNoGps", { city: name({ name_en: data.city_en, name_ar: data.city_ar }), n: data.counts.on_duty })}</bdi>
          </p>
        </div>
        <Segmented
          value="all"
          onValueChange={() => undefined}
          aria-label={t("map.filter")}
          className="shrink-0"
          options={[
            { value: "all", label: t("map.all"), disabled: true, title: tc("thirdParty") },
            { value: "onTheWay", label: <span className="whitespace-nowrap">{t("unitStatus.onTheWay")}</span>, disabled: true, title: tc("thirdParty") },
          ]}
        />
      </header>
      <div className="flex min-h-40 flex-1 flex-col items-center justify-center gap-2 border-y bg-muted p-6 text-center text-sm text-muted-foreground md:min-h-72">
        <Icon name="gps" size={24} />
        {tc("thirdParty")}
      </div>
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

/* ------------------------------------------------------------------ ambulances */

function All({ href }: { href: string }) {
  const { t } = useHcLive()
  return (
    <Button variant="outline" size="sm" asChild>
      <Link href={href}>
        {t("map.all")}
        <Icon name="arrow-right-1" size={16} className="rtl:-scale-x-100" />
      </Link>
    </Button>
  )
}

/** The two lines of an ambulance: who and where, then the planned time, the time on site or the count of the day. No distance and no "ETA". */
function useLines() {
  const { t, tl, name, when } = useHcLive()
  return (u: Unit): [string, string] => {
    const v = u.visit
    const m = u.maintenance
    if (m) return [m.reason, m.overdue ? t("ambulances.backOverdue", { time: when(m.expected_back_at) }) : tl("logBack", { time: when(m.expected_back_at) })]
    if (v) {
      const who = name({ name_en: v.patient_en, name_ar: v.patient_ar })
      if (v.status === "at_patient") return [`${who} · ${v.district}`, v.arrived_at ? t("unit.onSite", { n: minutesSince(v.arrived_at), service: name({ name_en: v.service_en, name_ar: v.service_ar }) }) : ""]
      return [t("unit.to", { name: who, area: v.district }), v.planned_at ? t("ambulances.planned", { time: when(v.planned_at) }) : ""]
    }
    const base = u.status === "no_shift" ? u.base : t(u.check ? "unit.baseReady" : "unit.baseNoCheck", { base: u.base })
    return [base, t("unit.doneOf", { done: u.visits_done, total: u.visits_today })]
  }
}

function UnitsCard({ data }: { data: Data }) {
  const { t, tl } = useHcLive()
  const lines = useLines()
  const { units, counts } = data
  return (
    <HcCard title={t("units.title")} text={t("units.textOpen", { n: counts.units })} action={<All href={`${HOME_CARE_HREF}/ambulances`} />}>
      {counts.on_duty === 0 && <EmptyState icon="ambulance" title={t("units.noneOnDuty")} className="py-6" />}
      {units.length > 0 && (
        <ul className="flex flex-col gap-4">
          {units.map((u) => {
            const [sub, line] = lines(u)
            return (
              <li key={u.id}>
                <Link
                  href={ambulanceHref(String(u.id))}
                  title={t("units.open", { unit: u.number })}
                  className="flex w-full flex-col gap-2 rounded-lg border p-3 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span className="flex items-start gap-2">
                    {u.status === "no_shift" ? (
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <Icon name="ambulance" size={16} />
                      </span>
                    ) : (
                      <UnitTile status={STATUS[u.status]} />
                    )}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold text-foreground">
                        <Latin>{u.number}</Latin>
                      </span>
                      <span className="text-xs break-words text-muted-foreground">
                        <bdi>{sub}</bdi>
                      </span>
                    </span>
                    {u.status === "no_shift" ? <StatusBadge tone="neutral">{tl("noShift")}</StatusBadge> : <UnitBadge status={STATUS[u.status]} />}
                  </span>
                  {line && (
                    <span className="text-xs text-foreground tabular-nums">
                      <bdi>{line}</bdi>
                    </span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {counts.units > units.length && <p className="text-center text-xs text-muted-foreground tabular-nums">{tl("showing", { shown: units.length, total: counts.units })}</p>}
    </HcCard>
  )
}

/* ------------------------------------------------------------------ waiting */

function WaitingCard({ data, onAssign }: { data: Data; onAssign: (row: ApiHomecareRequest) => void }) {
  const { t, tl, name, d } = useHcLive()
  const canAssign = holdsPermission("homecare.assign")
  const { waiting, counts } = data
  const more = counts.waiting > waiting.length
  return (
    <HcCard title={t("waiting.title")} text={t("waiting.text", { n: counts.waiting })} action={more && <All href={`${HOME_CARE_HREF}/requests`} />}>
      {counts.waiting === 0 ? (
        <EmptyState icon="tick-circle" title={t("waiting.none")} description={t("waiting.noneText")} className="py-6" />
      ) : (
        <ul className="flex flex-col rounded-lg border">
          {waiting.map((v) => (
            <li key={v.number} className="flex items-center gap-3 border-b p-3 last:border-b-0">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">
                  <bdi>{[name(v.patient), v.patient.age !== null && t("age", { n: v.patient.age })].filter(Boolean).join(" · ")}</bdi>
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi>{[name(v.service), v.district, v.older && d.dayMonth(v.date), ltrRun(windowOf(v)), v.suggested && t("waiting.suggested", { unit: ltrRun(v.suggested) })].filter(Boolean).join(" · ")}</bdi>
                </span>
              </div>
              {v.status === "waiting_order" ? (
                <StatusBadge tone="warning">{t("requests.waitingOrder")}</StatusBadge>
              ) : (
                canAssign && (
                  <Button size="sm" onClick={() => onAssign(v)}>
                    {t("assign.button")}
                  </Button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {more && waiting.length > 0 && <p className="text-center text-xs text-muted-foreground tabular-nums">{tl("showing", { shown: waiting.length, total: counts.waiting })}</p>}
    </HcCard>
  )
}

/* ------------------------------------------------------------------ alerts */

function useAlertText() {
  const { t, name, when } = useHcLive()
  return (a: ApiHomecareAlert): string => {
    switch (a.kind) {
      case "urgent_waiting":
        return t("alerts.urgentWaiting", { n: minutesSince(a.at) })
      case "late":
        return `${t("alerts.late", { unit: ltrRun(a.unit.number), time: when(a.at) })} · ${name({ name_en: a.patient_en, name_ar: a.patient_ar })}`
      case "over_time":
        return t("alerts.overTime", { unit: ltrRun(a.unit.number), n: minutesSince(a.at), of: a.of })
      case "oxygen":
        return t("alerts.oxygen", { n: a.level })
      case "cold_box":
        return t("alerts.coldBox", { n: a.temp, box: t(`service.${BOX[a.box]}`) })
      case "no_check":
        return t("alerts.noCheck", { unit: ltrRun(a.unit.number) })
      default:
        return t("ambulances.backOverdue", { time: when(a.at) })
    }
  }
}

function AlertsCard({ data }: { data: Data }) {
  const { t, tl, name, when } = useHcLive()
  const text = useAlertText()
  const { alerts, counts } = data
  return (
    <HcCard title={t("alerts.title")} text={t("alerts.textNoGps")}>
      {alerts.length === 0 ? (
        <EmptyState icon="shield-tick" title={t("alerts.none")} className="py-6" />
      ) : (
        <ul className="flex flex-col gap-4">
          {alerts.map((a) => {
            const [tone, icon] = ALERT[a.kind]
            const late = a.kind === "late" ? a : null
            return (
              <li key={a.key} className="flex flex-col gap-2">
                <HcNotice tone={tone} icon={icon} title={<Latin>{a.unit ? a.unit.number : a.number}</Latin>} className="p-4">
                  <bdi>{text(a)}</bdi>
                  {"entered_at" in a && <bdi className="block">{t("alerts.enteredAt", { time: when(a.entered_at), name: name({ name_en: a.by_en, name_ar: a.by_ar }) })}</bdi>}
                </HcNotice>
                {late && (late.patient_phone || late.crew_phone) && (
                  <div className="flex flex-wrap gap-2">
                    {late.patient_phone && (
                      <Button variant="outline" size="sm" asChild>
                        <a href={tel(late.patient_phone)}>
                          <Icon name="call" size={16} />
                          {t("status.callPatient")}
                        </a>
                      </Button>
                    )}
                    {late.crew_phone && (
                      <Button variant="outline" size="sm" asChild>
                        <a href={tel(late.crew_phone)}>
                          <Icon name="call" size={16} />
                          {t("callCrew")}
                        </a>
                      </Button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {counts.alerts > alerts.length && <p className="text-center text-xs text-muted-foreground tabular-nums">{tl("showing", { shown: alerts.length, total: counts.alerts })}</p>}
    </HcCard>
  )
}
