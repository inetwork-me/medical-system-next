"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { withDelta } from "@/modules/stock/rules"
import { HOME_BRANCH, SALES_TODAY, SUBSCRIBERS, SUBSCRIPTIONS, type Plan, type Subscription } from "./data"
import { addDays, daysBetween, tierOf } from "./rules"
import { isLive, resumeSub, retryPayment, skipMonth, useCustomers, usePlans, useSubscriberCounts, useSubscription, useSubscriptions } from "./store"
import { ItemsDialog, PauseDialog, PlanDialog, RefillDialog } from "./dialogs"
import { ActiveChip, AddSubscriberDialog, ChangePlanDialog, DeletePlanDialog, EndPlanDialog, EndSubscriptionDialog, PlanMenu } from "./manage"
import { MobilePageBar, SUBS_HREF, SalesFrame, orderHref, salesCan, subHref } from "./frame"
import { Bar, Card, CodeLine, IconTile, KvRows, MobileList, MobileRow, Note, SubStatusBadge, Table, TD, ltr, num, useSalesText } from "./parts"

type Filter = "all" | "week" | "failed" | "paused"
const FILTERS: Filter[] = ["all", "week", "failed", "paused"]
const inWeek = (x: Subscription) => x.status !== "paused" && x.status !== "ended" && daysBetween(SALES_TODAY, x.next) >= 0 && daysBetween(SALES_TODAY, x.next) <= 7

function usePlanPrice() {
  const t = useTranslations("sales.subs")
  const { money } = useSalesText()
  return (p: Plan) => (p.price === null ? t("free", { pct: p.itemDiscount }) : p.repeats === "year" ? t("perYear", { amount: money(p.price, { whole: true }) }) : t("perMonth", { amount: money(p.price, { whole: true }) }))
}

/* ================================================================== Tab */

/** Subscriptions: plan cards (New plan) and the subscribers list (All · Renew this week · Payment failed · Paused). */
export function SubscriptionsTab() {
  const t = useTranslations("sales.subs")
  const ta = useTranslations("sales.actions")
  const tm = useTranslations("sales.manage")
  const { b, branch, date, relDay, customer } = useSalesText()
  const plans = usePlans()
  const subs = useSubscriptions()
  const price = usePlanPrice()
  const params = useSearchParams()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>((params.get("filter") as Filter) || "all")
  const [planning, setPlanning] = React.useState(false)
  const [planDlg, setPlanDlg] = React.useState<{ kind: "edit" | "end" | "delete"; plan: Plan } | null>(null)
  const [subDlg, setSubDlg] = React.useState<{ kind: "add" | "change" | "pause" | "end"; sub?: Subscription } | null>(null)
  const subCounts = useSubscriberCounts()
  const count = (f: (x: Subscription) => boolean, base: number) => withDelta(base, subs.filter(f).length, SUBSCRIPTIONS.filter(f).length)
  const counts = {
    all: count(isLive, SUBSCRIBERS.all),
    week: count(inWeek, SUBSCRIBERS.renewWeek),
    failed: count((x) => x.status === "paymentFailed", SUBSCRIBERS.failed),
    paused: count((x) => x.status === "paused", SUBSCRIBERS.paused),
  }
  const query = q.trim().toLowerCase()
  const nameOf = (x: Subscription) => customer(x.customerId)?.name
  const rows = subs.filter((x) => {
    const n = nameOf(x)
    if (query && !(n && (n.en.toLowerCase().includes(query) || n.ar.includes(q.trim())))) return false
    if (filter === "week") return inWeek(x)
    if (filter === "failed") return x.status === "paymentFailed"
    if (filter === "paused") return x.status === "paused"
    return true
  })
  const planOf = (x: Subscription) => plans.find((p) => p.id === x.planId)
  const detail = (x: Subscription) => {
    const p = planOf(x)
    if (!p) return b(x.detail)
    return x.planId === "diabetes" ? b(p.name) : `${b(p.short ?? p.name)} · ${b(x.detail)}`
  }
  const nextText = (x: Subscription) => (x.status === "ended" ? tm("endedOn", { date: date(x.endedAt ?? SALES_TODAY) }) : x.status === "paused" ? (x.pausedTill ? t("pausedTill", { date: date(x.pausedTill) }) : t("pausedNoEnd")) : relDay(x.next))
  const howText = (x: Subscription) => (x.how === "delivery" ? t("delivery") : x.how === "pickup" ? t("pickup", { branch: branch(x.pickupBranch ?? HOME_BRANCH) }) : "—")
  const shown = plans.filter((p) => p.status !== "ended")
  const totalActive = shown.reduce((n, p) => n + (subCounts[p.id] ?? 0), 0)
  const canPlans = salesCan("edit")
  const canSubs = salesCan("create")
  const subMenu = (x: Subscription): ActionItem[] => [
    { key: "open", icon: "export", label: ta("open"), href: subHref(x.id) },
    ...(isLive(x) && canSubs
      ? [
          { key: "change", icon: "arrow-swap-horizontal" as const, label: tm("changePlan"), onSelect: () => setSubDlg({ kind: "change", sub: x }) },
          ...(x.status !== "paused" ? [{ key: "pause", icon: "timer-1" as const, label: tm("pause"), onSelect: () => setSubDlg({ kind: "pause", sub: x }) }] : []),
          { key: "end", icon: "close-circle" as const, label: tm("endSubscription"), destructive: true, onSelect: () => setSubDlg({ kind: "end", sub: x }) },
        ]
      : []),
  ]
  return (
    <SalesFrame>
      <section className="flex flex-col gap-3">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-lg font-semibold text-foreground">{t("plans")}</h2>
            <p className="text-xs text-muted-foreground">{t("plansSub", { n: num(totalActive) })}</p>
          </div>
          {salesCan("create") && (
            <Button data-flow="sl-new-plan" variant="outline" size="sm" onClick={() => setPlanning(true)}>
              <Icon name="add" size={16} />
              {ta("newPlan")}
            </Button>
          )}
        </header>
        <ul data-flow="sl-plans" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 xl:gap-4">
          {shown.map((p) => (
            <li key={p.id} className="flex h-full flex-col gap-3 rounded-xl border bg-card p-4">
              <div className="flex items-start gap-2">
                <IconTile icon={p.icon} />
                <span className="flex-1" />
                <ActiveChip n={subCounts[p.id] ?? 0} className="mt-1.5" />
                {canPlans && (
                  <PlanMenu
                    plan={p}
                    subscribers={subCounts[p.id] ?? 0}
                    onEdit={() => setPlanDlg({ kind: "edit", plan: p })}
                    onEnd={() => setPlanDlg({ kind: "end", plan: p })}
                    onDelete={() => setPlanDlg({ kind: "delete", plan: p })}
                  />
                )}
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium text-foreground">{b(p.name)}</span>
                <span className="text-xs text-muted-foreground">{b(p.about)}</span>
              </div>
              <span className="mt-auto text-sm text-primary">{price(p)}</span>
            </li>
          ))}
        </ul>
      </section>
      <div data-flow="sl-subs">
      <Card
        title={t("subscribers")}
        action={
          canSubs && (
            <Button data-flow="sl-add-sub" variant="outline" size="sm" onClick={() => setSubDlg({ kind: "add" })}>
              <Icon name="add" size={16} />
              {tm("addSubscriber")}
            </Button>
          )
        }
      >
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-60" />
          {/* Chips size to their labels and scroll sideways on phones (they overlapped at 390). */}
          <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:-mx-1 md:px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("subscribers")} className="w-max *:h-6 *:shrink-0 *:whitespace-nowrap" options={FILTERS.map((f) => ({ value: f, label: t(f, { n: num(counts[f]) }) }))} />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table head={[t("subscriber"), t("next"), t("how"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={[undefined, "w-[13%]", "w-[15%]", "w-[15%]", "w-[114px]"]}>
              {rows.map((x) => (
                <tr key={x.id}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-foreground">{nameOf(x) ? b(nameOf(x)!) : x.customerId}</span>
                      <span className="truncate text-xs text-muted-foreground">{detail(x)}</span>
                    </div>
                  </td>
                  <td className={cn(TD, "truncate text-foreground")}>{nextText(x)}</td>
                  <td className={cn(TD, "truncate text-muted-foreground")}>{howText(x)}</td>
                  <td className={TD}>
                    <SubStatusBadge status={x.status} />
                  </td>
                  <td className={cn(TD, "text-end")}>
                    <div className="flex items-center justify-end gap-1.5">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={subHref(x.id)}>{ta("open")}</Link>
                      </Button>
                      <ActionMenu
                        title={nameOf(x) ? b(nameOf(x)!) : x.id}
                        width="w-55"
                        trigger={
                          <Button variant="outline" size="icon" className="size-8" aria-label={tm("more")}>
                            <Icon name="more" size={18} />
                          </Button>
                        }
                        groups={[subMenu(x)]}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
            <MobileList>
              {rows.map((x) => (
                <MobileRow key={x.id} icon="repeat" title={nameOf(x) ? b(nameOf(x)!) : x.customerId} sub={`${detail(x)} · ${nextText(x)}`} badge={<SubStatusBadge status={x.status} />} href={subHref(x.id)} label={nameOf(x) ? b(nameOf(x)!) : x.id} />
              ))}
            </MobileList>
          </>
        )}
      </Card>
      </div>
      {planning && <PlanDialog onOpenChange={setPlanning} />}
      {planDlg?.kind === "edit" && <PlanDialog plan={planDlg.plan} subscribers={subCounts[planDlg.plan.id] ?? 0} onOpenChange={(o) => !o && setPlanDlg(null)} />}
      {planDlg?.kind === "end" && <EndPlanDialog plan={planDlg.plan} subscribers={subCounts[planDlg.plan.id] ?? 0} onOpenChange={(o) => !o && setPlanDlg(null)} />}
      {planDlg?.kind === "delete" && <DeletePlanDialog plan={planDlg.plan} onOpenChange={(o) => !o && setPlanDlg(null)} />}
      {subDlg?.kind === "add" && <AddSubscriberDialog onOpenChange={(o) => !o && setSubDlg(null)} />}
      {subDlg?.sub && subDlg.kind === "change" && <ChangePlanDialog sub={subDlg.sub} customer={customer(subDlg.sub.customerId)} onOpenChange={(o) => !o && setSubDlg(null)} />}
      {subDlg?.sub && subDlg.kind === "end" && <EndSubscriptionDialog sub={subDlg.sub} customer={customer(subDlg.sub.customerId)} onOpenChange={(o) => !o && setSubDlg(null)} />}
      {subDlg?.sub && subDlg.kind === "pause" && (
        <PauseDialog
          sub={subDlg.sub}
          customer={customer(subDlg.sub.customerId)}
          planName={b(planOf(subDlg.sub)?.name ?? subDlg.sub.detail)}
          pct={planOf(subDlg.sub)?.itemDiscount ?? 0}
          onOpenChange={(o) => !o && setSubDlg(null)}
        />
      )}
    </SalesFrame>
  )
}

/* ================================================================== Subscription page */

/** Subscription · Fahad Al-Dosari: next refill (prescription refills left), Skip · Pause · Change items, past refills | plan terms, points. */
export function SubscriptionPage() {
  const t = useTranslations("sales.sub")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const tier = useTranslations("sales.tier")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.sales")
  const { b, money, branch, date, weekday, monthYear, month, customer, medName } = useSalesText()
  const id = useSearchParams().get("id") ?? ""
  const x = useSubscription(id)
  const plans = usePlans()
  useCustomers()
  const [dlg, setDlg] = React.useState<"pause" | "refill" | "items" | "change" | "end" | null>(null)
  const tm = useTranslations("sales.manage")
  const close = (o: boolean) => !o && setDlg(null)
  const crumbs = [
    { label: tn("sales"), href: "/sales" },
    { label: tp("subscriptions"), href: SUBS_HREF },
  ]
  if (!x) {
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={SUBS_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="repeat"
              title={t("notFound")}
              description={t("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={SUBS_HREF}>{t("back")}</Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  const c = customer(x.customerId)
  const sex = c?.sex ?? "other"
  const plan = plans.find((p) => p.id === x.planId)
  const pct = plan?.itemDiscount ?? 0
  const name = c ? b(c.name) : x.customerId
  const canAct = salesCan("create")
  const paused = x.status === "paused"
  const ended = x.status === "ended"
  const ships = x.items.length > 0
  const tr = tierOf(c?.points ?? 0)
  const skip = () => {
    const next = skipMonth(x.id)
    if (next) toast.success(tt("skipped", { month: month(x.next) }), { description: tt("skippedText", { date: date(next) }) })
  }
  const resume = () => {
    resumeSub(x.id)
    toast.success(tt("resumed"), { description: tt("resumedText", { date: date(x.next < SALES_TODAY ? addDays(SALES_TODAY, 1) : x.next) }) })
  }
  const link = () => {
    retryPayment(x.id)
    toast.success(tt("linkSent"), { description: tt("linkSentText", { name: c ? b(c.short) : name }) })
  }
  const live = canAct && !ended
  const menu = [
    live && ships && !paused && { key: "refill", icon: "repeat" as const, label: ta("refillNow"), onSelect: () => setDlg("refill") },
    live && ships && !paused && { key: "skip", icon: "calendar-2" as const, label: ta("skip"), onSelect: skip },
    live && !paused && { key: "pause", icon: "timer-1" as const, label: ta("pause"), onSelect: () => setDlg("pause") },
    live && paused && { key: "resume", icon: "repeat" as const, label: ta("resume2"), onSelect: resume },
    live && { key: "change", icon: "arrow-swap-horizontal" as const, label: tm("changePlan"), onSelect: () => setDlg("change") },
    live && { key: "end", icon: "close-circle" as const, label: tm("endSubscription"), destructive: true, onSelect: () => setDlg("end") },
  ]
    .filter((v): v is Exclude<typeof v, false> => !!v)
    .map((m) => ({ ...m, flow: `sl-sub-${m.key}` }))
  // Desktop header ⋯: the same actions as the subscribers menu, without Open.
  const headerMenu = menu.filter((m) => m.key === "change" || m.key === "end" || (m.key === "pause" && !paused))
  return (
    <>
      <PageTitle title={name} crumbs={crumbs} back={SUBS_HREF} />
      <MobilePageBar back={SUBS_HREF} title={name} items={menu} />
      <PageContainer>
        {ended && <Note tone="warning">{tm("endedOn", { date: date(x.endedAt ?? SALES_TODAY) })}</Note>}
        {live && (
          <PageHeader
            className="max-md:hidden"
            actions={
              paused ? (
                <>
                  <ActionMenu
                    title={name}
                    width="w-55"
                    trigger={
                      <Button variant="outline" size="icon" aria-label={tm("more")}>
                        <Icon name="more" size={18} />
                      </Button>
                    }
                    groups={[headerMenu]}
                  />
                  <Button data-flow="sl-sub-resume" onClick={resume}>
                    {ta("resume2")}
                  </Button>
                </>
              ) : (
                <>
                  <ActionMenu
                    title={name}
                    width="w-55"
                    trigger={
                      <Button variant="outline" size="icon" aria-label={tm("more")}>
                        <Icon name="more" size={18} />
                      </Button>
                    }
                    groups={[headerMenu.filter((m) => m.key !== "pause")]}
                  />
                  <Button data-flow="sl-sub-pause" variant="outline" onClick={() => setDlg("pause")}>
                    {ta("pause")}
                  </Button>
                  {ships && (
                    <Button data-flow="sl-sub-refill" onClick={() => setDlg("refill")}>
                      {ta("refillNow")}
                    </Button>
                  )}
                </>
              )
            }
          />
        )}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {x.status === "paymentFailed" && (
              <div className="flex flex-col gap-2">
                <div data-flow="sl-sub-failed">
                  <Note tone="destructive">{t("failedNote")}</Note>
                </div>
                {canAct && isModuleEnabled("messages") && (
                  <Button data-flow="sl-sub-link" variant="outline" className="self-start" onClick={link}>
                    <Icon name="send-2" size={18} />
                    {ta("paymentLink")}
                  </Button>
                )}
              </div>
            )}
            <Card
              flow="sl-sub-next"
              title={ships ? t("nextRefill", { date: weekday(x.next) }) : b(plan?.name ?? x.detail)}
              description={ships ? (x.how === "pickup" ? t("preparedPickup", { branch: branch(x.pickupBranch ?? HOME_BRANCH) }) : t("prepared")) : undefined}
            >
              {ships ? (
                <ul className="flex flex-col">
                  {x.items.map((it, i) => (
                    <li key={i} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                      <IconTile icon={it.productId && x.rx ? "drop" : "box"} />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm text-foreground">{it.productId ? medName(it.productId) : it.name ? b(it.name) : ""}</span>
                        {it.dose && <span className="text-xs text-muted-foreground">{b(it.dose)}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <Note>{t("noItems")}</Note>
              )}
              {x.rx &&
                (x.rx.refillsLeft > 0 ? (
                  <Note>{t("rxNote", { sex, rx: ltr(x.rx.id), n: x.rx.refillsLeft, doctor: b(x.rx.doctor) })}</Note>
                ) : (
                  <Note tone="warning">{t("rxNone", { sex, rx: ltr(x.rx.id), doctor: b(x.rx.doctor) })}</Note>
                ))}
              {paused && <Note tone="warning">{x.pausedTill ? t("pausedNote", { sex, date: date(x.pausedTill) }) : t("pausedNoEndNote")}</Note>}
              {/* Phones: Refill now sits with the card's actions (desktop has it in the page header). */}
              {live && ships && !paused && (
                <Button data-flow="sl-sub-refill" className="md:hidden" onClick={() => setDlg("refill")}>
                  {ta("refillNow")}
                </Button>
              )}
              {live && ships && !paused && (
                <div className="grid gap-2 sm:grid-cols-3">
                  <Button data-flow="sl-sub-skip" variant="outline" onClick={skip}>
                    {ta("skip")}
                  </Button>
                  <Button data-flow="sl-sub-pause" variant="outline" onClick={() => setDlg("pause")}>
                    {ta("pause")}
                  </Button>
                  <Button data-flow="sl-sub-items" variant="outline" onClick={() => setDlg("items")}>
                    {ta("changeItems")}
                  </Button>
                </div>
              )}
            </Card>
            <Card title={t("past")}>
              <ul className="flex flex-col">
                {x.history.map((h) => (
                  <li key={h.order} className="border-b last:border-b-0">
                    <Link href={orderHref(h.order)} className="flex items-center gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm text-foreground">{t("pastLine", { date: date(h.date), how: h.how === "delivered" ? t("delivered") : t("pickedUp", { branch: branch(h.branch ?? HOME_BRANCH) }) })}</span>
                        <span className="text-xs text-muted-foreground">
                          <CodeLine code={h.order}>{h.afterInsurer && x.afterInsurer ? t("afterInsurer", { amount: money(h.amount), insurer: b(x.afterInsurer) }) : money(h.amount)}</CodeLine>
                        </span>
                      </div>
                      <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card flow="sl-sub-plan" title={plan ? b(plan.name) : b(x.detail)} description={t("since", { date: monthYear(x.since), n: x.refills })}>
              <KvRows
                rows={[
                  [plan?.repeats === "year" ? t("eachYear") : t("eachMonth"), x.afterInsurer ? t("afterInsurer", { amount: money(x.eachMonth), insurer: b(x.afterInsurer) }) : money(x.eachMonth)],
                  ...(pct ? [[t("discount"), plan?.freeDelivery ? t("discountText", { pct }) : t("discountOnly", { pct }), "success"] as [string, string, "success"]] : []),
                  [t("paysWith"), b(x.paysWith)],
                  ...(plan?.reminder ? [[t("reminder"), t("reminderText")] as [string, string]] : []),
                ]}
              />
            </Card>
            <Card title={t("points")}>
              <span className="text-2xl font-semibold tabular-nums text-foreground">{num(c?.points ?? 0)}</span>
              <span className="text-xs text-muted-foreground">{tr.next ? t("tierLine", { tier: tier(tr.tier), n: num(tr.toNext), next: tier(tr.next) }) : t("tierTop", { tier: tier(tr.tier) })}</span>
              <Bar value={tr.progress} tone="warning" label={t("points")} />
            </Card>
          </div>
        </div>
      </PageContainer>
      {dlg === "pause" && <PauseDialog sub={x} customer={c} planName={plan ? b(plan.name) : ""} pct={pct} onOpenChange={close} />}
      {dlg === "refill" && <RefillDialog sub={x} customer={c} onOpenChange={close} />}
      {dlg === "items" && <ItemsDialog sub={x} onOpenChange={close} />}
      {dlg === "change" && <ChangePlanDialog sub={x} customer={c} onOpenChange={close} />}
      {dlg === "end" && <EndSubscriptionDialog sub={x} customer={c} onOpenChange={close} />}
    </>
  )
}
