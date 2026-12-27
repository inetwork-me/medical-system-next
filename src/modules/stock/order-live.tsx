"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { Link } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { ApiError, approveStockOrder, getStockOrder, sendBackStockOrder, type ApiStockOrder, type ApiStockOrderPage } from "@/lib/api"
import type { ActionItem } from "@/components/ds/action-menu"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney } from "@/modules/billing/money"
import { MobilePageBar, PURCHASING_HREF } from "./frame"
import { refreshOpenOrders } from "./open-orders"
import { DeliveryCard, side, toCome, worth } from "./order-parts-live"
import { Card, KvRows, Latin, MobileList, MobileRow, Note, Table, TD, ltr, num, orderNo } from "./parts"

const Waiting = () => (
  <PageContainer>
    <Skeleton aria-hidden className="h-96 rounded-xl" />
  </PageContainer>
)
/* The receive view and the send dialog, loaded when one is opened. */
const ReceiveLive = dynamic(() => import("./receive-live").then((m) => m.ReceiveLive), { ssr: false, loading: Waiting })
const OrderDialogLive = dynamic(() => import("./order-dialog-live").then((m) => m.OrderDialogLive), { ssr: false })

/** Lines shown at a time. */
const STEP = 50

/** One order. A read that fails after the first one keeps what is on the screen. */
function useStockOrder(id: string) {
  const [p, setP] = React.useState<ApiStockOrderPage | null>(null)
  const [problem, setProblem] = React.useState<"notFound" | "error" | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getStockOrder(id, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setP(res.data)
        setProblem(null)
      },
      (e: unknown) => {
        if (!c.signal.aborted) setProblem(e instanceof ApiError && e.code === "not_found" ? "notFound" : "error")
      }
    )
    return () => c.abort()
  }, [id, tick])
  const again = () => setTick((n) => n + 1)
  return {
    p,
    setP,
    problem: problem === "error" && p ? null : problem,
    refresh: again,
    retry: () => {
      setProblem(null)
      again()
    },
  }
}

function Lines({ p }: { p: ApiStockOrderPage }) {
  const t = useTranslations("stock.po")
  const ta = useTranslations("stock.actions")
  const tp = useTranslations("stock.products")
  const locale = useLocale()
  const ar = locale === "ar"
  const [shown, setShown] = React.useState(STEP)
  const money = (n: number | null) => (n === null ? "—" : formatMoney(n, locale))
  const got = p.receipts > 0 || p.lines.some((l) => l.received_qty > 0)
  const rows = p.lines.slice(0, shown)
  return (
    <>
      <Table
        head={[t("col.item"), t("col.ordered"), ...(got ? [t("col.received")] : []), t("col.cost"), t("col.total")]}
        cols={[undefined, "w-[13%]", ...(got ? ["w-[13%]"] : []), "w-[15%]", "w-[17%]"]}
      >
        {rows.map((l) => (
          <tr key={l.id}>
            <td className={cn(TD, "truncate")}>{side(ar, l.product)}</td>
            <td className={cn(TD, "tabular-nums")}>{num(l.qty)}</td>
            {got && <td className={cn(TD, "tabular-nums", toCome(l) > 0 && "text-warning")}>{num(l.received_qty)}</td>}
            <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{money(l.unit_cost)}</td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{money(worth([l], (x) => x.qty))}</td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {rows.map((l) => (
          <MobileRow
            key={l.id}
            icon="box"
            tone="muted"
            title={side(ar, l.product)}
            sub={t("rowSubOrder", { ordered: num(l.qty), cost: money(l.unit_cost) })}
            end={<span className="text-sm tabular-nums">{money(worth([l], (x) => x.qty))}</span>}
          />
        ))}
      </MobileList>
      {p.lines.length > STEP && (
        <footer className="flex items-center gap-3">
          <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
            {tp("showing", { shown: num(rows.length), total: num(p.lines.length) })}
          </span>
          <Button variant="outline" size="sm" onClick={() => setShown((n) => n + STEP)} disabled={rows.length >= p.lines.length}>
            {ta("showMore")}
          </Button>
        </footer>
      )}
    </>
  )
}

function OrderCard({ p }: { p: ApiStockOrderPage }) {
  const t = useTranslations("stock.po")
  const ts = useTranslations("stock")
  const tv = useTranslations("common.availability")
  const locale = useLocale()
  const dates = useDates()
  const money = (n: number) => formatMoney(n, locale, { whole: true })
  // Nothing is sent to a supplier by the system yet: the text keeps its words and says so (D49).
  const later = <span className="block pt-1 opacity-80">{tv("thirdParty")}</span>
  return (
    <Card title={t("order")}>
      <KvRows
        rows={[
          [t("total"), p.total === null ? "—" : money(p.total)],
          [t("items"), ts("items", { n: p.lines.length })],
          ...(p.expected_on ? ([[t("arrives"), dates.dayMonth(p.expected_on)]] as [string, string][]) : []),
        ]}
      />
      {p.status === "draft" && p.needs_approval && <Note tone="warning">{t("approval", { amount: money(p.approval_over) })}</Note>}
      {p.status === "awaiting_approval" && (
        <Note tone="warning">
          {t("waitingApproval")}
          {later}
        </Note>
      )}
      {p.status === "sent" && (
        <Note>
          {t("sentNote", { supplier: side(locale === "ar", p.supplier) })}
          {later}
        </Note>
      )}
    </Card>
  )
}

/** The page of an order that is not there, or that could not be read. */
function Problem({ onRetry }: { onRetry?: () => void }) {
  const t = useTranslations("stock.po")
  const tl = useTranslations("stock.po.live")
  const tn = useTranslations("shell.nav")
  return (
    <>
      <PageTitle title={t("back")} crumbs={[{ label: tn("stock"), href: "/stock" }]} back={PURCHASING_HREF} />
      <PageContainer>
        <div className="rounded-xl border bg-card">
          {onRetry ? (
            <EmptyState
              icon="danger"
              title={tl("errorTitle")}
              description={tl("errorText")}
              className="py-16"
              actions={
                <Button variant="outline" onClick={onRetry}>
                  {tl("retry")}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon="truck"
              title={t("notFound")}
              description={t("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={PURCHASING_HREF}>{t("back")}</Link>
                </Button>
              }
            />
          )}
        </div>
      </PageContainer>
    </>
  )
}

function OrderLive({ id }: { id: string }) {
  const t = useTranslations("stock.po")
  const tl = useTranslations("stock.po.live")
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const tn = useTranslations("shell.nav")
  const tabs = useTranslations("shell.tabs.stock")
  const tv = useTranslations("common.availability")
  const ar = useLocale() === "ar"
  const dates = useDates()
  const { p, setP, problem, refresh, retry } = useStockOrder(id)
  const [receiving, setReceiving] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  if (problem) return <Problem onRetry={problem === "error" ? retry : undefined} />

  const title = p ? <Latin>{orderNo(p)}</Latin> : t("back")
  const pageTitle = (
    <PageTitle
      title={p ? orderNo(p) : t("back")}
      crumbs={[
        { label: tn("stock"), href: "/stock" },
        { label: tabs("purchasing"), href: PURCHASING_HREF },
      ]}
      back={PURCHASING_HREF}
    />
  )
  if (p && receiving && p.can.receive) {
    return (
      <>
        {pageTitle}
        <ReceiveLive
          p={p}
          onStale={refresh}
          onReceived={(next) => {
            setP(next)
            setReceiving(false)
            refreshOpenOrders()
          }}
        />
      </>
    )
  }

  const change = (call: (order: number) => Promise<{ data: ApiStockOrder }>, done: (x: ApiStockOrder) => void) => {
    if (!p || busy) return
    setBusy(true)
    call(p.id).then(
      (res) => {
        setBusy(false)
        done(res.data)
        refresh()
        refreshOpenOrders()
      },
      (e: unknown) => {
        setBusy(false)
        const refused = e instanceof ApiError && e.code.startsWith("order_")
        if (refused) {
          toast.warning(tl("changed"))
          refresh()
        } else toast.error(tl("saveFailed"), { retry: () => change(call, done) })
      }
    )
  }
  const approve = () =>
    change(approveStockOrder, (x) =>
      toast.success(tt("poSent", { supplier: side(ar, x.supplier), id: ltr(orderNo(x)) }), {
        description: (
          <>
            {x.expected_on && tt("poSentText", { date: `${dates.weekdayShort(x.expected_on)} ${dates.dayMonth(x.expected_on)}` })}
            <span className="block text-xs">{tv("thirdParty")}</span>
          </>
        ),
      })
    )
  const sendBack = () => change(sendBackStockOrder, (x) => toast.success(tt("poSentBack", { id: ltr(orderNo(x)) })))

  const items: ActionItem[] = !p
    ? []
    : p.can.send
      ? [{ key: "send", icon: "send-2", label: ta("sendPo"), onSelect: () => setSending(true) }]
      : p.can.approve
        ? [
            { key: "back", icon: "rotate-left", label: tl("sendBack"), disabled: busy, onSelect: sendBack },
            { key: "approve", icon: "tick-circle", label: tl("approve"), disabled: busy, onSelect: approve },
          ]
        : p.can.receive
          ? [{ key: "receive", icon: "box-add", label: ta("receive"), onSelect: () => setReceiving(true) }]
          : []
  const buttons = !p ? null : p.can.send ? (
    <Button onClick={() => setSending(true)}>{ta("sendPo")}</Button>
  ) : p.can.approve ? (
    <>
      <Button variant="outline" onClick={sendBack} disabled={busy}>
        {tl("sendBack")}
      </Button>
      <Button onClick={approve} disabled={busy}>
        {tl("approve")}
      </Button>
    </>
  ) : p.can.receive ? (
    <Button onClick={() => setReceiving(true)}>{ta("receive")}</Button>
  ) : null

  const supplier = p ? side(ar, p.supplier) : ""
  const branch = p ? side(ar, p.branch) : ""
  const delivered = p?.status === "partly_received" || p?.status === "received"
  const left = p && !p.closed_short ? p.lines.reduce((n, l) => n + toCome(l), 0) : 0
  return (
    <>
      {pageTitle}
      <MobilePageBar back={PURCHASING_HREF} title={title} menuTitle={title} items={items} />
      <PageContainer>
        <PageHeader className="max-md:hidden" actions={buttons} />
        <div aria-busy={!p} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          {p ? (
            <Card
              title={t("title", { id: ltr(orderNo(p)) })}
              description={
                p.delivery_note
                  ? t("sub", { supplier, branch, dn: ltr(p.delivery_note) })
                  : t("subOrder", { supplier, branch, date: p.created_on ? dates.dayMonth(p.created_on) : "—" })
              }
            >
              <Lines p={p} />
            </Card>
          ) : (
            <Card title={t("back")}>
              <div aria-hidden className="flex flex-col gap-2">
                {Array.from({ length: 7 }, (_, i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            </Card>
          )}
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {!p ? (
              <Card title={t("order")}>
                <Skeleton aria-hidden className="h-28" />
              </Card>
            ) : delivered ? (
              <DeliveryCard ordered={p.total} received={worth(p.lines, (l) => l.received_qty)} back={{ units: left, value: worth(p.lines, toCome) }} />
            ) : (
              <OrderCard p={p} />
            )}
          </div>
        </div>
      </PageContainer>
      {buttons && <MobileActionBar>{buttons}</MobileActionBar>}
      {p && sending && (
        <OrderDialogLive
          supplierId={p.supplier.id}
          branchId={p.branch.id}
          onOpenChange={setSending}
          onSent={() => {
            refresh()
            refreshOpenOrders()
          }}
        />
      )}
    </>
  )
}

/** Stock > Purchasing > one order on the API (`?id=12`). Anything that is not an id is an order that does not exist. */
export function OrderPageLive() {
  const id = useSearchParams().get("id") ?? ""
  return /^\d{1,15}$/.test(id) ? <OrderLive key={id} id={id} /> : <Problem />
}
