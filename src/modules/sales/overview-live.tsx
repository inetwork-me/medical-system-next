"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { exportSalesOverview, getSalesOverview, type ApiSalesOverview } from "@/lib/api"
import { gYmd, hYmd } from "@/lib/calendar"
import { saveBlob } from "@/lib/export/files"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { can, holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { usePageTitle } from "@/components/shell/page-title"
import { Icon, type IconName } from "@/components/ds/icon"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { COUNTER_HREF, ORDERS_HREF, SUBS_HREF, accountHref } from "./frame"
import { SalesFrameLive, useSalesLive } from "./live"
import { Card, IconTile, num } from "./parts"

type Data = ApiSalesOverview | null

/** One read for the whole page. */
function useOverview() {
  const [data, setData] = React.useState<Data>(null)
  const [failed, setFailed] = React.useState(false)
  const [at, setAt] = React.useState(0)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getSalesOverview(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setAt(Date.now())
        setData(res.data)
      },
      () => !c.signal.aborted && setFailed(true)
    )
    return () => c.abort()
  }, [tick])
  const retry = () => {
    setFailed(false)
    setTick((n) => n + 1)
  }
  return { data, failed, at, retry }
}

/** The description of a card is a paragraph, so what stands for it is a span. */
const LineSkeleton = () => <span className="inline-block h-3 w-40 animate-pulse rounded-md bg-muted" />

/** Hours and minutes since an API time. */
const since = (iso: string, now: number) => {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  return { h: Math.floor(minutes / 60), m: minutes % 60, minutes }
}

/** Row 1 · KPIs. Prescriptions waiting is left out for who may not see them. */
function Kpis({ data, at }: { data: Data; at: number }) {
  const t = useTranslations("sales.kpi")
  const { money, ar, dates } = useSalesLive()
  const rx = data ? data.prescriptions !== null : holdsPermission("sales.prescriptions.view") && isTabEnabled("sales", "pharmacy")
  const wait = <Skeleton className="h-8 w-24" />
  const today = data?.today
  const change = today?.change ?? null
  const longest = data?.prescriptions?.waiting ? data.prescriptions.longest_from : null
  return (
    <div className={cn("grid auto-rows-fr gap-4 md:grid-cols-2 xl:gap-6", rx ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
      <StatCard
        icon="receipt-2"
        tile="accent"
        label={t("today")}
        value={today ? money(today.total, { whole: true }) : wait}
        delta={change === null ? undefined : change < 0 ? <bdi>{t("down", { n: -change })}</bdi> : t("up", { n: change })}
        deltaTone={change !== null && change < 0 ? "warning" : "success"}
        caption={today && change !== null ? t("vsLast", { day: ar ? dates.weekdayLong(today.day) : dates.weekdayShort(today.day) }) : undefined}
      />
      <StatCard
        icon="shop"
        tile="accent"
        label={t("receipts")}
        value={today ? num(today.receipts) : wait}
        delta={today && today.average !== null ? t("avg", { amount: money(Math.round(today.average), { whole: true }) }) : undefined}
        deltaTone="info"
        caption={t("allChannels")}
      />
      {rx && (
        <StatCard
          icon="document-text"
          tile="warning"
          label={t("waiting")}
          value={data?.prescriptions ? num(data.prescriptions.waiting) : wait}
          delta={longest ? t("minutes", { n: num(since(longest, at).minutes) }) : undefined}
          deltaTone="warning"
          caption={t("longest")}
        />
      )}
      <StatCard
        icon="repeat"
        tile="destructive"
        label={t("renewals")}
        value={data ? num(data.renewals.week) : wait}
        delta={data?.renewals.failed ? t("failed", { n: data.renewals.failed }) : undefined}
        deltaTone="destructive"
        caption={t("subscriptions")}
      />
    </div>
  )
}

const CHANNELS = ["counter", "online", "business", "subscription"] as const
const BAR_TONE = { counter: "bg-primary", online: "bg-info", business: "bg-warning", subscription: "bg-success" }

/** Sales by channel: month total, change, one bar per channel (its share of the month). */
function ByChannel({ data }: { data: Data }) {
  const t = useTranslations("sales.channel")
  const { money, branch, dates } = useSalesLive()
  const month = data?.month
  // What a channel gave back can be more than it sold: the shares are of what is above zero.
  const sold = month ? month.channels.reduce((sum, c) => sum + Math.max(0, c.amount), 0) : 0
  const change = month?.change ?? null
  return (
    <Card title={t("title")} description={data ? t(data.scope === "all" ? "sub" : "subBranch", { month: dates.monthName(data.month.from), branch }) : <LineSkeleton />} className="h-full">
      <div className="flex flex-col gap-3">
        <span className="text-2xl font-semibold tabular-nums text-foreground">{month ? <bdi>{money(month.total, { whole: true })}</bdi> : <Skeleton className="h-8 w-32" />}</span>
        {month && change !== null && (
          <span className={cn("text-xs", change < 0 ? "text-warning-soft-foreground" : "text-success")}>
            {t(change < 0 ? "down" : "up", { n: Math.abs(change), month: dates.monthName(month.before_from) })}
          </span>
        )}
      </div>
      <ul className="flex flex-col gap-4">
        {CHANNELS.map((key) => {
          const c = month?.channels.find((x) => x.key === key)
          return (
            <li key={key} className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-foreground">{t(key)}</span>
                <span className="tabular-nums text-foreground">{c ? money(c.amount, { whole: true }) : <Skeleton className="h-4 w-20" />}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
                <div className={cn("h-full rounded-full", BAR_TONE[key])} style={{ width: `${c && sold > 0 ? (Math.max(0, c.amount) / sold) * 100 : 0}%` }} />
              </div>
              <span className="text-xs text-muted-foreground">{c ? t(`${key}Sub`, { n: num(c.count) }) : <Skeleton className="h-3 w-28" />}</span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

const STEPS = 4
/** Five round labels from 0 up to at least the highest day, highest first. */
function ticksFor(max: number) {
  const raw = max / STEPS
  const unit = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 2.5, 5].find((x) => x * unit >= raw) ?? 10) * unit
  return Array.from({ length: STEPS + 1 }, (_, i) => Number(((STEPS - i) * step).toPrecision(6)))
}

/** Sales per day: last 14 days in SAR thousands, or in SAR while no day reached a thousand; today is the darker bar. The axis follows the numbers, and in Arabic the days run from right to left. */
function PerDay({ data }: { data: Data }) {
  const t = useTranslations("sales.perDay")
  const { money, dates } = useSalesLive()
  const highest = Math.max(0, ...(data?.days ?? []).map((d) => d.total))
  const inSar = highest > 0 && highest < 1000
  const days = (data?.days ?? []).map((d) => ({ ...d, v: Math.max(0, d.total) / (inSar ? 1 : 1000) }))
  const max = Math.max(0, ...days.map((d) => d.v))
  const ticks = max > 0 ? ticksFor(max) : [0]
  const top = ticks[0]
  const at = (v: number) => (top > 0 ? `${(v / top) * 100}%` : "0%")
  const dayNo = (iso: string) => (dates.calendar === "hijri" ? (hYmd(iso) ?? gYmd(iso)) : gYmd(iso)).d
  return (
    <Card title={t("title")} description={t(inSar ? "subSar" : "sub")} className="h-full">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] grid-rows-[11rem_auto] gap-x-2 gap-y-2 xl:min-h-[204px] xl:flex-1 xl:grid-rows-[minmax(180px,1fr)_auto]">
        {data ? (
          <>
            <div className="relative text-end text-xs text-muted-foreground tabular-nums" aria-hidden>
              {/* The widest label sets the width of the column. */}
              <span className="invisible leading-none">{ticks.reduce((a, b) => (String(b).length > String(a).length ? b : a))}</span>
              {ticks.map((v) => (
                <span key={v} className="absolute end-0 translate-y-1/2 leading-none" style={{ bottom: at(v) }}>
                  {v}
                </span>
              ))}
            </div>
            <div className="relative">
              {ticks.map((v) => (
                <div key={v} className="absolute inset-x-0 border-t border-border/70" style={{ bottom: at(v) }} />
              ))}
              <ul className="absolute inset-0 flex items-end justify-between gap-1.5 md:gap-2.5">
                {days.map((d, i) => (
                  <li key={d.day} className="flex h-full flex-1 items-end">
                    <span
                      role="img"
                      aria-label={t("bar", { date: dates.dayMonth(d.day), amount: money(d.total, { whole: true }) })}
                      className={cn("w-full rounded-t-[3px]", i === days.length - 1 ? "bg-primary" : "bg-primary/25")}
                      style={{ height: at(d.v) }}
                    />
                  </li>
                ))}
              </ul>
            </div>
            <ul className="col-start-2 flex justify-between gap-1.5 text-xs text-muted-foreground tabular-nums md:gap-2.5" aria-hidden>
              {days.map((d) => (
                <li key={d.day} className="flex-1 text-center">
                  {dayNo(d.day)}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Skeleton className="col-span-2 h-full w-full" />
        )}
      </div>
      {data && days.every((d) => d.total === 0) && <p className="text-xs text-muted-foreground">{t("empty")}</p>}
    </Card>
  )
}

const ROW = "flex items-center gap-3 border-b py-3 last:border-b-0"

function RowSkeletons({ rows }: { rows: number }) {
  return (
    <ul className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className={ROW}>
          <Skeleton className="size-8 shrink-0 rounded-lg" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-4 w-16" />
        </li>
      ))}
    </ul>
  )
}

type Item = { key: string; icon: IconName; tone: "destructive" | "warning" | "info"; title: string; sub: string; href: string; label: string }

/** Needs attention: a row only when it is true and this person may open its page. */
function NeedsAttention({ data, at }: { data: Data; at: number }) {
  const t = useTranslations("sales.attention")
  const ta = useTranslations("sales.actions")
  const tv = useTranslations("common.availability")
  const { money, branch, named } = useSalesLive()
  const items: Item[] = []
  if (data) {
    const { unpacked, overdue, low } = data.attention
    const failed = data.renewals.failed
    // The subscribers are patients, so their list needs both rights. Cards on file wait for the card provider.
    if (failed && isTabEnabled("sales", "subscriptions") && (holdsPermission("patients.view") || holdsPermission("patients.view.own")))
      items.push({ key: "failed", icon: "danger", tone: "destructive", title: t("failed", { n: failed }), sub: `${t("failedSub")} · ${tv("thirdParty")}`, href: `${SUBS_HREF}?filter=failed`, label: ta("view") })
    if (unpacked && isTabEnabled("sales", "orders")) {
      const { h, m } = since(unpacked.oldest_at, at)
      items.push({ key: "unpacked", icon: "timer-1", tone: "warning", title: t("unpacked", { n: unpacked.orders }), sub: t("unpackedSub", { h, m, branch }), href: `${ORDERS_HREF}?channel=online`, label: ta("open") })
    }
    if (overdue && isTabEnabled("sales", "accounts"))
      items.push({
        key: "overdue",
        icon: "receipt-2",
        tone: "warning",
        title: t("overdue", { name: named(overdue) }),
        sub: t("overdueSub", { amount: money(overdue.amount, { whole: true }), n: overdue.days }),
        href: accountHref(String(overdue.id)),
        label: ta("open"),
      })
    if (low && isModuleEnabled("stock") && isTabEnabled("stock", "products"))
      items.push({ key: "low", icon: "box", tone: "info", title: t("low", { n: low, branch }), sub: t("lowReorder"), href: "/stock/products", label: ta("stock") })
  }
  return (
    <Card title={t("title")} className="h-full">
      {!data ? (
        <RowSkeletons rows={4} />
      ) : items.length ? (
        <ul className="flex flex-col">
          {items.map((it) => (
            <li key={it.key} className={ROW}>
              <IconTile icon={it.icon} tone={it.tone} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-foreground">{it.title}</span>
                <span className="text-xs text-muted-foreground">{it.sub}</span>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href={it.href}>{it.label}</Link>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">{t("none")}</p>
      )}
    </Card>
  )
}

/** Top products this month by revenue (hidden with Stock). */
function TopProducts({ data }: { data: Data }) {
  const t = useTranslations("sales.top")
  const ta = useTranslations("sales.actions")
  const { money, named, dates } = useSalesLive()
  return (
    <Card
      title={t("title")}
      description={data ? t("sub", { month: dates.monthName(data.month.from) }) : <LineSkeleton />}
      className="h-full"
      action={
        isTabEnabled("stock", "products") &&
        can("stock", "view") && (
          <Button variant="outline" size="sm" asChild>
            <Link href="/stock/products">{ta("products")}</Link>
          </Button>
        )
      }
    >
      {!data ? (
        <RowSkeletons rows={5} />
      ) : (
        <ol className="flex flex-col">
          {(data.top ?? []).map((p, i) => (
            <li key={p.product_id} className={ROW}>
              <span className="w-3 shrink-0 text-xs text-muted-foreground tabular-nums">{i + 1}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{named(p)}</span>
                <span className="text-xs text-muted-foreground">{t("sold", { n: num(p.sold) })}</span>
              </div>
              <span className="shrink-0 text-sm tabular-nums text-foreground">{money(p.revenue, { whole: true })}</span>
            </li>
          ))}
          {!data.top?.length && <li className="py-8 text-center text-sm text-muted-foreground">—</li>}
        </ol>
      )}
    </Card>
  )
}

function ExportButton({ month }: { month: string | undefined }) {
  const ta = useTranslations("sales.actions")
  const tv = useTranslations("sales.orders.live")
  const tt = useTranslations("sales.toast")
  const { ar } = useSalesLive()
  const [busy, setBusy] = React.useState(false)
  const ctl = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => ctl.current?.abort(), [])

  const run = () => {
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    setBusy(true)
    exportSalesOverview(ar ? "ar" : "en", c.signal).then(
      (blob) => {
        if (c.signal.aborted) return
        setBusy(false)
        saveBlob(blob, month ? `sales-${month}.csv` : "sales.csv")
        toast.info(tt("exported"), { description: tt("exportedText") })
      },
      () => {
        if (c.signal.aborted) return
        setBusy(false)
        toast.error(tv("exportFailed"), { description: tv("errorText"), retry: run })
      }
    )
  }
  return (
    <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={run} disabled={busy} aria-busy={busy}>
      <Icon name="export" size={18} />
      {ta("export")}
    </Button>
  )
}

/** Overview (module home) on the API: header "Home / Sales"; Export · New sale (→ Counter). */
export function SalesOverviewLive() {
  const t = useTranslations("sales")
  const ta = useTranslations("sales.actions")
  const tv = useTranslations("sales.orders.live")
  const tn = useTranslations("shell.nav")
  const { data, failed, at, retry } = useOverview()
  usePageTitle({ title: t("title"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })
  const stock = data ? data.top !== null : isModuleEnabled("stock")
  return (
    <SalesFrameLive
      counts={data?.counts}
      actions={
        <>
          {can("sales", "export") && <ExportButton month={data?.month.from} />}
          {can("sales", "create") && isTabEnabled("sales", "counter") && (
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
      {failed ? (
        <EmptyState
          icon="danger"
          title={t("overviewError")}
          description={tv("errorText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={retry}>
              {tv("retry")}
            </Button>
          }
        />
      ) : (
        <>
          <Kpis data={data} at={at} />
          <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
            <ByChannel data={data} />
            <PerDay data={data} />
          </div>
          <div className={cn("grid gap-4 xl:gap-6", stock && "xl:grid-cols-2")}>
            <NeedsAttention data={data} at={at} />
            {stock && <TopProducts data={data} />}
          </div>
        </>
      )}
    </SalesFrameLive>
  )
}
