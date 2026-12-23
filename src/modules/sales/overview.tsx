"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { usePageTitle } from "@/components/shell/page-title"
import { Icon, type IconName } from "@/components/ds/icon"
import { StatCard } from "@/components/ds/stat-card"
import { Button } from "@/components/ui/button"
import { round2 } from "@/modules/billing/money"
import { BRANCHES } from "@/modules/stock/data"
import { withDelta } from "@/modules/stock/rules"
import { addDays, accountState } from "./rules"
import { HOME_BRANCH, OVERVIEW, SALES_TODAY, SUBSCRIBERS, SUBSCRIPTIONS } from "./data"
import { useAccounts, useSessionSales, useSubscriptions } from "./store"
import { COUNTER_HREF, ORDERS_HREF, SUBS_HREF, SalesFrame, accountHref, salesCan, usePharmacyFigures, useToPack } from "./frame"
import { Card, IconTile, num, useExported, useSalesText } from "./parts"

/** Sales today: the design's figure plus this session's receipts and co-pays. */
function useToday() {
  const s = useSessionSales()
  return { total: round2(OVERVIEW.today + s.sold), receipts: OVERVIEW.receipts + s.receipts }
}
const SEED_FAILED = SUBSCRIPTIONS.filter((x) => x.status === "paymentFailed").length

/** Row 1 · KPIs (2 per row on tablet, one per row on mobile). */
function Kpis() {
  const t = useTranslations("sales.kpi")
  const { money, ar } = useSalesText()
  const today = useToday()
  const ph = usePharmacyFigures()
  const failed = withDelta(SUBSCRIBERS.failed, useSubscriptions().filter((x) => x.status === "paymentFailed").length, SEED_FAILED)
  const lastWed = ar ? "الأربعاء اللي فات" : "Wed"
  return (
    <div data-flow="sl-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
      <StatCard
        icon="receipt-2"
        tile="accent"
        label={t("today")}
        value={money(today.total, { whole: true })}
        delta={ar ? `زيادة ${OVERVIEW.vsLastWeek}%` : t("up", { n: OVERVIEW.vsLastWeek })}
        deltaTone="success"
        caption={ar ? `عن ${lastWed}` : t("vsLast", { day: lastWed })}
      />
      <StatCard icon="shop" tile="accent" label={t("receipts")} value={num(today.receipts)} delta={t("avg", { amount: money(Math.round(today.total / today.receipts), { whole: true }) })} deltaTone="info" caption={t("allChannels")} />
      <StatCard icon="document-text" tile="warning" label={t("waiting")} value={num(ph.waiting)} delta={ph.waiting ? t("minutes", { n: 14 }) : undefined} deltaTone="warning" caption={t("longest")} />
      <StatCard icon="repeat" tile="destructive" label={t("renewals")} value={num(OVERVIEW.renewalsWeek)} delta={failed ? t("failed", { n: failed }) : undefined} deltaTone="destructive" caption={t("subscriptions")} />
    </div>
  )
}

const BAR_TONE = ["bg-primary", "bg-info", "bg-warning", "bg-success"]
/** Sales by channel: month total, change, one bar per channel (its share of the month). */
function ByChannel() {
  const t = useTranslations("sales.channel")
  const { money } = useSalesText()
  const total = OVERVIEW.month.total
  const sub = (id: string, n: number) => t(`${id}Sub` as "counterSub", { n: num(n) })
  return (
    <Card flow="sl-channel" title={t("title")} description={t("sub")} className="h-full">
      <div className="flex flex-col gap-3">
        <span className="text-2xl font-semibold tabular-nums text-foreground">
          <bdi>{money(total, { whole: true })}</bdi>
        </span>
        <span className="text-xs text-success">{t("up", { n: OVERVIEW.month.vsLast })}</span>
      </div>
      <ul className="flex flex-col gap-4">
        {OVERVIEW.channels.map((c, i) => (
          <li key={c.id} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-foreground">{t(c.id)}</span>
              <span className="tabular-nums text-foreground">{money(c.amount, { whole: true })}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
              <div className={cn("h-full rounded-full", BAR_TONE[i])} style={{ width: `${(c.amount / total) * 100}%` }} />
            </div>
            <span className="text-xs text-muted-foreground">{sub(c.id, c.count)}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

const TICKS = [30, 22, 15, 8, 0]
/**
 * Sales per day: last 14 days in SAR thousands; today is the darker bar. At xl the card fills the row (as tall as
 * Sales by channel beside it) and the plot takes the spare height (min 180); below xl it keeps h-44 (v11.2).
 */
function PerDay() {
  const t = useTranslations("sales.perDay")
  const { money, date } = useSalesText()
  const today = useToday().total / 1000
  const days = [...OVERVIEW.perDay, today].map((v, i) => ({ iso: addDays(SALES_TODAY, i - 13), v }))
  return (
    <Card flow="sl-perday" title={t("title")} description={t("sub")} className="h-full">
      {/* Grid: Y axis | plot on row 1, day labels under the plot on row 2, so the axis is always as tall as the plot.
          The Y labels sit on their own grid lines (the ticks aren't evenly spaced); the hidden "30" sets the column width. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] grid-rows-[11rem_auto] gap-x-2 gap-y-2 xl:min-h-[204px] xl:flex-1 xl:grid-rows-[minmax(180px,1fr)_auto]" dir="ltr">
        <div className="relative text-end text-xs text-muted-foreground tabular-nums">
          <span className="invisible leading-none">30</span>
          {TICKS.map((v) => (
            <span key={v} className="absolute end-0 translate-y-1/2 leading-none" style={{ bottom: `${(v / 30) * 100}%` }}>
              {v}
            </span>
          ))}
        </div>
        <div className="relative">
          {TICKS.map((v) => (
            <div key={v} className="absolute inset-x-0 border-t border-border/70" style={{ bottom: `${(v / 30) * 100}%` }} />
          ))}
          <ul className="absolute inset-0 flex items-end justify-between gap-1.5 md:gap-2.5">
            {days.map((d, i) => (
              <li key={d.iso} className="flex h-full flex-1 items-end">
                <span
                  role="img"
                  aria-label={t("bar", { date: date(d.iso), amount: money(Math.round(d.v * 1000), { whole: true }) })}
                  className={cn("w-full rounded-t-[3px]", i === days.length - 1 ? "bg-primary" : "bg-primary/25")}
                  style={{ height: `${Math.min(100, (d.v / 30) * 100)}%` }}
                />
              </li>
            ))}
          </ul>
        </div>
        <ul className="col-start-2 flex justify-between gap-1.5 text-xs text-muted-foreground tabular-nums md:gap-2.5" aria-hidden>
          {days.map((d) => (
            <li key={d.iso} className="flex-1 text-center">
              {Number(d.iso.slice(8))}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">{t("note")}</p>
    </Card>
  )
}

type Item = { key: string; icon: IconName; tone: "destructive" | "warning" | "info"; title: string; sub: string; action: React.ReactNode }
/** Needs attention: failed renewals → View · online orders not packed → Open · an overdue account → Open · low stock → Stock. */
function NeedsAttention() {
  const t = useTranslations("sales.attention")
  const ta = useTranslations("sales.actions")
  const { b, money, branch } = useSalesText()
  const toPack = useToPack()
  const failed = withDelta(SUBSCRIBERS.failed, useSubscriptions().filter((x) => x.status === "paymentFailed").length, SEED_FAILED)
  const overdue = useAccounts().find((a) => accountState(a) === "overdue")
  const items: Item[] = []
  const link = (href: string, label: string) => (
    <Button variant="outline" size="sm" asChild>
      <Link href={href}>{label}</Link>
    </Button>
  )
  if (failed && isTabEnabled("sales", "subscriptions"))
    items.push({ key: "failed", icon: "danger", tone: "destructive", title: t("failed", { n: failed }), sub: t("failedSub"), action: link(`${SUBS_HREF}?filter=failed`, ta("view")) })
  if (toPack && isTabEnabled("sales", "orders"))
    items.push({
      key: "unpacked",
      icon: "timer-1",
      tone: "warning",
      title: t("unpacked", { n: toPack }),
      sub: t("unpackedSub", { h: OVERVIEW.oldestUnpacked.h, m: OVERVIEW.oldestUnpacked.m, branch: branch(HOME_BRANCH) }),
      action: link(`${ORDERS_HREF}?channel=online`, ta("open")),
    })
  if (overdue && isTabEnabled("sales", "accounts"))
    items.push({
      key: "overdue",
      icon: "receipt-2",
      tone: "warning",
      title: t("overdue", { name: b(overdue.short) }),
      sub: t("overdueSub", { amount: money(overdue.balance, { whole: true }), n: overdue.lateDays }),
      action: link(accountHref(overdue.id), ta("open")),
    })
  if (isModuleEnabled("stock") && isTabEnabled("stock", "products"))
    items.push({
      key: "low",
      icon: "box",
      tone: "info",
      title: t("low", { n: OVERVIEW.lowAtHome, branch: branch(HOME_BRANCH) }),
      sub: t("lowSub", { other: branch(BRANCHES[1]) }),
      action: link("/stock/products", ta("stock")),
    })
  return (
    <Card flow="sl-attention" title={t("title")} className="h-full">
      {items.length ? (
        <ul className="flex flex-col">
          {items.map((it) => (
            <li key={it.key} className="flex items-center gap-3 border-b py-3 last:border-b-0">
              <IconTile icon={it.icon} tone={it.tone} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-foreground">{it.title}</span>
                <span className="text-xs text-muted-foreground">{it.sub}</span>
              </div>
              {it.action}
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">{t("none")}</p>
      )}
    </Card>
  )
}

/** Top products this month by revenue (from Stock's catalogue; hidden with Stock). */
function TopProducts() {
  const t = useTranslations("sales.top")
  const ta = useTranslations("sales.actions")
  const { money, b, product } = useSalesText()
  return (
    <Card
      title={t("title")}
      description={t("sub")}
      className="h-full"
      action={
        isTabEnabled("stock", "products") && (
          <Button variant="outline" size="sm" asChild>
            <Link href="/stock/products">{ta("products")}</Link>
          </Button>
        )
      }
    >
      <ol className="flex flex-col">
        {[...OVERVIEW.top]
          .sort((x, y) => y.revenue - x.revenue)
          .map((r, i) => {
            const p = product(r.productId)
            return (
              <li key={r.productId} className="flex items-center gap-3 border-b py-3 last:border-b-0">
                <span className="w-3 shrink-0 text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm text-foreground">{p ? b(p.fullName ?? p.name) : r.productId}</span>
                  <span className="text-xs text-muted-foreground">{t("sold", { n: num(r.sold) })}</span>
                </div>
                <span className="shrink-0 text-sm tabular-nums text-foreground">{money(r.revenue, { whole: true })}</span>
              </li>
            )
          })}
      </ol>
    </Card>
  )
}

/** Overview (module home): header "Home / Sales"; Export · New sale (→ Counter). */
export function OverviewTab() {
  const t = useTranslations("sales")
  const ta = useTranslations("sales.actions")
  const tn = useTranslations("shell.nav")
  const exported = useExported()
  usePageTitle({ title: t("title"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })
  return (
    <SalesFrame
      actions={
        <>
          {salesCan("export") && (
            <Button data-flow="sl-export" variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={exported}>
              <Icon name="export" size={18} />
              {ta("export")}
            </Button>
          )}
          {salesCan("create") && isTabEnabled("sales", "counter") && (
            <Button className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" asChild>
              <Link href={COUNTER_HREF}>
                <Icon name="add" size={18} />
                {ta("newSale")}
              </Link>
            </Button>
          )}
        </>
      }
    >
      <Kpis />
      <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
        <ByChannel />
        <PerDay />
      </div>
      <div className={cn("grid gap-4 xl:gap-6", isModuleEnabled("stock") && "xl:grid-cols-2")}>
        <NeedsAttention />
        {isModuleEnabled("stock") && <TopProducts />}
      </div>
    </SalesFrame>
  )
}

