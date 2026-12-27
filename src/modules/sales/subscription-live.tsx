"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { ApiError, getSubscription, listSalePlans, listSubscriptionRefills, resumeSubscription, skipSubscription, type ApiSalePlan, type ApiSubscription, type ApiSubscriptionMoved, type ApiSubscriptionRefill } from "@/lib/api"
import { isModuleEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { MobilePageBar, SUBS_HREF, orderHref } from "./frame"
import { useSalesLive } from "./live"
import { ORDER_STATUS } from "./orders-live"
import { Bar, Card, CodeLine, IconTile, KvRows, Note, ltr, num } from "./parts"
import type { SubOfDialog } from "./subscriber-dialogs-live"
import { sexOf, useSubDay, useSubItem, useSubRefusal } from "./subscription-text-live"

const ChangePlanLive = dynamic(() => import("./subscriber-dialogs-live").then((m) => m.ChangePlanLive), { ssr: false })
const PauseLive = dynamic(() => import("./subscriber-dialogs-live").then((m) => m.PauseLive), { ssr: false })
const EndSubscriptionLive = dynamic(() => import("./subscriber-dialogs-live").then((m) => m.EndSubscriptionLive), { ssr: false })
const RefillLive = dynamic(() => import("./subscription-dialogs-live").then((m) => m.RefillLive), { ssr: false })
const ItemsLive = dynamic(() => import("./subscription-dialogs-live").then((m) => m.ItemsLive), { ssr: false })

const SKELETON_LINES = 3

/** The subscription of the address: another number starts from nothing. */
export function SalesSubscriptionLive() {
  const raw = useSearchParams().get("id")?.trim() ?? ""
  const id = /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : null
  return <SubscriptionView key={raw} id={id} />
}

function useCrumbs() {
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.sales")
  return [
    { label: tn("sales"), href: "/sales" },
    { label: tp("subscriptions"), href: SUBS_HREF },
  ]
}

function SubscriptionView({ id }: { id: number | null }) {
  const t = useTranslations("sales.sub")
  const to = useTranslations("sales.order.live")
  const crumbs = useCrumbs()
  const [sub, setSub] = React.useState<ApiSubscription | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "missing" | "error">(id === null ? "missing" : "loading")
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    if (id === null) return
    const c = new AbortController()
    getSubscription(id, c.signal).then(
      ({ data }) => {
        if (c.signal.aborted) return
        setSub(data)
        setPhase("ready")
      },
      (e: unknown) => {
        if (c.signal.aborted) return
        setPhase(e instanceof ApiError && e.status === 404 ? "missing" : "error")
      }
    )
    return () => c.abort()
  }, [id, tick])

  /** Reads it again without taking the page away. */
  const reload = React.useCallback(() => setTick((n) => n + 1), [])
  const retry = () => {
    setPhase("loading")
    setSub(null)
    reload()
  }

  if (phase === "missing" || phase === "error") {
    const missing = phase === "missing"
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={SUBS_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon={missing ? "repeat" : "danger"}
              title={missing ? t("notFound") : t("live.errorTitle")}
              description={missing ? t("notFoundText") : to("errorText")}
              className="py-16"
              actions={
                missing ? (
                  <Button variant="outline" asChild>
                    <Link href={SUBS_HREF}>{t("back")}</Link>
                  </Button>
                ) : (
                  <Button variant="outline" onClick={retry}>
                    {to("retry")}
                  </Button>
                )
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  return sub ? <Subscription x={sub} reload={reload} /> : <SubscriptionSkeleton />
}

function SubscriptionSkeleton() {
  const t = useTranslations("sales.sub")
  const crumbs = useCrumbs()
  const rows = (n: number) => (
    <div className="flex flex-col gap-3">
      {Array.from({ length: n }, (_, i) => (
        <Skeleton key={i} className="h-7 w-full" />
      ))}
    </div>
  )
  return (
    <>
      <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={SUBS_HREF} />
      <MobilePageBar back={SUBS_HREF} title={t("back")} />
      <PageContainer aria-busy>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={<Skeleton className="h-6 w-48" />}>{rows(SKELETON_LINES)}</Card>
            <Card title={t("past")}>{rows(SKELETON_LINES)}</Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={<Skeleton className="h-6 w-40" />}>{rows(SKELETON_LINES)}</Card>
            <Card title={t("points")}>{rows(1)}</Card>
          </div>
        </div>
      </PageContainer>
    </>
  )
}

type Dlg = { kind: "pause" | "refill" | "items" | "end" } | { kind: "change"; plans: ApiSalePlan[] }

function Subscription({ x, reload }: { x: ApiSubscription; reload: () => void }) {
  const t = useTranslations("sales.sub")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const tm = useTranslations("sales.manage")
  const tier = useTranslations("sales.tier")
  const tv = useTranslations("sales.counter.live")
  const av = useTranslations("common.availability")
  const crumbs = useCrumbs()
  const { named, branch, money, dates } = useSalesLive()
  const day = useSubDay()
  const item = useSubItem()
  const refusal = useSubRefusal()
  const [dlg, setDlg] = React.useState<Dlg | null>(null)
  const [busy, setBusy] = React.useState<"skip" | "resume" | "plans" | null>(null)

  const name = named(x.patient)
  const sex = sexOf(x.patient.gender)
  const paused = x.status === "paused"
  const ended = x.status === "ended"
  const ships = x.items_count > 0
  const act = holdsPermission("sales.subscriptions.create") && !ended
  // The refill and the items are about a prescription.
  const fill = act && ships && !paused && x.items !== null
  const pct = x.plan.discount_pct
  const rx = x.prescription
  const doctor = rx?.doctor ? named(rx.doctor) : t("live.theDoctor")

  /** A step without a dialog: a known refusal reads the page again, anything else can be tried again. */
  const run = async (kind: "skip" | "resume", send: () => Promise<{ data: ApiSubscriptionMoved }>, onSaved: (d: ApiSubscriptionMoved) => void) => {
    if (busy) return
    setBusy(kind)
    try {
      const { data } = await send()
      onSaved(data)
      reload()
    } catch (e) {
      const text = refusal(e)
      if (text) {
        toast.warning(text)
        reload()
      } else toast.error(t(kind === "skip" ? "live.skipFailed" : "live.resumeFailed"), { description: tv("nothingSaved"), retry: () => void run(kind, send, onSaved) })
    } finally {
      setBusy(null)
    }
  }
  const skip = () =>
    void run(
      "skip",
      () => skipSubscription(x.id, x.next_on),
      (d) => toast.success(tt("skipped", { month: dates.month(x.next_on) }), { description: tt("skippedText", { date: day(d.next_on) }) })
    )
  const resume = () =>
    void run(
      "resume",
      () => resumeSubscription(x.id),
      (d) => toast.success(tt("resumed"), { description: tt("resumedText", { date: day(d.next_on) }) })
    )
  /** The other plans are read when somebody wants to change. */
  const change = async () => {
    if (busy) return
    setBusy("plans")
    try {
      const { data } = await listSalePlans()
      setDlg({ kind: "change", plans: data.filter((p) => p.open && p.id !== x.plan.id) })
    } catch {
      toast.error(t("live.plansFailed"), { description: tv("retryText"), retry: () => void change() })
    } finally {
      setBusy(null)
    }
  }
  const openChange = (o: boolean) => !o && setDlg(null)
  const done = () => {
    setDlg(null)
    reload()
  }

  const menu = [
    fill && { key: "refill", icon: "repeat" as const, label: ta("refillNow"), onSelect: () => setDlg({ kind: "refill" }) },
    act && ships && !paused && { key: "skip", icon: "calendar-2" as const, label: ta("skip"), onSelect: skip },
    act && !paused && { key: "pause", icon: "timer-1" as const, label: ta("pause"), onSelect: () => setDlg({ kind: "pause" }) },
    act && paused && { key: "resume", icon: "repeat" as const, label: ta("resume2"), onSelect: resume },
    act && { key: "change", icon: "arrow-swap-horizontal" as const, label: tm("changePlan"), onSelect: () => void change() },
    act && { key: "end", icon: "close-circle" as const, label: tm("endSubscription"), destructive: true, onSelect: () => setDlg({ kind: "end" }) },
  ].filter((v): v is Exclude<typeof v, false> => !!v)
  const of: SubOfDialog = { id: x.id, patient: x.patient, plan: x.plan, items: x.items_count, medicines: x.medicines, started_on: x.started_on, next_on: x.next_on }
  // The time and the preparing are a plan of the design: nothing sends or prepares a refill by itself.
  const prepared = `${x.how === "pickup" ? t("preparedPickup", { branch }) : t("prepared")} · ${av("notAvailable")}`

  return (
    <>
      <PageTitle title={name} crumbs={crumbs} back={SUBS_HREF} />
      <MobilePageBar back={SUBS_HREF} title={name} items={menu} />
      <PageContainer>
        {ended ? <Note tone="warning">{tm("endedOn", { date: day(x.end_on ?? x.next_on) })}</Note> : x.end_on && <Note tone="warning">{t("live.endsOn", { date: day(x.end_on) })}</Note>}
        {act && (
          <PageHeader
            className="max-md:hidden"
            actions={
              <>
                <ActionMenu
                  title={name}
                  width="w-55"
                  trigger={
                    <Button variant="outline" size="icon" aria-label={tm("more")} loading={busy === "plans"}>
                      <Icon name="more" size={18} />
                    </Button>
                  }
                  groups={[menu.filter((m) => m.key === "change" || m.key === "end")]}
                />
                {paused ? (
                  <Button onClick={resume} loading={busy === "resume"}>
                    {ta("resume2")}
                  </Button>
                ) : (
                  <>
                    <Button variant="outline" onClick={() => setDlg({ kind: "pause" })}>
                      {ta("pause")}
                    </Button>
                    {fill && <Button onClick={() => setDlg({ kind: "refill" })}>{ta("refillNow")}</Button>}
                  </>
                )}
              </>
            }
          />
        )}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {x.status === "payment_due" && (
              <div className="flex flex-col gap-2">
                <Note tone="destructive">
                  {t("failedNote")} {av("thirdParty")}.
                </Note>
                {act && isModuleEnabled("messages") && (
                  <UnavailableTip reason="thirdParty" className="inline-flex cursor-not-allowed self-start rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <Button variant="outline" disabled>
                      <Icon name="send-2" size={18} />
                      {ta("paymentLink")}
                    </Button>
                  </UnavailableTip>
                )}
              </div>
            )}
            <Card title={ships ? t("nextRefill", { date: `${dates.weekdayShort(x.next_on)} ${day(x.next_on)}` }) : named(x.plan)} description={ships ? prepared : undefined}>
              {!ships ? (
                x.plan.about && <Note>{x.plan.about}</Note>
              ) : x.items === null ? (
                <p className="text-sm text-foreground">{t("hiddenItems", { n: num(x.items_count) })}</p>
              ) : (
                <ul className="flex flex-col">
                  {x.items.map((it) => {
                    const dose = item.dose(it)
                    // "No refills left" is said once, with the prescription.
                    const problem = it.problem === "no_refills" && rx ? null : item.problem(it)
                    return (
                      <li key={it.id} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                        <IconTile icon={it.prescription_item_id !== null ? "drop" : "box"} />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-sm text-foreground">{named(it)}</span>
                          {dose && <span className="text-xs text-muted-foreground">{dose}</span>}
                          {problem && <span className="text-xs text-warning">{problem}</span>}
                        </div>
                        {it.amount !== null && <span className="shrink-0 text-sm tabular-nums text-foreground">{money(it.amount)}</span>}
                      </li>
                    )
                  })}
                </ul>
              )}
              {rx && (rx.refills_left > 0 ? <Note>{t("rxNote", { sex, rx: ltr(rx.no), n: rx.refills_left, doctor })}</Note> : <Note tone="warning">{t("rxNone", { sex, rx: ltr(rx.no), doctor })}</Note>)}
              {paused && <Note tone="warning">{x.resume_on ? t("pausedNote", { sex, date: day(x.resume_on) }) : t("pausedNoEndNote")}</Note>}
              {act && ships && !paused && (
                <div className="grid gap-2 sm:grid-cols-3">
                  <Button variant="outline" onClick={skip} loading={busy === "skip"}>
                    {ta("skip")}
                  </Button>
                  <Button variant="outline" onClick={() => setDlg({ kind: "pause" })}>
                    {ta("pause")}
                  </Button>
                  {fill && (
                    <Button variant="outline" onClick={() => setDlg({ kind: "items" })}>
                      {ta("changeItems")}
                    </Button>
                  )}
                </div>
              )}
            </Card>
            <PastRefills key={`${x.refills[0]?.no ?? ""}-${x.refills_total}-${x.refills_made}`} id={x.id} first={x.refills} total={x.refills_total} />
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={named(x.plan)} description={t("since", { date: dates.monthYear(x.started_on), n: num(x.refills_made) })}>
              <KvRows
                rows={[
                  [x.plan.repeats === "year" ? t("eachYear") : t("eachMonth"), x.each.insurer ? t("afterInsurer", { amount: money(x.each.amount), insurer: named(x.each.insurer) }) : money(x.each.amount)],
                  ...(pct ? [[t("discount"), x.plan.free_delivery ? t("discountText", { pct }) : t("discountOnly", { pct }), "success"] as [string, string, "success"]] : []),
                  [t("paysWith"), t("payCounter")],
                  ...(x.plan.reminder ? [[t("reminder"), `${t("reminderText")} · ${av("thirdParty")}`] as [string, string]] : []),
                ]}
              />
            </Card>
            <Card title={t("points")}>
              <span className="text-2xl font-semibold tabular-nums text-foreground">{num(x.points.balance)}</span>
              <span className="text-xs text-muted-foreground">
                {x.points.next ? t("tierLine", { tier: tier(x.points.tier), n: num(x.points.to_next ?? 0), next: tier(x.points.next) }) : t("tierTop", { tier: tier(x.points.tier) })}
              </span>
              <Bar value={x.points.progress / 100} tone="warning" label={t("points")} />
            </Card>
          </div>
        </div>
      </PageContainer>
      {dlg?.kind === "pause" && <PauseLive sub={of} pct={pct} onDone={done} onOpenChange={openChange} />}
      {dlg?.kind === "refill" && <RefillLive sub={x} onDone={done} onStale={reload} onOpenChange={openChange} />}
      {dlg?.kind === "items" && <ItemsLive sub={x} onDone={done} onStale={reload} onOpenChange={openChange} />}
      {dlg?.kind === "change" && <ChangePlanLive sub={of} plans={dlg.plans} onDone={done} onStale={reload} onOpenChange={openChange} />}
      {dlg?.kind === "end" && <EndSubscriptionLive sub={of} onDone={done} onOpenChange={openChange} />}
    </>
  )
}

/** The refills made so far, the newest first: ten, then Show more. */
function PastRefills({ id, first, total: firstTotal }: { id: number; first: ApiSubscriptionRefill[]; total: number }) {
  const t = useTranslations("sales.sub")
  const ta = useTranslations("sales.actions")
  const ts = useTranslations("sales.status.order")
  const tv = useTranslations("sales.counter.live")
  const { named, branch, money } = useSalesLive()
  const day = useSubDay()
  const [rows, setRows] = React.useState(first)
  const [total, setTotal] = React.useState(firstTotal)
  const [page, setPage] = React.useState(1)
  const [adding, setAdding] = React.useState(false)
  const ctl = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => ctl.current?.abort(), [])

  const showMore = async () => {
    if (adding) return
    const c = new AbortController()
    ctl.current = c
    setAdding(true)
    try {
      const res = await listSubscriptionRefills(id, page + 1, c.signal)
      if (c.signal.aborted) return
      const have = new Set(rows.map((r) => r.no))
      setRows([...rows, ...res.data.filter((r) => !have.has(r.no))])
      setTotal(res.meta.total)
      setPage(res.meta.page)
      setAdding(false)
    } catch {
      if (c.signal.aborted) return
      setAdding(false)
      toast.error(t("live.moreFailed"), { description: tv("retryText"), retry: () => void showMore() })
    }
  }
  const how = (h: ApiSubscriptionRefill) => (h.status === "delivered" ? t("delivered") : h.status === "picked_up" ? t("pickedUp", { branch }) : ts(ORDER_STATUS[h.status]))

  return (
    <Card title={t("past")}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noPast")}</p>
      ) : (
        <ul className="flex flex-col">
          {rows.map((h) => (
            <li key={h.no} className="border-b last:border-b-0">
              <Link href={orderHref(h.no)} className="flex items-center gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{t("pastLine", { date: day(riyadhToday(new Date(h.at))), how: how(h) })}</span>
                  <span className="text-xs text-muted-foreground">
                    <CodeLine code={h.no}>{h.insurer ? t("afterInsurer", { amount: money(h.amount), insurer: named(h.insurer) }) : money(h.amount)}</CodeLine>
                  </span>
                </div>
                <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rows.length < total && (
        <footer className="flex items-center gap-3">
          <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
            {t("live.showing", { n: num(rows.length), total: num(total) })}
          </span>
          <Button variant="outline" size="sm" onClick={() => void showMore()} loading={adding}>
            {ta("showMore")}
          </Button>
        </footer>
      )}
    </Card>
  )
}
