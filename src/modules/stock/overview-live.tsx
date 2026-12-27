"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { Link, useRouter } from "@/i18n/navigation"
import { isTabEnabled } from "@/lib/modules"
import { getStockOverview, type ApiStockOverview, type ApiStockOverviewProduct } from "@/lib/api"
import { usePageTitle } from "@/components/shell/page-title"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatCard } from "@/components/ds/stat-card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney } from "@/modules/billing/money"
import { StockFrame, stockCan } from "./frame"
import { keepOpenOrders } from "./open-orders"
import { side } from "./order-parts-live"
import { OrdersCardLive, useOrders } from "./orders-card-live"
import { Card, IconTile, ltr, num } from "./parts"

/** The dialogs, loaded when they are opened. */
const OrderDialogLive = dynamic(() => import("./order-dialog-live").then((m) => m.OrderDialogLive), { ssr: false })
const StartCountLive = dynamic(() => import("./count-dialogs-live").then((m) => m.StartCountLive), { ssr: false })
const TransferDialogLive = dynamic(() => import("./transfer-dialog-live").then((m) => m.TransferDialogLive), { ssr: false })

const ORDERS_SHOWN = 5
const SKELETON_ROWS = 3

type Move = NonNullable<ApiStockOverview["attention"]["move"]>
type OrderInit = { supplierId?: number; branchId?: number }

/** The figures of the page. A new read keeps the old ones on the screen; one that fails after them changes nothing. */
function useOverview() {
  const [data, setData] = React.useState<ApiStockOverview | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getStockOverview(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setData(res.data)
        setFailed(false)
        keepOpenOrders(res.data.orders.open)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [tick])
  const reload = () => setTick((n) => n + 1)
  return {
    data,
    failed: failed && !data,
    reload,
    retry: () => {
      setFailed(false)
      reload()
    },
  }
}

/** Names and amounts in the language of the page. */
function useFigures(data: ApiStockOverview | null) {
  const locale = useLocale()
  const ar = locale === "ar"
  const branchOf = (id: number) => data?.branches.find((b) => b.id === id)
  return {
    money: (n: number) => formatMoney(n, locale, { whole: true }),
    /** "SAR 1.28 M" / "1.28 مليون ر.س" */
    millions: (n: number) => {
      const m = (Math.round(n / 10_000) / 100).toFixed(2)
      return ar ? `${m} مليون ر.س` : `SAR ${m} M`
    },
    name: (v: { name_en: string; name_ar: string }) => side(ar, v),
    short: (p: ApiStockOverviewProduct) => (ar ? p.short_ar : p.short_en),
    branch: (id: number) => {
      const b = branchOf(id)
      return b ? side(ar, b) : ""
    },
  }
}

/** Row 1 · KPIs: Stock value · Out of stock · Expire in 90 days · Open purchase orders (2 per row below xl). */
function Kpis({ data }: { data: ApiStockOverview | null }) {
  const t = useTranslations("stock.kpi")
  const ts = useTranslations("stock")
  const { money, millions, short, branch } = useFigures(data)
  const wait = <Skeleton className="h-8 w-20" />
  const first = data?.out.first
  const tile = "max-md:p-4"
  return (
    <div aria-busy={!data} className="grid auto-rows-fr grid-cols-2 gap-4 xl:grid-cols-4 xl:gap-6">
      <StatCard
        icon="box"
        tile="accent"
        className={tile}
        label={t("value")}
        value={data ? millions(data.value) : wait}
        delta={data ? ts("branches", { n: data.branches.length }) : undefined}
        deltaTone="info"
        caption={t("atCost")}
      />
      <StatCard
        icon="danger"
        tile="destructive"
        className={tile}
        label={t("out")}
        value={data ? num(data.out.products) : wait}
        delta={first ? <span className="max-w-24 truncate sm:max-w-44">{t("outBadge", { product: short(first.product), branch: branch(first.branch_id) })}</span> : undefined}
        deltaTone="destructive"
        caption={t("products")}
      />
      <StatCard
        icon="calendar-2"
        tile="warning"
        className={tile}
        label={t("expire")}
        value={data ? num(data.expiring.batches) : wait}
        delta={data ? money(data.expiring.value) : undefined}
        deltaTone="warning"
        caption={t("batches")}
      />
      <StatCard
        icon="truck"
        tile="info"
        className={tile}
        label={t("open")}
        value={data ? num(data.orders.open) : wait}
        delta={data?.orders.partly ? t("partly", { n: data.orders.partly }) : undefined}
        deltaTone="info"
        caption={data ? money(data.orders.total) : undefined}
      />
    </div>
  )
}

type Item = { key: string; icon: "danger" | "calendar-2" | "box" | "clipboard-tick"; tone: "destructive" | "warning" | "info"; title: string; sub?: string; action?: React.ReactNode }

/** Needs attention: out at a branch → Transfer · expiring → View · below reorder → Review (draft order) · count differences → Open. A row shows while its page is on. */
function NeedsAttention({ data, onTransfer, onOrder }: { data: ApiStockOverview | null; onTransfer: (m: Move) => void; onOrder: (i: OrderInit) => void }) {
  const t = useTranslations("stock.attention")
  const tl = useTranslations("stock.overview")
  const ta = useTranslations("stock.actions")
  const dates = useDates()
  const { money, name, short, branch } = useFigures(data)
  const items: Item[] = []
  const a = data?.attention

  if (a?.move && isTabEnabled("stock", "transfers")) {
    const m = a.move
    items.push({
      key: "out",
      icon: "danger",
      tone: "destructive",
      title: t("out", { product: short(m.product), branch: branch(m.to_branch_id) }),
      sub: t("outSub", { n: num(m.have), from: branch(m.from_branch_id), qty: num(m.qty) }),
      action: stockCan("create") && (
        <Button variant="outline" size="sm" onClick={() => onTransfer(m)}>
          {ta("transfer")}
        </Button>
      ),
    })
  }
  if (data && data.expiring.batches > 0 && isTabEnabled("stock", "batches"))
    items.push({
      key: "expiring",
      icon: "calendar-2",
      tone: "warning",
      title: t("expiring", { n: num(data.expiring.batches) }),
      sub: t("expiringSub", { value: money(data.expiring.value) }),
      action: (
        <Button variant="outline" size="sm" asChild>
          <Link href="/stock/batches">{ta("view")}</Link>
        </Button>
      ),
    })
  if (a && a.below_reorder > 0 && isTabEnabled("stock", "purchasing")) {
    const draft = a.draft
    items.push({
      key: "reorder",
      icon: "box",
      tone: "warning",
      title: t("reorder", { n: num(a.below_reorder) }),
      sub: draft ? t("reorderSub", { supplier: name(draft.supplier).split(" ").slice(0, 2).join(" ") }) : undefined,
      action: draft && stockCan("create") && (
        <Button variant="outline" size="sm" onClick={() => onOrder({ supplierId: draft.supplier.id, branchId: draft.branch_id })}>
          {ta("review")}
        </Button>
      ),
    })
  }
  if (a?.count && isTabEnabled("stock", "counts")) {
    const c = a.count
    items.push({
      key: "count",
      icon: "clipboard-tick",
      tone: "info",
      title: t("count", { branch: branch(c.branch_id), n: c.differences }),
      sub: c.today ? t("countSub", { time: ltr(c.started_time) }) : tl("countOn", { date: dates.short(c.started_on), time: ltr(c.started_time) }),
      action: (
        <Button variant="outline" size="sm" asChild>
          <Link href="/stock/counts">{ta("open")}</Link>
        </Button>
      ),
    })
  }

  return (
    <Card title={t("title")} className="h-full">
      {!data ? (
        <div aria-busy className="flex flex-col gap-3">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </div>
      ) : items.length ? (
        <ul className="flex flex-col">
          {items.map((it) => (
            <li key={it.key} className="flex items-center gap-3 border-b py-3 last:border-b-0">
              <IconTile icon={it.icon} tone={it.tone} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-foreground">{it.title}</span>
                {it.sub && <span className="text-xs text-muted-foreground">{it.sub}</span>}
              </div>
              {it.action}
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-1 py-8 text-center">
          <span className="text-sm font-medium text-foreground">{t("empty")}</span>
          <span className="text-xs text-muted-foreground">{t("emptyText")}</span>
        </div>
      )}
    </Card>
  )
}

/** Stock value: total at cost, turnover (not known until sales are recorded), one bar per branch (its share of the total). */
function StockValue({ data }: { data: ApiStockOverview | null }) {
  const t = useTranslations("stock.value")
  const tv = useTranslations("common.availability")
  const { money, name } = useFigures(data)
  const total = Math.max(data?.value ?? 0, 1)
  return (
    <Card title={t("title")} description={t("sub")} className="h-full">
      <div className="flex flex-col gap-1">
        {data ? (
          <span className="text-2xl font-semibold tabular-nums text-foreground">
            <bdi>{money(data.value)}</bdi>
          </span>
        ) : (
          <Skeleton className="h-8 w-40" />
        )}
        <span className="pt-2 text-xs text-muted-foreground">
          {t("turns", { n: "—" })} · {tv("notAvailable")}
        </span>
      </div>
      {data ? (
        <ul className="flex flex-col gap-4">
          {data.branches.map((b) => (
            <li key={b.id} className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-foreground">{name(b)}</span>
                <span className="tabular-nums text-foreground">{money(b.value)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
                <div className="h-full rounded-full bg-primary" style={{ width: `${(b.value / total) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div aria-busy className="flex flex-col gap-4">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <Skeleton key={i} className="h-8" />
          ))}
        </div>
      )}
    </Card>
  )
}

/** The first orders of the Purchasing list. Its own component, so nothing is asked for while that tab is off. */
function Orders() {
  return <OrdersCardLive list={useOrders()} first={ORDERS_SHOWN} />
}

/** Overview (module home) on the API: header "Home / Stock"; Start a count · New purchase order. */
export function OverviewTabLive() {
  const t = useTranslations("stock")
  const to = useTranslations("stock.overview")
  const ta = useTranslations("stock.actions")
  const tn = useTranslations("shell.nav")
  usePageTitle({ title: t("title"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })
  const router = useRouter()
  const { data, failed, reload, retry } = useOverview()
  const { short } = useFigures(data)
  const [transfer, setTransfer] = React.useState<Move | null>(null)
  const [order, setOrder] = React.useState<OrderInit | null>(null)
  const [counting, setCounting] = React.useState(false)
  // A sent order goes to the top of the list, so the card starts again.
  const [sent, setSent] = React.useState(0)

  return (
    <StockFrame
      openOrders={data ? data.orders.open : failed ? undefined : null}
      actions={
        stockCan("create") && (
          <>
            {isTabEnabled("stock", "counts") && (
              <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={() => setCounting(true)}>
                <Icon name="clipboard-tick" size={18} />
                {ta("startCount")}
              </Button>
            )}
            {isTabEnabled("stock", "purchasing") && (
              <Button className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={() => setOrder({})}>
                <Icon name="add" size={18} />
                {ta("newPo")}
              </Button>
            )}
          </>
        )
      }
    >
      {failed ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="danger"
            title={to("errorTitle")}
            description={to("errorText")}
            className="py-12"
            actions={
              <Button variant="outline" onClick={retry}>
                {to("retry")}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <Kpis data={data} />
          <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
            <NeedsAttention data={data} onTransfer={setTransfer} onOrder={setOrder} />
            <StockValue data={data} />
          </div>
        </>
      )}
      {isTabEnabled("stock", "purchasing") && <Orders key={sent} />}
      {transfer && (
        <TransferDialogLive
          product={{ id: transfer.product.id, name: short(transfer.product) }}
          init={{ fromId: transfer.from_branch_id, toId: transfer.to_branch_id, qty: transfer.qty }}
          onOpenChange={(o) => !o && setTransfer(null)}
          onSent={reload}
        />
      )}
      {order && (
        <OrderDialogLive
          {...order}
          onOpenChange={(o) => !o && setOrder(null)}
          onSent={() => {
            setSent((n) => n + 1)
            reload()
          }}
        />
      )}
      {counting && <StartCountLive onOpenChange={setCounting} onStarted={() => router.push("/stock/counts")} />}
    </StockFrame>
  )
}
