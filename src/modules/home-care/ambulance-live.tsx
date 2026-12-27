"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { arriveHomecareVisit, orderHomecareQueue, stepHomecareVisit, type ApiHomecareDay, type ApiHomecareDayVisit } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Unavailable } from "@/components/auth/parts"
import { ButtonGroup } from "@/components/ds/button-group"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { HOME_CARE_HREF } from "./href"
import { initials, minutesSince, useHcLive, windowOf } from "./live-text"
import { HcCard, HcNotice, Initials, Latin, UnitBadge, ltrRun } from "./parts"
import { moveItem } from "./rules"
import { useDay } from "./use-day"
import { useLookups } from "./use-requests"

/* The windows load when they are opened. */
const RequestForm = dynamic(() => import("./dialogs/request-form-live").then((m) => m.RequestFormLive), { ssr: false })
const ArriveWindow = dynamic(() => import("./dialogs/arrive-live").then((m) => m.ArriveLive), { ssr: false })
const NotHomeWindow = dynamic(() => import("./dialogs/not-home-live").then((m) => m.NotHomeLive), { ssr: false })
const SendLink = dynamic(() => import("./dialogs/send-link-live").then((m) => m.SendLinkLive), { ssr: false })
const FinishWindow = dynamic(() => import("./dialogs/finish-live").then((m) => m.FinishLive), { ssr: false })

type Visit = ApiHomecareDayVisit
type Open = { kind: "new" } | { kind: "arrive" | "notHome" | "finish" | "link"; visit: Visit } | null

const STATUS = { available: "available", on_the_way: "onTheWay", at_patient: "atPatient", delayed: "delayed", maintenance: "maintenance" } as const
const tel = (phone: string) => `tel:${phone.replace(/\s/g, "")}`
const runs = (v: Visit) => v.status === "on_the_way" || v.status === "at_patient"

/** What every card of the page needs: the day and what to do with it. */
type Day = { day: ApiHomecareDay; busy: boolean; open: (o: Open) => void; step: (v: Visit, step: "leave" | "arrive" | "undo" | "seen" | "told") => void; put: (d: ApiHomecareDay) => void; read: () => void; done: (d: ApiHomecareDay, number: string, title: React.ReactNode) => void }

/**
 * Home care · Ambulance on the API (`?id=`): the queue of today in the saved order with planned times, the steps of the crew, whom to call about a new time, and
 * the crew with the check of the shift. No GPS, no map and no message service is connected: those parts say so and show no figure.
 */
export function AmbulanceLive() {
  const { t, tl } = useHcLive()
  const tc = useTranslations("common.actions")
  const raw = useSearchParams().get("id") ?? ""
  const id = /^\d{1,9}$/.test(raw) ? Number(raw) : null
  const { day, phase, put, read, retry } = useDay(id)
  const back = `${HOME_CARE_HREF}/ambulances`
  const crumbs = [
    { label: t("title"), href: HOME_CARE_HREF },
    { label: t("tabs.ambulances"), href: back },
  ]
  if (phase === "unknown")
    return (
      <PageContainer>
        <PageTitle title={t("ambulance.title")} crumbs={crumbs} back={back} />
        <EmptyState icon="ambulance" title={t("ambulance.notFound")} description={t("ambulance.notFoundText", { id: raw || "—" })} />
      </PageContainer>
    )
  if (phase === "error")
    return (
      <PageContainer>
        <PageTitle title={t("ambulance.title")} crumbs={crumbs} back={back} />
        <EmptyState
          icon="danger"
          title={tl("loadFailed")}
          description={tl("loadFailedText")}
          actions={
            <Button variant="outline" size="sm" onClick={retry}>
              {tc("tryAgain")}
            </Button>
          }
        />
      </PageContainer>
    )
  return (
    <PageContainer>
      <PageTitle title={day ? `${day.data.number} · ${day.data.plate}` : t("ambulance.title")} crumbs={crumbs} back={back} mobileTitle />
      {day ? (
        <Loaded day={day} put={put} read={read} />
      ) : (
        <div role="status" aria-label={tl("loading")} className="grid grid-cols-1 gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          {Array.from({ length: 4 }, (_, i) => (
            <SkeletonCard key={i} className="min-h-80" />
          ))}
        </div>
      )}
    </PageContainer>
  )
}

function Loaded({ day, put, read }: { day: ApiHomecareDay; put: (d: ApiHomecareDay) => void; read: () => void }) {
  const { t, name, when, refusal } = useHcLive()
  const [open, setOpen] = React.useState<Open>(null)
  const [busy, setBusy] = React.useState(false)
  const lookups = useLookups(open?.kind === "new")
  const u = day.data
  const unit = ltrRun(u.number)

  /** Say what was saved, and offer to take it back for as long as the server allows it. */
  const done = (next: ApiHomecareDay, number: string, title: React.ReactNode) => {
    put(next)
    const v = next.data.visits.find((x) => x.number === number)
    const seconds = v?.undo_seconds ?? 0
    toast.success(title, {
      description: v?.status === "on_the_way" && v.planned_at ? t("ambulances.planned", { time: when(v.planned_at) }) : undefined,
      ...(v && seconds > 0 ? { action: { label: t("steps.undo"), onClick: () => step(v, "undo") }, duration: seconds * 1000 } : {}),
    })
  }
  const step: Day["step"] = async (v, what) => {
    setBusy(true)
    try {
      const next = what === "arrive" ? await arriveHomecareVisit(v.number, {}) : await stepHomecareVisit(v.number, what)
      if (what === "leave") done(next, v.number, <bdi>{t("progress.left", { unit, name: name(v.patient) })}</bdi>)
      else if (what === "arrive") done(next, v.number, <bdi>{t("progress.arrived", { unit, name: name(v.patient) })}</bdi>)
      else {
        put(next)
        if (what === "undo") toast.success(t("steps.undone"))
      }
    } catch (e) {
      const why = refusal(e)
      if (why) {
        toast.warning(why)
        read()
      } else toast.error(t("steps.notSaved"), { retry: () => step(v, what) })
    } finally {
      setBusy(false)
    }
  }

  const lead = u.shift?.crew.find((c) => c.lead) ?? u.shift?.crew[0]
  const canSend = holdsPermission("homecare.links.send")
  const linked = stopOf(u.visits)
  const p: Day = { day, busy, open: setOpen, step, put, read, done }
  const close = (o: boolean) => {
    if (!o) setOpen(null)
  }
  const shared = { unit: u.number, onOpenChange: close, onSaved: done, onStale: read }
  return (
    <>
      <PageHeader
        actions={
          <>
            {lead?.phone && !u.maintenance ? (
              <Button variant="outline" asChild>
                <a href={tel(lead.phone)}>
                  <Icon name="call" size={24} />
                  {t("callCrew")}
                </a>
              </Button>
            ) : (
              <Button variant="outline" disabled>
                <Icon name="call" size={24} />
                {t("callCrew")}
              </Button>
            )}
            {canSend && (
              <Button disabled={!linked} onClick={() => linked && setOpen({ kind: "link", visit: linked })}>
                <Icon name="routing-2" size={24} />
                {t("sendLink")}
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-4 md:gap-6">
        <div className="grid grid-cols-1 gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <RouteCard p={p} />
          <StatusCard p={p} canSend={canSend} />
        </div>
        {/* The crew works from a phone: the queue comes first for them. */}
        <div className={cn("grid grid-cols-1 gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_380px]", day.meta.role !== null && "max-xl:order-first")}>
          <QueueCard p={p} />
          <CrewCard p={p} />
        </div>
      </div>
      {open?.kind === "new" && <RequestForm row={null} lookups={lookups} onOpenChange={close} onStale={read} onSaved={read} />}
      {open?.kind === "arrive" && <ArriveWindow visit={open.visit} {...shared} />}
      {open?.kind === "notHome" && <NotHomeWindow visit={open.visit} {...shared} />}
      {open?.kind === "link" && <SendLink visit={open.visit} unit={u.number} onOpenChange={close} />}
      {open?.kind === "finish" && <FinishWindow number={open.visit.number} {...shared} />}
    </>
  )
}

/** The running visit, else the first one that has not begun. */
const stopOf = (visits: Visit[]) => visits.find(runs) ?? visits.find((v) => v.status === "assigned")

/* ------------------------------------------------------------------ route */

function RouteCard({ p }: { p: Day }) {
  const { t, name } = useHcLive()
  const tc = useTranslations("common.availability")
  const stop = stopOf(p.day.data.visits)
  return (
    <section aria-labelledby="hc-route" className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-col gap-1 p-4 md:p-5">
        <h2 id="hc-route" className="text-lg font-semibold text-foreground">
          {t("route.title")}
        </h2>
        <p className="text-xs text-muted-foreground">
          <bdi>{stop ? t("route.text", { name: name(stop.patient) }) : t("route.noStops")}</bdi>
        </p>
      </header>
      <div className="flex min-h-40 flex-1 flex-col items-center justify-center gap-2 border-t bg-muted p-6 text-center text-sm text-muted-foreground md:min-h-72">
        <Icon name="gps" size={24} />
        {tc("thirdParty")}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ live status */

function StatusCard({ p, canSend }: { p: Day; canSend: boolean }) {
  const { t, tl, name, when } = useHcLive()
  const tc = useTranslations("common.availability")
  const u = p.day.data
  const stop = stopOf(u.visits)
  const off = <span className="text-xs text-muted-foreground">{tc("thirdParty")}</span>
  const rows: [string, React.ReactNode][] = [
    [t("status.next"), stop ? `${name(stop.patient)} · ${stop.district}` : "—"],
    [t("status.eta"), stop?.status === "at_patient" && stop.arrived_at ? t("status.onSite", { n: minutesSince(stop.arrived_at) }) : off],
    [t("status.speed"), off],
    [t("status.gps"), off],
    [t("status.shift"), u.shift ? `${ltrRun(`${when(u.shift.starts_at)}–${when(u.shift.ends_at)}`)} · ${u.base}` : u.base],
  ]
  return (
    <HcCard title={t("status.title")} action={u.status === "no_shift" ? <StatusBadge tone="neutral">{tl("noShift")}</StatusBadge> : <UnitBadge status={STATUS[u.status]} />} className="h-full" flow="hc-status">
      <dl className="flex flex-col">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline gap-3 border-b py-3 first:pt-0 last:border-b-0">
            <dt className="shrink-0 text-sm text-muted-foreground">{k}</dt>
            <dd className="ms-auto text-end text-sm text-foreground tabular-nums">
              <bdi>{v}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      {stop && (
        <HcNotice tone="warning" title={t("status.notSent")}>
          {tc("thirdParty")}
        </HcNotice>
      )}
      {stop && (
        <ButtonGroup className="items-start *:flex-1">
          {canSend && (
            <Unavailable reason="thirdParty">
              <Button variant="outline" disabled className="w-full">
                <Icon name="refresh" size={20} />
                {t("status.resend")}
              </Button>
            </Unavailable>
          )}
          {stop.patient.phone ? (
            <Button variant="outline" asChild className="max-sm:h-11">
              <a href={tel(stop.patient.phone)}>
                <Icon name="call" size={20} />
                {t("status.callPatient")}
              </a>
            </Button>
          ) : (
            <Button variant="outline" disabled>
              <Icon name="call" size={20} />
              {t("status.callPatient")}
            </Button>
          )}
        </ButtonGroup>
      )}
    </HcCard>
  )
}

/* ------------------------------------------------------------------ patients in order */

function QueueCard({ p }: { p: Day }) {
  const { t, name, when, refusal } = useHcLive()
  const ta = useTranslations("common.availability")
  const { data: u, meta } = p.day
  const [drag, setDrag] = React.useState<{ no: string; over: number } | null>(null)
  /** The new order while it is being saved. */
  const [sent, setSent] = React.useState<string[] | null>(null)
  const [live, setLive] = React.useState("")
  const refs = React.useRef(new Map<string, HTMLLIElement>())
  const canAdd = holdsPermission("homecare.requests.create")

  const saved = u.visits.filter((v) => v.status === "assigned")
  const fixed = u.visits.filter((v) => v.status !== "assigned")
  const movable = sent ? [...saved].sort((a, b) => sent.indexOf(a.number) - sent.indexOf(b.number)) : saved
  const canMove = meta.can.reorder && !sent && !p.busy && movable.length > 1

  const commit = async (order: string[]) => {
    const before = saved.map((v) => v.number)
    if (order.join() === before.join()) return
    setSent(order)
    try {
      const next = await orderHomecareQueue(u.id, before, order)
      const was = new Map(saved.map((v) => [v.number, v.planned_at]))
      const moved = next.data.visits.filter((v) => v.status === "assigned" && was.get(v.number) !== v.planned_at)
      const late = next.data.visits.filter((v) => v.status === "assigned" && v.late && v.planned_at)
      const n = next.meta.late ?? late.length
      const text = [moved.length > 0 && t("queue.callList"), ...late.map((v) => t("queue.lateOne", { name: name(v.patient), time: when(v.planned_at!) }))].filter(Boolean).join(" · ")
      p.put(next)
      if (n > 0) toast.warning(t("queue.savedLate", { n }), { description: <bdi>{text}</bdi> })
      else toast.success(t("queue.saved"), { description: text || undefined })
      setLive([n > 0 ? t("queue.savedLate", { n }) : t("queue.saved"), text].join(" · "))
    } catch (e) {
      const why = refusal(e)
      if (why) {
        toast.warning(why)
        p.read()
      } else toast.error(t("steps.notSaved"), { retry: () => void commit(order) })
    } finally {
      setSent(null)
    }
  }
  const move = (from: number, to: number) => void commit(moveItem(movable, from, to).map((v) => v.number))

  const onDown = (e: React.PointerEvent, no: string) => {
    if (e.button !== 0 || !canMove) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setDrag({ no, over: movable.findIndex((v) => v.number === no) })
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return
    // Target = how many of the other rows sit above the pointer (rows are drawn in the preview order).
    const over = movable.filter((v) => {
      const box = v.number === drag.no ? undefined : refs.current.get(v.number)?.getBoundingClientRect()
      return !!box && e.clientY > box.top + box.height / 2
    }).length
    if (over !== drag.over) setDrag({ ...drag, over })
  }
  const onUp = () => {
    if (!drag) return
    const from = movable.findIndex((v) => v.number === drag.no)
    setDrag(null)
    if (from >= 0 && from !== drag.over) move(from, drag.over)
  }
  const onKey = (e: React.KeyboardEvent, no: string) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return
    e.preventDefault()
    const from = movable.findIndex((v) => v.number === no)
    const to = e.key === "ArrowUp" ? from - 1 : from + 1
    if (canMove && to >= 0 && to < movable.length) move(from, to)
  }

  const from = drag ? movable.findIndex((v) => v.number === drag.no) : -1
  const shown = [...fixed, ...(drag && from >= 0 ? moveItem(movable, from, drag.over) : movable)]
  const running = u.visits.find(runs)
  const first = movable[0]?.number
  /** Whoever does not know the planned time yet (D419). */
  const toCall = saved.filter((v) => v.told_at === null && v.planned_at)
  const stepsOff = meta.steps_off
  const off =
    stepsOff === "maintenance" ? t("steps.maintenance") : stepsOff === "no_crew" ? t("steps.noCrew") : stepsOff === "no_check" ? t("steps.needCheck") : stepsOff === "not_started" ? (u.shift ? t("steps.notStarted", { time: when(u.shift.starts_at) }) : t("steps.notStartedYet")) : null

  return (
    <HcCard
      id="queue"
      flow="hc-queue"
      title={t("queue.title")}
      text={t("queue.text", { n: u.visits.length })}
      className="h-full scroll-mt-24"
      action={
        canAdd && (
          <Button variant="outline" size="sm" onClick={() => p.open({ kind: "new" })}>
            <Icon name="add" size={20} />
            {t("queue.add")}
          </Button>
        )
      }
    >
      {off && u.visits.length > 0 && <HcNotice tone="warning">{off}</HcNotice>}
      {u.visits.length === 0 ? (
        <EmptyState icon="clipboard-text" title={t("queue.empty")} description={u.maintenance ? t("ambulances.noVisits") : undefined} className="py-6" />
      ) : (
        <ol className="flex flex-col overflow-hidden rounded-lg border" onPointerMove={onPointerMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)} aria-busy={sent !== null}>
          {shown.map((v, pos) => {
            const waits = v.status === "assigned"
            return (
              <li
                key={v.number}
                ref={(el) => {
                  if (el) refs.current.set(v.number, el)
                  else refs.current.delete(v.number)
                }}
                className={cn("flex flex-wrap items-center gap-3 border-b p-3 last:border-b-0", runs(v) && "bg-accent", drag?.no === v.number && "relative z-10 bg-card shadow-md")}
              >
                <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums", v.status === "done" ? "bg-success-soft text-success" : runs(v) ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                  {v.status === "done" ? <Icon name="tick-circle" size={16} /> : pos + 1}
                </span>
                <RowText v={v} address={runs(v) || (!running && v.number === first)} />
                <RowBadge v={v} next={v.number === first} />
                <RowSteps v={v} p={p} off={off !== null} next={!running && v.number === first} />
                {waits && meta.can.reorder ? (
                  <button
                    type="button"
                    aria-label={t("queue.move", { name: name(v.patient), n: pos + 1, of: shown.length })}
                    aria-describedby="hc-queue-help"
                    aria-disabled={!canMove}
                    onPointerDown={(e) => onDown(e, v.number)}
                    onKeyDown={(e) => onKey(e, v.number)}
                    className="-me-1 flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 active:cursor-grabbing max-sm:size-11"
                  >
                    <Icon name="menu" size={18} />
                  </button>
                ) : (
                  <span aria-hidden className="w-7 shrink-0 max-sm:hidden" />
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
      <HcNotice tone="info">
        <span className="flex flex-col gap-1">
          <span>{t("queue.notice")}</span>
          <span className="font-medium">{ta("thirdParty")}</span>
        </span>
      </HcNotice>
      {toCall.length > 0 && meta.can.reorder && (
        <section aria-labelledby="hc-call" className="flex flex-col gap-2">
          <h3 id="hc-call" className="text-sm font-semibold text-foreground">
            {t("queue.callList")}
          </h3>
          <ul className="flex flex-col rounded-lg border">
            {toCall.map((v) => (
              <li key={v.number} className="flex flex-wrap items-center gap-2 border-b p-3 last:border-b-0">
                <span className="flex min-w-32 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{name(v.patient)}</span>
                  <bdi className="text-xs text-muted-foreground tabular-nums">{t("ambulances.planned", { time: when(v.planned_at!) })}</bdi>
                </span>
                {v.patient.phone && (
                  <Button variant="outline" size="sm" asChild className="max-sm:h-11">
                    <a href={tel(v.patient.phone)} aria-label={t("crew.call", { name: name(v.patient) })}>
                      <Icon name="call" size={16} />
                      {t("status.callPatient")}
                    </a>
                  </Button>
                )}
                <Button variant="outline" size="sm" className="max-sm:h-11" disabled={p.busy} onClick={() => p.step(v, "told")}>
                  {t("live.req.tell")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </HcCard>
  )
}

function RowText({ v, address }: { v: Visit; address: boolean }) {
  const { t, name, when } = useHcLive()
  const line = [
    ltrRun(windowOf(v)),
    v.service_en !== null && name({ name_en: v.service_en, name_ar: v.service_ar }),
    v.district,
    v.status === "assigned" && v.planned_at && !v.late && t("ambulances.planned", { time: when(v.planned_at) }),
    (v.status === "assigned" || v.status === "on_the_way") && v.told_at && t("assign.toldByPhone", { time: when(v.told_at) }),
  ]
  return (
    <div className="flex min-w-32 flex-1 flex-col gap-0.5">
      <span className="text-sm font-medium text-foreground">
        <bdi>{[name(v.patient), v.patient.age !== null && t("age", { n: v.patient.age })].filter(Boolean).join(" · ")}</bdi>
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">
        <bdi>{line.filter(Boolean).join(" · ")}</bdi>
      </span>
      {/* The street and how to get in, for the stop the crew drives to (D413). */}
      {address && (v.street || v.access) && (
        <span className="text-xs break-words text-foreground">
          <bdi>{[v.street, v.access].filter(Boolean).join(" · ")}</bdi>
        </span>
      )}
      {/* How to find the door, as the patient wrote it on the tracking page (D444). */}
      {v.gate_directions && (runs(v) || v.status === "assigned") && (
        <span className="text-xs break-words text-foreground">
          <span className="text-muted-foreground">{t("queue.fromPatient")}: </span>
          <bdi>{v.gate_directions}</bdi>
        </span>
      )}
    </div>
  )
}

function RowBadge({ v, next }: { v: Visit; next: boolean }) {
  const { t, when } = useHcLive()
  const at = v.planned_at ? when(v.planned_at) : "—"
  if (v.status === "done") return <StatusBadge tone="success">{t("queue.doneAt", { time: v.done_at ? when(v.done_at) : "—" })}</StatusBadge>
  if (v.status === "at_patient") return <StatusBadge tone="success">{t("visitStatus.atPatient")}</StatusBadge>
  if (v.status === "on_the_way") return <StatusBadge tone={v.late ? "warning" : "info"}>{t("queue.onTheWay", { time: at })}</StatusBadge>
  if (v.status === "not_home") return <StatusBadge tone="neutral">{t("requests.reasons.notHome")}</StatusBadge>
  if (v.status === "cancelled") return <StatusBadge tone="destructive">{t("visitStatus.cancelled")}</StatusBadge>
  if (v.order_missing) return <StatusBadge tone="warning">{t("requests.waitingOrder")}</StatusBadge>
  if (v.late) return <StatusBadge tone="warning">{t("queue.late", { time: at })}</StatusBadge>
  return <span className="inline-flex h-5 items-center rounded-sm bg-secondary px-2 text-xs text-muted-foreground">{next ? t("queue.next") : t("queue.waiting")}</span>
}

/** The step the visit is ready for. On a phone the buttons take the whole width, 44 pixels high. */
function RowSteps({ v, p, off, next }: { v: Visit; p: Day; off: boolean; next: boolean }) {
  const { t, name } = useHcLive()
  const { can, role } = p.day.meta
  const steps: { key: string; label: string; icon: IconName; run: () => void; disabled?: boolean }[] = []
  // A driver does not see the date of birth: the nurse or paramedic confirms the patient, also after the driver's Arrived.
  const confirm = v.identity !== null
  if (v.status === "on_the_way") {
    if (can.not_home) steps.push({ key: "notHome", label: t("notHome.button"), icon: "house", run: () => p.open({ kind: "notHome", visit: v }) })
    if (can.arrive) steps.push({ key: "arrive", label: t("progress.arrive"), icon: "location", run: () => (confirm ? p.open({ kind: "arrive", visit: v }) : p.step(v, "arrive")) })
  }
  if (v.status === "at_patient" && confirm && can.arrive) steps.push({ key: "arrive", label: t("progress.arrive"), icon: "location", run: () => p.open({ kind: "arrive", visit: v }) })
  if (v.status === "at_patient" && !confirm && can.finish) steps.push({ key: "finish", label: t("progress.finish"), icon: "tick-circle", run: () => p.open({ kind: "finish", visit: v }) })
  if (v.status === "assigned" && next && can.leave) steps.push({ key: "leave", label: t("progress.leave"), icon: "routing-2", run: () => p.step(v, "leave"), disabled: off || v.order_missing })
  if (v.status === "cancelled" && role !== null) steps.push({ key: "seen", label: t("steps.seen"), icon: "tick-circle", run: () => p.step(v, "seen") })
  if (steps.length === 0) return null
  return (
    <span className="flex gap-2 max-sm:order-last max-sm:w-full max-sm:*:flex-1">
      {steps.map((s) => (
        <Button key={s.key} variant="outline" size="sm" className="max-sm:h-11" onClick={s.run} disabled={p.busy || s.disabled} aria-label={`${s.label} · ${name(v.patient)}`} data-flow="hc-progress">
          <Icon name={s.icon} size={16} />
          {s.label}
        </Button>
      ))}
    </span>
  )
}

/* ------------------------------------------------------------------ crew & equipment */

function CrewCard({ p }: { p: Day }) {
  const { t, tl, name, when, equipment } = useHcLive()
  const u = p.day.data
  const check = u.check
  const crew = u.maintenance ? [] : (u.shift?.crew ?? [])
  const oxygenOff = check?.items.oxygen === "in_service"
  return (
    <HcCard title={t("crew.title")} text={check ? t("crew.checked", { time: when(check.at), name: name({ name_en: check.by_en, name_ar: check.by_ar }) }) : t("ambulances.noCheck")} className="h-full">
      {crew.length ? (
        <ul className="flex flex-col rounded-lg border">
          {crew.map((c) => (
            <li key={c.doctor_id} className="flex items-center gap-3 border-b p-3 last:border-b-0">
              <Initials text={initials(name(c))} className="size-8" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{name(c)}</span>
                <span className="text-xs text-muted-foreground">{[t(`crewRole.${c.role}`), ...(c.lead ? [t("crew.lead")] : [])].join(" · ")}</span>
              </div>
              {c.phone && (
                <Button variant="outline" size="icon" asChild className="max-sm:size-11">
                  <a href={tel(c.phone)} aria-label={t("crew.call", { name: name(c) })}>
                    <Icon name="call" size={18} />
                  </a>
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{u.maintenance ? t("ambulances.noCrew") : tl("noCrewSet")}</p>
      )}
      {u.services.includes("oxygen") && (
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline text-sm">
            <span className="text-foreground">{t("equipment.oxygen")}</span>
            <span className={cn("ms-auto font-semibold tabular-nums", check?.oxygen_low ? "text-destructive" : "text-foreground")}>{oxygenOff ? t("equipment.inService") : check?.oxygen == null ? "—" : <Latin>{`${check.oxygen}%`}</Latin>}</span>
          </div>
          <Progress value={check?.oxygen ?? 0} tone={check?.oxygen_low ? "destructive" : "success"} aria-label={t("equipment.oxygen")} />
        </div>
      )}
      <ul className="flex flex-col">
        {u.services
          .filter((s) => s !== "oxygen")
          .map((s) => {
            const state = check?.items[s]
            const temp = s === "lab_cold_box" ? check?.lab_temp : s === "vaccine_cold_box" ? check?.vaccine_temp : null
            const warn = state === "in_service" || (s === "lab_cold_box" && check?.lab_out) || (s === "vaccine_cold_box" && (check?.vaccine_out || u.vaccines_aside))
            return (
              <li key={s} className="flex items-center gap-2 border-b py-2.5 text-sm last:border-b-0">
                <Icon name={warn ? "warning-2" : "tick-circle"} size={18} className={warn ? "text-warning" : state ? "text-success" : "text-muted-foreground"} />
                <span className="text-foreground">{equipment(s)}</span>
                <span className="ms-auto text-foreground tabular-nums">
                  {state === "in_service" ? t("equipment.state.inService") : temp != null ? <Latin>{`${temp} °C`}</Latin> : state ? t(`equipment.state.${state}`) : "—"}
                </span>
              </li>
            )
          })}
      </ul>
    </HcCard>
  )
}
