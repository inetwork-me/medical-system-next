"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { listSalePlans, listSubscribers, type ApiSalePlan, type ApiSubscriber, type ApiSubscriberFilter, type ApiSubscribers, type ApiSubscriberStatus } from "@/lib/api"
import { can, holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import type { SubStatus } from "./data"
import { subHref } from "./frame"
import { SalesFrameLive, useSalesLive } from "./live"
import { Card, IconTile, MobileList, MobileRow, SubStatusBadge, Table, TD, num } from "./parts"
import { usePlanPriceLive, useSubDay } from "./subscription-text-live"

/** The dialogs, loaded when they are opened. */
const PlanLive = dynamic(() => import("./plan-dialogs-live").then((m) => m.PlanLive), { ssr: false })
const EndPlanLive = dynamic(() => import("./plan-dialogs-live").then((m) => m.EndPlanLive), { ssr: false })
const DeletePlanLive = dynamic(() => import("./plan-dialogs-live").then((m) => m.DeletePlanLive), { ssr: false })
const AddSubscriberLive = dynamic(() => import("./subscriber-add-live").then((m) => m.AddSubscriberLive), { ssr: false })
const ChangePlanLive = dynamic(() => import("./subscriber-dialogs-live").then((m) => m.ChangePlanLive), { ssr: false })
const PauseLive = dynamic(() => import("./subscriber-dialogs-live").then((m) => m.PauseLive), { ssr: false })
const EndSubscriptionLive = dynamic(() => import("./subscriber-dialogs-live").then((m) => m.EndSubscriptionLive), { ssr: false })

const FILTERS: ApiSubscriberFilter[] = ["all", "week", "failed", "paused"]
/** The API searches from this many characters. */
const MIN_SEARCH = 2
const SEARCH_WAIT = 150
const SKELETON_ROWS = 6
const COLS = [undefined, "w-[13%]", "w-[15%]", "w-[15%]", "w-[114px]"]

export const SUB_STATUS: Record<ApiSubscriberStatus, SubStatus> = { active: "active", paused: "paused", payment_due: "paymentFailed", ended: "ended" }
const filterOf = (v: string | null): ApiSubscriberFilter => FILTERS.find((f) => f === v) ?? "all"

function usePlanList() {
  const [plans, setPlans] = React.useState<ApiSalePlan[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    listSalePlans(c.signal).then(
      ({ data }) => {
        if (c.signal.aborted) return
        setPlans(data)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [tick])
  return { plans, failed, reload: () => setTick((n) => n + 1) }
}

/** Page 1 of the subscribers, then "Show more" appends the next page without repeats. A newer request cancels the older one. */
function useSubscriberPages(q: string, filter: ApiSubscriberFilter, on: boolean) {
  const [rows, setRows] = React.useState<ApiSubscriber[]>([])
  const [meta, setMeta] = React.useState<ApiSubscribers["meta"] | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [adding, setAdding] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    if (!on) return
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    listSubscribers({ q: q || undefined, filter, page: 1 }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows(res.data)
        setMeta(res.meta)
        setAdding(false)
        setPhase("ready")
      },
      () => {
        if (c.signal.aborted) return
        setAdding(false)
        setPhase("error")
      }
    )
    return () => {
      ctl.current?.abort()
      c.abort()
    }
  }, [q, filter, on, tick])

  const showMore = async (onFail: () => void) => {
    if (adding || !meta || meta.page >= meta.last_page) return
    const c = new AbortController()
    ctl.current = c
    setAdding(true)
    try {
      const res = await listSubscribers({ q: q || undefined, filter, page: meta.page + 1 }, c.signal)
      if (c.signal.aborted) return
      const have = new Set(rows.map((r) => r.id))
      setRows([...rows, ...res.data.filter((r) => !have.has(r.id))])
      setMeta(res.meta)
      setAdding(false)
    } catch {
      if (c.signal.aborted) return
      setAdding(false)
      onFail()
    }
  }
  return {
    rows,
    meta,
    phase,
    adding,
    showMore,
    /** Reads page 1 again; the rows stay until the answer is there. */
    refresh: () => setTick((n) => n + 1),
    retry: () => {
      setPhase("loading")
      setTick((n) => n + 1)
    },
  }
}

type PlanDlg = { kind: "new" } | { kind: "edit" | "end" | "delete"; plan: ApiSalePlan }
type SubDlg = { kind: "add" } | { kind: "change" | "pause" | "end"; sub: ApiSubscriber }

/** Sales · Subscriptions on the API: the plans of the hospital group and the subscribers of the branch, the next renewal first. */
export function SalesSubscriptionsLive() {
  const t = useTranslations("sales.subs")
  const ta = useTranslations("sales.actions")
  const list = usePlanList()
  const params = useSearchParams()
  const seesPatients = can("patients", "view")
  const canSubs = holdsPermission("sales.subscriptions.create")
  const [text, setText] = React.useState("")
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<ApiSubscriberFilter>(() => filterOf(params.get("filter")))
  const subs = useSubscriberPages(q, filter, seesPatients)
  const [planDlg, setPlanDlg] = React.useState<PlanDlg | null>(null)
  const [subDlg, setSubDlg] = React.useState<SubDlg | null>(null)

  React.useEffect(() => {
    const typed = text.trim()
    const timer = window.setTimeout(() => setQ(typed.length < MIN_SEARCH ? "" : typed), SEARCH_WAIT)
    return () => window.clearTimeout(timer)
  }, [text])

  /** Something changed here or on another screen: both lists are read again. */
  const refresh = () => {
    list.reload()
    subs.refresh()
  }
  const close = () => {
    setPlanDlg(null)
    setSubDlg(null)
  }
  const done = () => {
    close()
    refresh()
  }
  const plans = list.plans ?? []
  const openChange = (o: boolean) => !o && close()

  return (
    <SalesFrameLive>
      <section className="flex flex-col gap-3">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-lg font-semibold text-foreground">{t("plans")}</h2>
            {list.plans ? <p className="text-xs text-muted-foreground">{t("plansSub", { n: num(plans.reduce((n, p) => n + p.active, 0)) })}</p> : !list.failed && <Skeleton className="h-4 w-36" />}
          </div>
          {holdsPermission("sales.plans.create") && (
            <Button variant="outline" size="sm" onClick={() => setPlanDlg({ kind: "new" })}>
              <Icon name="add" size={16} />
              {ta("newPlan")}
            </Button>
          )}
        </header>
        {list.plans ? (
          plans.length ? (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 xl:gap-4">
              {plans.map((p) => (
                <PlanCard key={p.id} plan={p} onAction={(kind) => setPlanDlg({ kind, plan: p })} />
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border bg-card py-8 text-center text-sm text-muted-foreground">{t("noPlans")}</p>
          )
        ) : list.failed ? (
          <div className="rounded-xl border bg-card">
            <Failed text={t("live.plansFailed")} onRetry={list.reload} />
          </div>
        ) : (
          <div aria-hidden className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        )}
      </section>
      <Subscribers
        subs={subs}
        text={text}
        setText={setText}
        filter={filter}
        setFilter={setFilter}
        seesPatients={seesPatients}
        // Adding needs the plans, the patients and the permission.
        onAdd={canSubs && seesPatients ? () => setSubDlg({ kind: "add" }) : undefined}
        addOff={!list.plans}
        onAction={canSubs ? (kind, sub) => setSubDlg({ kind, sub }) : undefined}
      />
      {planDlg?.kind === "new" && <PlanLive onDone={done} onOpenChange={openChange} />}
      {planDlg?.kind === "edit" && <PlanLive plan={planDlg.plan} onDone={done} onOpenChange={openChange} />}
      {planDlg?.kind === "end" && <EndPlanLive plan={planDlg.plan} others={plans.filter((p) => p.id !== planDlg.plan.id && p.open)} onDone={done} onStale={refresh} onOpenChange={openChange} />}
      {planDlg?.kind === "delete" && <DeletePlanLive plan={planDlg.plan} onDone={done} onStale={refresh} onOpenChange={openChange} />}
      {subDlg?.kind === "add" && <AddSubscriberLive plans={plans.filter((p) => p.open)} onDone={done} onStale={refresh} onOpenChange={openChange} />}
      {subDlg?.kind === "change" && <ChangePlanLive sub={subDlg.sub} plans={plans.filter((p) => p.open && p.id !== subDlg.sub.plan.id)} onDone={done} onStale={refresh} onOpenChange={openChange} />}
      {subDlg?.kind === "pause" && <PauseLive sub={subDlg.sub} pct={plans.find((p) => p.id === subDlg.sub.plan.id)?.discount_pct ?? 0} onDone={done} onOpenChange={openChange} />}
      {subDlg?.kind === "end" && <EndSubscriptionLive sub={subDlg.sub} onDone={done} onOpenChange={openChange} />}
    </SalesFrameLive>
  )
}

function PlanCard({ plan, onAction }: { plan: ApiSalePlan; onAction: (kind: "edit" | "end" | "delete") => void }) {
  const t = useTranslations("sales.subs")
  const tm = useTranslations("sales.manage")
  const price = usePlanPriceLive()
  const { named } = useSalesLive()
  return (
    <li className="flex h-full flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex items-start gap-2">
        <IconTile icon="repeat" />
        <span className="flex-1" />
        <span className={cn("mt-1.5 inline-flex h-5 shrink-0 items-center rounded-sm px-2 text-xs font-medium whitespace-nowrap", plan.active ? "bg-success-soft text-success-soft-foreground" : "bg-secondary text-muted-foreground")}>{t("active", { n: num(plan.active) })}</span>
        {can("sales", "edit") && (
          <ActionMenu
            title={named(plan)}
            width="w-55"
            trigger={
              <Button variant="outline" size="icon" className="size-8 shrink-0" aria-label={tm("planMenu")}>
                <Icon name="more" size={18} />
              </Button>
            }
            groups={[
              [
                { key: "edit", icon: "edit-2", label: tm("editPlan"), onSelect: () => onAction("edit") },
                plan.used
                  ? { key: "end", icon: "close-circle", label: tm("endPlan"), onSelect: () => onAction("end"), destructive: true }
                  : { key: "delete", icon: "trash", label: tm("deletePlan"), onSelect: () => onAction("delete"), destructive: true },
              ],
            ]}
          />
        )}
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium break-words text-foreground">{named(plan)}</span>
        {plan.about && <span className="text-xs text-muted-foreground">{plan.about}</span>}
      </div>
      <span className="mt-auto text-sm text-primary">{price(plan)}</span>
    </li>
  )
}

/** The subscribers: search, the four lists, the table (rows on phones) and Show more. */
function Subscribers({
  subs,
  text,
  setText,
  filter,
  setFilter,
  seesPatients,
  onAdd,
  addOff,
  onAction,
}: {
  subs: ReturnType<typeof useSubscriberPages>
  text: string
  setText: (v: string) => void
  filter: ApiSubscriberFilter
  setFilter: (v: ApiSubscriberFilter) => void
  seesPatients: boolean
  onAdd?: () => void
  addOff: boolean
  onAction?: (kind: "change" | "pause" | "end", sub: ApiSubscriber) => void
}) {
  const t = useTranslations("sales.subs")
  const ts = useTranslations("sales")
  const ta = useTranslations("sales.actions")
  const tm = useTranslations("sales.manage")
  const tv = useTranslations("sales.counter.live")
  const { named, branch } = useSalesLive()
  const day = useSubDay()
  const { rows, meta, phase } = subs
  const loading = phase === "loading"
  const detail = (x: ApiSubscriber) => (x.items ? `${named(x.plan)} · ${ts(x.medicines ? "medicines" : "items", { n: x.items })}` : named(x.plan))
  const nextText = (x: ApiSubscriber) => (x.status === "ended" ? tm("endedOn", { date: day(x.end_on ?? x.next_on) }) : x.status === "paused" ? (x.resume_on ? t("pausedTill", { date: day(x.resume_on) }) : t("pausedNoEnd")) : day(x.next_on, true))
  const howText = (x: ApiSubscriber) => (x.how === "delivery" ? t("delivery") : t("pickup", { branch }))
  const showMore = () => void subs.showMore(() => toast.error(t("live.moreFailed"), { description: tv("retryText"), retry: showMore }))
  const menu = (x: ApiSubscriber): ActionItem[] => [
    { key: "open", icon: "export", label: ta("open"), href: subHref(String(x.id)) },
    ...(onAction && x.status !== "ended"
      ? [
          { key: "change", icon: "arrow-swap-horizontal" as const, label: tm("changePlan"), onSelect: () => onAction("change", x) },
          ...(x.status !== "paused" ? [{ key: "pause", icon: "timer-1" as const, label: tm("pause"), onSelect: () => onAction("pause", x) }] : []),
          { key: "end", icon: "close-circle" as const, label: tm("endSubscription"), destructive: true, onSelect: () => onAction("end", x) },
        ]
      : []),
  ]
  return (
    <div data-flow="sl-subs">
      <Card
        title={t("subscribers")}
        action={
          onAdd && (
            <Button data-flow="sl-add-sub" variant="outline" size="sm" disabled={addOff} onClick={onAdd}>
              <Icon name="add" size={16} />
              {tm("addSubscriber")}
            </Button>
          )
        }
      >
        {!seesPatients ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("live.noAccess")}</p>
        ) : (
          <>
            <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
              <Input type="search" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-60" />
              <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:-mx-1 md:px-1 xl:ms-auto">
                <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("subscribers")} className="w-max *:h-6 *:shrink-0 *:whitespace-nowrap" options={FILTERS.map((f) => ({ value: f, label: t(f, { n: meta ? num(meta.counts[f]) : "—" }) }))} />
              </div>
            </div>
            {phase === "error" ? (
              <Failed text={t("live.failed")} onRetry={subs.retry} />
            ) : !loading && rows.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
            ) : (
              <>
                <Table head={[t("subscriber"), t("next"), t("how"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={COLS}>
                  {loading
                    ? Array.from({ length: SKELETON_ROWS }, (_, i) => (
                        <tr key={i}>
                          {COLS.map((_, k) => (
                            <td key={k} className={TD}>
                              <Skeleton className={cn("h-5", k === 0 ? "w-3/5" : "w-4/5")} />
                            </td>
                          ))}
                        </tr>
                      ))
                    : rows.map((x) => (
                        <tr key={x.id}>
                          <td className={TD}>
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-sm text-foreground">{named(x.patient)}</span>
                              <span className="truncate text-xs text-muted-foreground">{detail(x)}</span>
                            </div>
                          </td>
                          <td className={cn(TD, "truncate text-foreground")}>{nextText(x)}</td>
                          <td className={cn(TD, "truncate text-muted-foreground")}>{howText(x)}</td>
                          <td className={TD}>
                            <SubStatusBadge status={SUB_STATUS[x.status]} />
                          </td>
                          <td className={cn(TD, "text-end")}>
                            <div className="flex items-center justify-end gap-1.5">
                              <Button variant="outline" size="sm" asChild>
                                <Link href={subHref(String(x.id))}>{ta("open")}</Link>
                              </Button>
                              <ActionMenu
                                title={named(x.patient)}
                                width="w-55"
                                trigger={
                                  <Button variant="outline" size="icon" className="size-8" aria-label={tm("more")}>
                                    <Icon name="more" size={18} />
                                  </Button>
                                }
                                groups={[menu(x)]}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                </Table>
                {loading ? (
                  <div className="flex flex-col gap-2 xl:hidden" aria-hidden>
                    {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                      <Skeleton key={i} className="h-16 rounded-lg" />
                    ))}
                  </div>
                ) : (
                  <>
                    <MobileList>
                      {rows.map((x) => (
                        <MobileRow key={x.id} icon="repeat" title={named(x.patient)} sub={`${detail(x)} · ${nextText(x)}`} badge={<SubStatusBadge status={SUB_STATUS[x.status]} />} href={subHref(String(x.id))} label={named(x.patient)} />
                      ))}
                    </MobileList>
                    {meta && (
                      <div className="flex flex-col items-center gap-3">
                        <p className="text-xs text-muted-foreground" aria-live="polite">
                          {tv("showing", { n: num(rows.length), total: num(meta.total) })}
                        </p>
                        {meta.page < meta.last_page && (
                          <Button variant="outline" size="sm" loading={subs.adding} onClick={showMore}>
                            {ta("showMore")}
                          </Button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
      </Card>
    </div>
  )
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  const t = useTranslations("sales.counter.live")
  return (
    <EmptyState
      icon="danger"
      title={text}
      description={t("retryText")}
      className="py-10"
      actions={
        <Button variant="outline" onClick={onRetry}>
          {t("retry")}
        </Button>
      }
    />
  )
}
