"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { tellHomecareRequest, type ApiHomecareCancelReason, type ApiHomecareRequest, type ApiHomecareRequestFilter, type ApiHomecareRequestList, type ApiHomecareRequestSource, type ApiHomecareRequestStatus } from "@/lib/api"
import { isModuleEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonCard, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { HomeCareLiveFrame } from "./live-frame"
import { HomeOverdue } from "./home-overdue"
import { useHcLive, windowOf } from "./live-text"
import { HcCard, HcNotice, Kpi, Latin, PriorityChip, SOURCE_ICON, VisitBadge, ltrRun } from "./parts"
import type { Source, VisitStatus } from "./types"
import { useLater, useLookups, useRequests } from "./use-requests"

/* The windows load when they are opened. */
const RequestForm = dynamic(() => import("./dialogs/request-form-live").then((m) => m.RequestFormLive), { ssr: false })
const AssignWindow = dynamic(() => import("./dialogs/assign-live").then((m) => m.AssignLive), { ssr: false })
const CancelWindow = dynamic(() => import("./dialogs/cancel-live").then((m) => m.CancelLive), { ssr: false })
const OrderWindow = dynamic(() => import("./dialogs/order-live").then((m) => m.OrderLive), { ssr: false })

const FILTERS = ["all", "waiting", "assigned", "done"] as const satisfies readonly ApiHomecareRequestFilter[]
const SOURCE = { call: "callCentre", appointments: "appointments", nabdi_app: "nabdiApp" } as const satisfies Record<ApiHomecareRequestSource, Source>
const BADGE = { waiting: "waiting", assigned: "assigned", on_the_way: "onTheWay", at_patient: "atPatient", done: "done", cancelled: "cancelled" } as const satisfies Record<Exclude<ApiHomecareRequestStatus, "waiting_order" | "not_home">, VisitStatus>
const REASON = { patient: "patient", not_home: "notHome", hospital: "hospital", no_unit: "noUnit", mistake: "mistake", other: "other" } as const satisfies Record<ApiHomecareCancelReason, string>

type Open = { kind: "new" } | { kind: "change" | "assign" | "cancel" | "order"; row: ApiHomecareRequest } | null
type Meta = ApiHomecareRequestList["meta"]

/**
 * Home care · Requests on the API: today's requests of the session branch and the older ones that still wait, 25 at a time, with the server's
 * counts and cards; then "Booked for later". Planned times only: no GPS and no message service is connected.
 */
export function RequestsLive() {
  const { t, tl, refusal } = useHcLive()
  const tc = useTranslations("common.actions")
  const canCreate = holdsPermission("homecare.requests.create")
  const [filter, setFilter] = React.useState<ApiHomecareRequestFilter>("all")
  const [open, setOpen] = React.useState<Open>(null)
  const [fresh, setFresh] = React.useState<string | null>(null)
  const list = useRequests(filter)
  const later = useLater()
  const lookups = useLookups(open?.kind === "new" || open?.kind === "change")
  const { meta } = list

  const close = (o: boolean) => {
    if (!o) setOpen(null)
  }
  const reload = () => {
    list.reload()
    later.reload()
  }
  const saved = (row: ApiHomecareRequest) => {
    list.put(row)
    later.put(row)
    reload()
  }
  const told = async (row: ApiHomecareRequest) => {
    try {
      saved((await tellHomecareRequest(row.number)).data)
      toast.success(tl("req.tellDone", { no: ltrRun(row.number) }))
    } catch (e) {
      const why = refusal(e)
      if (why) {
        toast.warning(why)
        reload()
      } else toast.error(tl("saveFailed"), { description: tl("saveFailedText"), retry: () => void told(row) })
    }
  }
  const act = { open: (o: Open) => setOpen(o), told: (row: ApiHomecareRequest) => void told(row) }

  return (
    <HomeCareLiveFrame
      actions={
        canCreate && (
          <Button onClick={() => setOpen({ kind: "new" })}>
            <Icon name="add" size={24} />
            {t("newRequest.button")}
          </Button>
        )
      }
    >
      {list.phase === "error" ? (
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
      ) : (
        <>
          {meta && <HomeOverdue list={meta.home_overdue} />}
          <Cards meta={meta} />
          <HcCard
            title={t("requests.title")}
            text={t("requests.text")}
            className="@container/rq"
            action={
              <div className="hidden md:block">
                <FilterSeg filter={filter} setFilter={setFilter} meta={meta} />
              </div>
            }
          >
            <div className="-mx-4 overflow-x-auto px-4 md:hidden">
              <FilterSeg filter={filter} setFilter={setFilter} meta={meta} />
            </div>
            {list.phase === "loading" ? (
              <div role="status" aria-label={tl("loading")}>
                {Array.from({ length: 6 }, (_, i) => (
                  <SkeletonRow key={i} />
                ))}
              </div>
            ) : list.rows.length === 0 ? (
              <EmptyState icon="clipboard-text" title={t("requests.none")} className="py-8" />
            ) : (
              <Rows rows={list.rows} fresh={fresh} act={act} />
            )}
            <More list={list} />
          </HcCard>
        </>
      )}
      <LaterCard list={later} act={act} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        <SourcesCard meta={meta} />
        <HowCard />
      </div>

      {(open?.kind === "new" || open?.kind === "change") && (
        <RequestForm
          row={open.kind === "change" ? open.row : null}
          lookups={lookups}
          onOpenChange={close}
          onStale={reload}
          onSaved={(row) => {
            if (open.kind === "new") setFresh(row.number)
            saved(row)
          }}
        />
      )}
      {open?.kind === "assign" && <AssignWindow row={open.row} onOpenChange={close} onSaved={saved} onStale={reload} />}
      {open?.kind === "cancel" && <CancelWindow row={open.row} onOpenChange={close} onSaved={saved} onStale={reload} />}
      {open?.kind === "order" && <OrderWindow row={open.row} onOpenChange={close} onSaved={saved} onStale={reload} />}
    </HomeCareLiveFrame>
  )
}

function Cards({ meta }: { meta: Meta | null }) {
  const { t, tl } = useHcLive()
  if (!meta)
    return (
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4" role="status" aria-label={tl("loading")}>
        {Array.from({ length: 4 }, (_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    )
  const c = meta.cards
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <Kpi icon="clipboard-text" tone="info" label={t("requests.kpi.today")} value={c.today} caption={tl("req.todayText", { appt: c.sources.appointments, calls: c.sources.call })} />
      <Kpi icon="timer-1" tone="warning" label={t("kpi.waiting")} value={c.waiting} caption={c.oldest_minutes === null ? t("kpi.noneWaiting") : t("kpi.oldest", { n: c.oldest_minutes })} />
      <Kpi icon="ambulance" tone="success" label={t("requests.kpi.progress")} value={c.on_the_way + c.at_patient} caption={t("requests.kpi.progressText", { way: c.on_the_way, at: c.at_patient })} />
      <Kpi icon="tick-circle" tone={c.assign_minutes !== null && c.assign_minutes > c.assign_target ? "warning" : "success"} label={t("requests.kpi.avg")} value={c.assign_minutes === null ? "—" : t("min", { n: c.assign_minutes })} caption={t("requests.kpi.target", { n: c.assign_target })} />
    </div>
  )
}

function FilterSeg({ filter, setFilter, meta }: { filter: ApiHomecareRequestFilter; setFilter: (f: ApiHomecareRequestFilter) => void; meta: Meta | null }) {
  const { t } = useHcLive()
  return (
    <Segmented
      value={filter}
      onValueChange={setFilter}
      aria-label={t("requests.filter")}
      className="w-max"
      options={FILTERS.map((f) => ({ value: f, label: <span className="whitespace-nowrap">{meta ? `${t(`requests.f.${f}`)} · ${meta.counts[f]}` : t(`requests.f.${f}`)}</span> }))}
    />
  )
}

function More({ list }: { list: { rows: unknown[]; phase: string; more: string; meta: { page: number; last_page: number; total: number } | null; showMore: () => void } }) {
  const { tl } = useHcLive()
  if (list.phase !== "ready" || !list.meta || list.meta.page >= list.meta.last_page) return null
  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-xs text-muted-foreground tabular-nums">{tl("showing", { shown: list.rows.length, total: list.meta.total })}</p>
      {list.more === "failed" && <p className="text-xs text-destructive">{tl("loadFailed")}</p>}
      <Button variant="outline" size="sm" onClick={list.showMore} loading={list.more === "loading"}>
        {tl("showMore")}
      </Button>
    </div>
  )
}

type Act = { open: (o: Open) => void; told: (row: ApiHomecareRequest) => void }

/** What a user may still do with a request, as the server sees its status. */
function RowMenu({ v, act }: { v: ApiHomecareRequest; act: Act }) {
  const { t, tl } = useHcLive()
  const canEdit = holdsPermission("homecare.requests.edit")
  const canAssign = holdsPermission("homecare.assign")
  const waits = v.status === "waiting" || v.status === "waiting_order"
  const before = waits || v.status === "assigned"
  const groups: (ActionItem | false)[][] = [
    [
      canEdit && v.status === "waiting_order" && { key: "order", icon: "document-text", label: tl("req.orderAdd"), onSelect: () => act.open({ kind: "order", row: v }) },
      canEdit && before && { key: "change", icon: "edit-2", label: t("requests.change"), onSelect: () => act.open({ kind: "change", row: v }) },
      canAssign && v.status === "assigned" && { key: "move", icon: "ambulance", label: t("requests.move"), onSelect: () => act.open({ kind: "assign", row: v }) },
      canAssign && v.told_at === null && (v.status === "assigned" || v.status === "on_the_way") && { key: "told", icon: "call", label: tl("req.tell"), onSelect: () => act.told(v) },
    ],
    [canEdit && (before || v.status === "on_the_way") && { key: "cancel", icon: "close-circle", label: t("requests.cancel"), destructive: true, onSelect: () => act.open({ kind: "cancel", row: v }) }],
  ]
  if (!groups.some((g) => g.some(Boolean))) return null
  return (
    <ActionMenu
      title={<Latin>{v.number}</Latin>}
      groups={groups}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={tl("req.rowActions", { no: v.number })}>
          <Icon name="more" size={16} />
        </Button>
      }
    />
  )
}

function UnitCell({ v, act }: { v: ApiHomecareRequest; act: Act }) {
  const { t, when } = useHcLive()
  const canAssign = holdsPermission("homecare.assign")
  if (v.status === "waiting")
    return (
      <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        {v.suggested && (
          <span className="text-xs whitespace-nowrap text-muted-foreground">
            <bdi>{t("requests.suggested", { unit: ltrRun(v.suggested) })}</bdi>
          </span>
        )}
        {canAssign ? (
          <Button size="sm" onClick={() => act.open({ kind: "assign", row: v })}>
            {t("assign.button")}
          </Button>
        ) : (
          <VisitBadge status="waiting" />
        )}
      </span>
    )
  if (v.status === "waiting_order") return <StatusBadge tone="warning">{t("requests.waitingOrder")}</StatusBadge>
  const note = v.status === "cancelled" ? v.cancel_reason && t(`requests.reasons.${REASON[v.cancel_reason]}`) : v.told_at && (v.status === "assigned" || v.status === "on_the_way") ? t("assign.toldByPhone", { time: when(v.told_at) }) : null
  return (
    <span className="flex min-w-0 flex-col items-end gap-0.5">
      <span className="flex items-center justify-end gap-3">
        {v.unit && (
          <span className="text-sm font-medium">
            <Latin>{v.unit.number}</Latin>
          </span>
        )}
        {v.status === "not_home" ? <StatusBadge tone="neutral">{t("requests.reasons.notHome")}</StatusBadge> : <VisitBadge status={BADGE[v.status]} />}
      </span>
      {note && (
        <span className="text-end text-xs text-muted-foreground tabular-nums">
          <bdi>{note}</bdi>
        </span>
      )}
    </span>
  )
}

/** The guardian of a child, or nothing: no clinical word about the patient. */
function useLine() {
  const { t, d } = useHcLive()
  const who = (v: ApiHomecareRequest) => [v.patient.age !== null && t("age", { n: v.patient.age }), v.patient.guardian && t("requests.guardian", { name: v.patient.guardian })].filter(Boolean).join(" · ")
  /** An older request that still waits says its day. */
  const window = (v: ApiHomecareRequest) => (v.older ? `${d.dayMonth(v.date)} · ${ltrRun(windowOf(v))}` : ltrRun(windowOf(v)))
  return { who, window }
}

function Rows({ rows, fresh, act }: { rows: ApiHomecareRequest[]; fresh: string | null; act: Act }) {
  const { t, name, need, when } = useHcLive()
  const line = useLine()
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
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
            {rows.map((v) => (
              <tr key={v.number} className={cn("border-t", v.number === fresh && "bg-accent/50")}>
                <td className={td}>
                  <span className="flex flex-col">
                    <bdi className="tabular-nums">{when(v.requested_at)}</bdi>
                    <span className="text-xs text-muted-foreground">{t(`source.${SOURCE[v.source]}`)}</span>
                  </span>
                </td>
                <td className={td}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{name(v.patient)}</span>
                    <span className="truncate text-xs text-muted-foreground">{line.who(v)}</span>
                  </span>
                </td>
                <td className={td}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{name(v.service)}</span>
                    <span className="truncate text-xs text-muted-foreground">{v.needs.map((n) => need(n)).join(" · ")}</span>
                  </span>
                </td>
                <td className={td}>
                  <span className="flex flex-col">
                    <span className="truncate">{v.district}</span>
                    <bdi className="text-xs text-muted-foreground tabular-nums">{line.window(v)}</bdi>
                  </span>
                </td>
                <td className={td}>
                  <PriorityChip priority={v.priority} />
                </td>
                <td className={td}>
                  <span className="flex items-center justify-end gap-1">
                    <UnitCell v={v} act={act} />
                    <RowMenu v={v} act={act} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col rounded-lg border @3xl/rq:hidden">
        {rows.map((v) => (
          <li key={v.number} className={cn("flex flex-col gap-2 border-b p-3 last:border-b-0", v.number === fresh && "bg-accent/50")}>
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium">
                  <bdi>{[name(v.patient), line.who(v)].filter(Boolean).join(" · ")}</bdi>
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi>{[name(v.service), v.district, line.window(v)].join(" · ")}</bdi>
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi>{`${when(v.requested_at)} · ${t(`source.${SOURCE[v.source]}`)}`}</bdi>
                </span>
              </div>
              <PriorityChip priority={v.priority} />
            </div>
            <div className="flex items-center justify-end gap-1">
              <UnitCell v={v} act={act} />
              <RowMenu v={v} act={act} />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Requests booked for a later day: not in today's queue or counts; each joins the requests on its own day. */
function LaterCard({ list, act }: { list: ReturnType<typeof useLater>; act: Act }) {
  const { t, tl, d, name } = useHcLive()
  const tc = useTranslations("common.actions")
  if (list.phase === "loading" || (list.phase === "ready" && list.rows.length === 0)) return null
  return (
    <HcCard title={t("requests.later.title")} text={t("requests.later.text")}>
      {list.phase === "error" ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">{tl("loadFailed")}</p>
          <Button variant="outline" size="sm" onClick={list.reload}>
            {tc("tryAgain")}
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-lg border">
          {list.rows.map((v) => (
            <li key={v.number} className="flex items-center gap-3 border-b p-3 last:border-b-0">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{name(v.patient)}</span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{[name(v.service), v.district, v.status === "waiting_order" && t("requests.waitingOrder")].filter(Boolean).join(" · ")}</bdi>
                </span>
              </div>
              <span className="inline-flex h-5 items-center rounded-sm bg-secondary px-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                <bdi>{`${d.dayMonth(v.date)} · ${ltrRun(windowOf(v))}`}</bdi>
              </span>
              <RowMenu v={v} act={act} />
            </li>
          ))}
        </ul>
      )}
      <More list={list} />
    </HcCard>
  )
}

function SourcesCard({ meta }: { meta: Meta | null }) {
  const { t } = useHcLive()
  const ta = useTranslations("common.availability")
  const apptsOn = isModuleEnabled("appointments")
  const count = { nabdiApp: null, appointments: meta?.cards.sources.appointments ?? null, callCentre: meta?.cards.sources.call ?? null }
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
              <span className="text-xs text-muted-foreground">{s === "nabdiApp" ? ta("thirdParty") : s === "appointments" && !apptsOn ? t("sources.off") : t(`sources.${s}Text`)}</span>
            </div>
            <span className="text-sm font-semibold tabular-nums">{count[s]}</span>
          </li>
        ))}
      </ul>
      <HcNotice tone="info">{t("sources.notice")}</HcNotice>
    </HcCard>
  )
}

/** Steps 2 and 3 without GPS: planned times and the same district (D418, D429). */
function HowCard() {
  const { t } = useHcLive()
  const steps = [
    [t("how.s1"), t("how.s1Text")],
    [t("how.s2"), t("how.s2TextNoGps")],
    [t("how.s3NoGps"), t("how.s3Text")],
  ]
  return (
    <HcCard title={t("how.title")} text={t("how.text")} className="h-full">
      <ol className="flex flex-col rounded-lg border">
        {steps.map(([title, text]) => (
          <li key={title} className="flex flex-col gap-0.5 border-b p-3 last:border-b-0">
            <span className="text-sm font-medium text-foreground">{title}</span>
            <span className="text-xs text-muted-foreground">{text}</span>
          </li>
        ))}
      </ol>
    </HcCard>
  )
}
