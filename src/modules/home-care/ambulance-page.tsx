"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { ButtonGroup } from "@/components/ds/button-group"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { AMB02_ROUTE, BASES, MAP, patientOf, toPx } from "./data"
import { HomeCareDialogs, useHcDialog } from "./frame"
import { HOME_CARE_HREF } from "./href"
import { useLive } from "./live"
import { LiveMap, streetPath, type MapPath, type Pin } from "./map"
import { useNotify, useVia } from "./notify"
import { HcCard, HcNotice, Initials, Latin, UnitBadge, ltrRun } from "./parts"
import { queueOf, stopOf } from "./plan"
import { OXYGEN_MIN, driveMin, isCurrent, isOpen, moveItem, reorderEtas, schedule } from "./rules"
import { useUnitRows, type UnitRow } from "./rows"
import { arriveAt, finishVisit, leaveFor, reorderQueue, useSends, type SendLog } from "./store"
import { useHc } from "./text"
import type { Clock, Visit } from "./types"

/**
 * Home care · Ambulance (`?id=AMB-02`): Today's route (live position, done / current / next stops), Live status (next
 * stop, ETA, speed, GPS, shift) with "Is the patient following live?", Patients in order (drag or Alt+↑/↓ to reorder →
 * ETAs recomputed → only the waiting patients whose time changed are told), and Crew & equipment.
 */
export function AmbulancePage() {
  const id = useSearchParams().get("id") ?? "AMB-02"
  return (
    <HomeCareDialogs>
      <Page id={id} />
    </HomeCareDialogs>
  )
}

function Page({ id }: { id: string }) {
  const { t } = useHc()
  const { rows } = useUnitRows()
  const open = useHcDialog()
  const r = rows.find((x) => x.u.id === id)
  if (!r)
    return (
      <PageContainer>
        <PageTitle title={id} crumbs={[{ label: t("title"), href: HOME_CARE_HREF }]} back={`${HOME_CARE_HREF}/ambulances`} />
        <EmptyState icon="ambulance" title={t("ambulance.notFound")} description={t("ambulance.notFoundText", { id })} />
      </PageContainer>
    )
  const lead = r.u.crew.find((c) => c.lead) ?? r.u.crew[0]
  const sendable = r.cur?.status === "onTheWay" ? r.cur : r.next
  return (
    <PageContainer>
      <PageTitle
        title={`${r.u.id} · ${r.u.plate}`}
        crumbs={[
          { label: t("title"), href: HOME_CARE_HREF },
          { label: t("tabs.ambulances"), href: `${HOME_CARE_HREF}/ambulances` },
        ]}
        back={`${HOME_CARE_HREF}/ambulances`}
        mobileTitle
      />
      <PageHeader
        actions={
          <>
            {lead ? (
              <Button variant="outline" asChild>
                <a href={`tel:${lead.phone.replace(/\s/g, "")}`} data-flow="hc-call-crew">
                  <Icon name="call" size={24} />
                  {t("callCrew")}
                </a>
              </Button>
            ) : (
              // No crew on board (maintenance): a real disabled button, not a link that still dials.
              <Button variant="outline" disabled>
                <Icon name="call" size={24} />
                {t("callCrew")}
              </Button>
            )}
            <Button onClick={() => sendable && open({ kind: "send", visitId: sendable.id })} disabled={!sendable} data-flow="hc-send-link">
              <Icon name="routing-2" size={24} />
              {t("sendLink")}
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <RouteCard r={r} />
        <StatusCard r={r} />
      </div>
      <div className="grid grid-cols-1 gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <QueueCard r={r} />
        <CrewCard r={r} />
      </div>
    </PageContainer>
  )
}

/* ------------------------------------------------------------------ route */

function RouteCard({ r }: { r: UnitRow }) {
  const { t, b, p, time, first } = useHc()
  const { visits, now } = useUnitRows()
  const q = queueOf(r.u, visits)
  const plan = schedule(q.map(stopOf), { now: Math.floor(now), pos: r.pos, shiftEnd: r.u.shift.to })
  const etaOf = (v: Visit) => (v.status === "done" ? v.doneAt : isCurrent(v) ? (r.eta ?? v.etaAt) : plan.find((x) => x.id === v.id)?.eta)
  const pins: Pin[] = q.map((v, i) => ({
    id: v.id,
    at: p(v).loc,
    kind: "home",
    tone: v.status === "done" ? "success" : isCurrent(v) ? "info" : "muted",
    strong: isCurrent(v),
    label: <bdi>{`${i + 1} · ${first(v)} · ${v.status === "done" ? t("route.done") : time(etaOf(v))}`}</bdi>,
  }))
  if (r.fix) pins.push({ id: r.u.id, at: r.pos, kind: "unit", tone: r.status === "delayed" ? "warning" : r.status === "atPatient" ? "success" : "info", label: <Latin>{r.u.id}</Latin> })
  const paths: MapPath[] = []
  const open = q.filter(isOpen)
  if (r.cur?.status === "onTheWay") {
    // AMB-02's drawn route (Figma) is for its trip to Sara; any other trip follows the streets from where it is.
    const i = r.u.id === "AMB-02" && r.cur.id === "v-sara" ? AMB02_ROUTE.findIndex((x) => x.lat === r.pos.lat && x.lng === r.pos.lng) : -1
    paths.push({ pts: i >= 0 ? AMB02_ROUTE.slice(i) : streetPath(r.pos, p(r.cur).loc), tone: r.status === "delayed" ? "warning" : "info", dashed: r.status === "delayed" })
  }
  for (let i = 0; i < open.length - 1; i++) paths.push({ pts: streetPath(p(open[i]).loc, p(open[i + 1]).loc), tone: "muted", dashed: true })
  if (!open.length && r.status !== "maintenance") paths.length = 0
  const maxY = Math.max(...pins.map((x) => toPx(x.at).y), 0)
  const view = maxY < 390 ? { x: 0, y: 0, w: MAP.w, h: 420 } : undefined
  const nextStop = r.cur ?? r.next
  return (
    <section aria-labelledby="hc-route" className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-col gap-1 p-4 md:p-5">
        <h2 id="hc-route" className="text-lg font-semibold text-foreground">
          {t("route.title")}
        </h2>
        <p className="text-xs text-muted-foreground">{nextStop ? t("route.text", { name: b(p(nextStop).name) }) : t("route.noStops")}</p>
      </header>
      <LiveMap label={t("route.title")} pins={pins} paths={paths} view={view} gps={r.fix ? t("route.gps", { n: r.fix.speed }) : undefined} className="mt-auto border-t" />
    </section>
  )
}

/* ------------------------------------------------------------------ live status */

function StatusCard({ r }: { r: UnitRow }) {
  const { t, b, name, time, first } = useHc()
  const sends = useSends()
  const open = useHcDialog()
  const stop = r.cur ?? r.next
  const sent = stop ? [...sends].reverse().find((s) => s.visitId === stop.id && s.kind === "link") : undefined
  const seeded = stop?.token && stop.status === "onTheWay" && stop.leftAt !== undefined
  const pt = stop ? patientOf(stop.patientId) : undefined
  const phone = pt?.guardian?.phone ?? pt?.phone
  const etaLine = r.status === "onTheWay" || r.status === "delayed" ? t("status.etaLine", { time: ltrRun(time(r.eta)), n: r.minLeft ?? 0, km: r.kmLeft ?? 0 }) : stop && r.cur?.status === "atPatient" ? t("status.onSite", { n: r.onSite ?? 0 }) : "—"
  const rows: [string, React.ReactNode][] = [
    [t("status.next"), stop ? `${name(stop)} · ${b(stop.area)}` : "—"],
    [t("status.eta"), etaLine],
    [t("status.speed"), r.fix ? t("kmh", { n: r.fix.speed }) : "—"],
    [t("status.gps"), r.fix ? t("status.gpsLive", { n: r.u.gpsAge ?? 10 }) : t("ambulances.gpsOff")],
    [t("status.shift"), `${ltrRun(`${time(r.u.shift.from)}–${time(r.u.shift.to)}`)} · ${b(BASES[0].name)}`],
  ]
  let note: React.ReactNode = null
  if (stop && (sent || seeded)) {
    const opened = stop.opened || false
    const channel = sent ? sent.channel : "whatsapp"
    const at = sent ? sent.at : stop.leftAt!
    const app = sent ? sent.app : true
    note = (
      <HcNotice tone={opened ? "success" : "info"} title={opened ? t("status.following") : t("status.sentNotOpened")} flow="hc-link-note">
        {[t("status.sentBy", { via: t(`via.${channel}`), time: ltrRun(time(at)) }), ...(opened ? [t("status.opened")] : []), ...(app ? [t("status.alsoApp", { name: first(stop) })] : [])].join(" ")}
      </HcNotice>
    )
  } else if (stop) {
    note = (
      <HcNotice tone="warning" title={t("status.notSent")}>
        {t("status.notSentText", { name: first(stop) })}
      </HcNotice>
    )
  }
  return (
    <HcCard title={t("status.title")} action={<UnitBadge status={r.status} />} className="h-full" flow="hc-status">
      <dl className="flex flex-col">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline gap-3 border-b py-3 first:pt-0 last:border-b-0">
            <dt className="text-sm text-muted-foreground">{k}</dt>
            <dd className="ms-auto text-end text-sm text-foreground tabular-nums">
              <bdi>{v}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      {note}
      {stop && (
        <ButtonGroup className="*:flex-1">
          <Button variant="outline" onClick={() => open({ kind: "send", visitId: stop.id })} data-flow="hc-resend">
            <Icon name="refresh" size={20} />
            {sent || seeded ? t("status.resend") : t("sendLink")}
          </Button>
          <Button variant="outline" asChild>
            <a href={`tel:${(phone ?? "").replace(/\s/g, "")}`}>
              <Icon name="call" size={20} />
              {t("status.callPatient")}
            </a>
          </Button>
        </ButtonGroup>
      )}
    </HcCard>
  )
}

/* ------------------------------------------------------------------ patients in order */

function QueueCard({ r }: { r: UnitRow }) {
  const { t, b, p, name, age, time, win, first } = useHc()
  const { visits, now } = useUnitRows()
  const notify = useNotify()
  const via = useVia()
  const open = useHcDialog()
  const q = queueOf(r.u, visits)
  const fixed = q.filter((v) => !isOpen(v) || isCurrent(v))
  const movable = q.filter((v) => isOpen(v) && !isCurrent(v))
  const at = { now: Math.floor(now), pos: r.pos, shiftEnd: r.u.shift.to }
  const plan = schedule(q.map(stopOf), at)
  const [drag, setDrag] = React.useState<{ id: string; over: number } | null>(null)
  const [live, setLive] = React.useState("")
  const refs = React.useRef(new Map<string, HTMLLIElement>())

  const commit = (order: Visit[]) => {
    const ids = [...fixed, ...order].map((v) => v.id)
    if (ids.join() === q.map((v) => v.id).join()) return
    const res = reorderEtas(q.map(stopOf), ids, at)
    const etas: Record<string, Clock> = {}
    for (const p of res.plan) if (!isCurrent(q.find((v) => v.id === p.id)!)) etas[p.id] = p.eta
    const sent: SendLog[] = res.changed.map((c) => notify(visits.find((v) => v.id === c.id)!, "reorder", c.to, { store: false, at: at.now }))
    reorderQueue(r.u.id, [...q.filter((v) => !isOpen(v)).map((v) => v.id), ...ids.filter((id) => isOpen(visits.find((v) => v.id === id)!))], etas, sent)
    const late = res.plan.filter((p) => p.late && !isCurrent(q.find((v) => v.id === p.id)!))
    const told = res.changed.map((c, i) => t("queue.toldOne", { name: first(visits.find((v) => v.id === c.id)!), time: ltrRun(time(c.to)), via: via(sent[i]) }))
    const msg = told.length ? told.join(" · ") : t("queue.noneChanged")
    if (late.length) toast.warning(t("queue.savedLate", { n: late.length }), { description: <bdi>{`${msg} · ${late.map((p) => t("queue.lateOne", { name: first(visits.find((v) => v.id === p.id)!), time: ltrRun(time(p.eta)) })).join(" · ")}`}</bdi> })
    else toast.success(t("queue.saved"), { description: <bdi>{msg}</bdi> })
    setLive(msg)
  }

  const onDown = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setDrag({ id, over: movable.findIndex((v) => v.id === id) })
  }
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return
    // Target = how many of the other rows sit above the pointer (rows are drawn in the preview order).
    const over = movable.filter((v) => v.id !== drag.id && (() => {
      const box = refs.current.get(v.id)?.getBoundingClientRect()
      return !!box && e.clientY > box.top + box.height / 2
    })()).length
    if (over !== drag.over) setDrag({ ...drag, over })
  }
  const onUp = () => {
    if (!drag) return
    const from = movable.findIndex((v) => v.id === drag.id)
    setDrag(null)
    if (from !== drag.over) commit(moveItem(movable, from, drag.over))
  }
  const onKey = (e: React.KeyboardEvent, id: string) => {
    const from = movable.findIndex((v) => v.id === id)
    const to = e.key === "ArrowUp" ? from - 1 : e.key === "ArrowDown" ? from + 1 : -2
    if (to === -2) return
    e.preventDefault()
    if (to < 0 || to >= movable.length) return
    commit(moveItem(movable, from, to))
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-handle="${id}"]`)?.focus())
  }

  const shown = drag ? [...fixed, ...moveItem(movable, movable.findIndex((v) => v.id === drag.id), drag.over)] : q
  const firstWaiting = movable[0]?.id

  /*
   * Visit progress (the crew moves the visit along): Leave → on the way, the ETA from here, and the tracking link goes out
   * automatically by the patient's channel (+ the Nabdi app); Arrived → at the patient; Done → the visit and its tracking
   * link end. Only the visit in hand (or, with none, the next one) has a step; a unit in maintenance has none.
   */
  const at0 = Math.floor(now)
  const leave = (v: Visit) => {
    const to = p(v).loc
    const eta = at0 + driveMin(r.pos, to)
    leaveFor(v.id, r.u.id, at0, eta, r.pos, to)
    const sent = notify({ ...v, status: "onTheWay", leftAt: at0, etaAt: eta }, "link", eta, { at: at0 })
    toast.success(<bdi>{t("progress.left", { unit: ltrRun(r.u.id), name: first(v) })}</bdi>, { description: <bdi>{t("progress.leftText", { time: ltrRun(time(eta)), via: via(sent) })}</bdi> })
  }
  const arrived = (v: Visit) => {
    arriveAt(v.id, r.u.id, at0, p(v).loc)
    toast.success(<bdi>{t("progress.arrived", { unit: ltrRun(r.u.id), name: first(v) })}</bdi>, { description: t("progress.arrivedText") })
  }
  const finished = (v: Visit) => {
    finishVisit(v.id, r.u.id, at0)
    toast.success(t("progress.done", { name: first(v) }), { description: t("progress.doneText") })
  }
  const step = (v: Visit): { label: string; icon: "routing-2" | "location" | "tick-circle"; run: () => void } | null => {
    if (r.u.state === "maintenance") return null
    if (v.status === "onTheWay") return { label: t("progress.arrive"), icon: "location", run: () => arrived(v) }
    if (v.status === "atPatient") return { label: t("progress.finish"), icon: "tick-circle", run: () => finished(v) }
    if (!r.cur && v.id === firstWaiting) return { label: t("progress.leave"), icon: "routing-2", run: () => leave(v) }
    return null
  }
  return (
    <HcCard
      id="queue"
      flow="hc-queue"
      title={t("queue.title")}
      text={t("queue.text", { n: q.length })}
      className="h-full scroll-mt-24"
      action={
        <Button variant="outline" size="sm" onClick={() => open({ kind: "new" })}>
          <Icon name="add" size={20} />
          {t("queue.add")}
        </Button>
      }
    >
      {q.length === 0 ? (
        <EmptyState icon="clipboard-text" title={t("queue.empty")} description={r.u.maintenance ? t("ambulances.noVisits") : undefined} className="py-6" />
      ) : (
        <ol className="flex flex-col overflow-hidden rounded-lg border" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}>
          {shown.map((v) => {
            const i = q.findIndex((x) => x.id === v.id)
            const pos = shown.findIndex((x) => x.id === v.id)
            const pl = plan.find((x) => x.id === v.id)
            const can = movable.some((x) => x.id === v.id)
            const cur = isCurrent(v)
            const late = pl?.late && !cur
            return (
              <li
                key={v.id}
                ref={(el) => {
                  if (el) refs.current.set(v.id, el)
                }}
                className={cn("flex flex-wrap items-center gap-3 border-b p-3 last:border-b-0", cur && "bg-accent", drag?.id === v.id && "relative z-10 bg-card shadow-md")}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                    v.status === "done" ? "bg-success-soft text-success" : cur ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  )}
                >
                  {v.status === "done" ? <Icon name="tick-circle" size={16} /> : pos + 1}
                </span>
                <div className="flex min-w-32 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">
                    <bdi>{`${name(v)} · ${age(v)}`}</bdi>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    <bdi>{[ltrRun(win(v.window)), b(v.service), b(v.area)].join(" · ")}</bdi>
                  </span>
                </div>
                {v.status === "done" ? (
                  <StatusBadge tone="success">{t("queue.doneAt", { time: ltrRun(time(v.doneAt)) })}</StatusBadge>
                ) : cur ? (
                  <StatusBadge tone={v.status === "atPatient" ? "success" : r.status === "delayed" ? "warning" : "info"}>
                    {v.status === "atPatient" ? t("visitStatus.atPatient") : t("queue.onTheWay", { time: ltrRun(time(r.eta)) })}
                  </StatusBadge>
                ) : late ? (
                  <StatusBadge tone="warning">{t("queue.late", { time: ltrRun(time(pl?.eta)) })}</StatusBadge>
                ) : (
                  <span className="inline-flex h-5 items-center rounded-sm bg-secondary px-2 text-xs text-muted-foreground">{v.id === firstWaiting ? t("queue.next") : t("queue.waiting")}</span>
                )}
                {(() => {
                  const st = step(v)
                  return st ? (
                    <Button variant="outline" size="sm" onClick={st.run} aria-label={`${st.label} · ${name(v)}`} data-flow="hc-progress">
                      <Icon name={st.icon} size={16} />
                      <span className="max-sm:sr-only">{st.label}</span>
                    </Button>
                  ) : null
                })()}
                {can ? (
                  <button
                    type="button"
                    data-handle={v.id}
                    aria-label={t("queue.move", { name: name(v), n: i + 1, of: q.length })}
                    aria-describedby="hc-queue-help"
                    onPointerDown={(e) => onDown(e, v.id)}
                    onKeyDown={(e) => onKey(e, v.id)}
                    className="-me-1 flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 active:cursor-grabbing"
                  >
                    <Icon name="menu" size={18} />
                  </button>
                ) : (
                  <span aria-hidden className="w-7 shrink-0" />
                )}
              </li>
            )
          })}
        </ol>
      )}
      <p id="hc-queue-help" className="sr-only">
        {t("queue.help")}
      </p>
      <p aria-live="polite" className="sr-only">
        {live}
      </p>
      <HcNotice tone="info">{t("queue.notice")}</HcNotice>
    </HcCard>
  )
}

/* ------------------------------------------------------------------ crew & equipment */

function CrewCard({ r }: { r: UnitRow }) {
  const { t, b, time } = useHc()
  const u = r.u
  const oxygen = u.services.find((s) => s.key === "oxygen")
  const rest = u.services.filter((s) => s.key !== "oxygen")
  return (
    <HcCard flow="hc-crew" title={t("crew.title")} text={u.checkedAt !== undefined && u.checkedBy ? t("crew.checked", { time: ltrRun(time(u.checkedAt)), name: b(u.checkedBy) }) : undefined} className="h-full">
      {u.crew.length ? (
        <ul className="flex flex-col rounded-lg border">
          {u.crew.map((c) => (
            <li key={c.initials} className="flex items-center gap-3 border-b p-3 last:border-b-0">
              <Initials text={c.initials} className="size-8" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{b(c.name)}</span>
                <span className="text-xs text-muted-foreground">{[t(`crewRole.${c.role}`), ...(c.lead ? [t("crew.lead")] : [])].join(" · ")}</span>
              </div>
              <Button variant="outline" size="icon" asChild>
                <a href={`tel:${c.phone.replace(/\s/g, "")}`} aria-label={t("crew.call", { name: b(c.name) })}>
                  <Icon name="call" size={18} />
                </a>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("ambulances.noCrew")}</p>
      )}
      {oxygen && (
        <div className="flex flex-col gap-2" data-flow="hc-oxygen">
          <div className="flex items-baseline text-sm">
            <span className="text-foreground">{t("equipment.oxygen")}</span>
            <span className={cn("ms-auto font-semibold tabular-nums", oxygen.level !== undefined && oxygen.level < OXYGEN_MIN ? "text-destructive" : "text-foreground")}>
              {oxygen.state === "inService" ? t("equipment.inService") : `${oxygen.level}%`}
            </span>
          </div>
          <Progress value={oxygen.level ?? 0} tone={oxygen.level !== undefined && oxygen.level < OXYGEN_MIN ? "destructive" : "success"} aria-label={t("equipment.oxygen")} />
        </div>
      )}
      <ul className="flex flex-col" data-flow="hc-equipment">
        {rest.map((s) => (
          <li key={s.key} className="flex items-center gap-2 border-b py-2.5 text-sm last:border-b-0">
            <Icon name={s.state === "inService" ? "warning-2" : "tick-circle"} size={18} className={s.state === "inService" ? "text-warning" : "text-success"} />
            <span className="text-foreground">{t(`equipment.${s.key as "ecg"}`)}</span>
            <span className="ms-auto text-foreground tabular-nums">
              {s.temp !== undefined ? <Latin>{`${s.temp} °C`}</Latin> : t(`equipment.state.${s.state ?? "ready"}`)}
            </span>
          </li>
        ))}
      </ul>
    </HcCard>
  )
}
