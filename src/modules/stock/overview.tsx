"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isTabEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { usePageTitle } from "@/components/shell/page-title"
import { Icon } from "@/components/ds/icon"
import { StatCard } from "@/components/ds/stat-card"
import { Button } from "@/components/ui/button"
import { BRANCHES, CATALOG, type BranchId } from "./data"
import { branchStock, countDiffs, isPoOpen, poTotal, stockFigures } from "./rules"
import { useBatches, useCurrentCount, useProducts, usePurchaseOrders, useSuppliers } from "./store"
import { PoDialog, StartCountDialog, TransferDialog, type PoInit, type TransferInit } from "./dialogs"
import { StockFrame, poHref, stockCan } from "./frame"
import { Card, IconTile, Latin, MobileList, MobileRow, PoStatusBadge, Table, TD, num, useStockText } from "./parts"

/** "SAR 1.28 M" / "1.28 مليون ر.س" — the headline stock value. */
function useMillions() {
  const { ar } = useStockText()
  return (n: number) => {
    const m = (Math.round(n / 10_000) / 100).toFixed(2)
    return ar ? `${m} مليون ر.س` : `SAR ${m} M`
  }
}

/** Row 1 · KPIs: Stock value · Out of stock · Expire in 90 days · Open purchase orders (2 per row on tablet, 1 on mobile). */
function Kpis() {
  const t = useTranslations("stock.kpi")
  const ts = useTranslations("stock")
  const { b, branch, money } = useStockText()
  const millions = useMillions()
  const products = useProducts()
  const batches = useBatches()
  const pos = usePurchaseOrders().filter(isPoOpen)
  const f = stockFigures(products, batches)
  const outP = products.find((p) => BRANCHES.some((br) => branchStock(batches, p.id, br) === 0))
  const outAt = outP && BRANCHES.find((br) => branchStock(batches, outP.id, br) === 0)
  const partly = pos.filter((p) => p.status === "partlyReceived").length
  return (
    <div data-flow="st-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
      <StatCard icon="box" tile="accent" label={t("value")} value={millions(f.totalValue)} delta={ts("branches", { n: BRANCHES.length })} deltaTone="info" caption={t("atCost")} />
      <StatCard
        icon="danger"
        tile="destructive"
        label={t("out")}
        value={num(f.out)}
        delta={outP && outAt ? t("outBadge", { product: b(outP.tag ?? outP.short), branch: branch(outAt) }) : undefined}
        deltaTone="destructive"
        caption={t("products")}
      />
      <StatCard icon="calendar-2" tile="warning" label={t("expire")} value={num(f.in90)} delta={money(f.in90Value, { whole: true })} deltaTone="warning" caption={t("batches")} />
      <StatCard
        icon="truck"
        tile="info"
        label={t("open")}
        value={num(pos.length)}
        delta={partly ? t("partly", { n: partly }) : undefined}
        deltaTone="info"
        caption={money(pos.reduce((n, p) => n + poTotal(p), 0), { whole: true })}
      />
    </div>
  )
}

type Item = { key: string; icon: "danger" | "calendar-2" | "box" | "clipboard-tick"; tone: "destructive" | "warning" | "info"; title: string; sub: string; action: React.ReactNode }

/** Needs attention: out at a branch → Transfer · expiring → View · below reorder → Review (draft PO) · count differences → Open. */
function NeedsAttention({ onTransfer, onPo }: { onTransfer: (i: TransferInit) => void; onPo: (i: PoInit) => void }) {
  const t = useTranslations("stock.attention")
  const ta = useTranslations("stock.actions")
  const { b, branch, money, supplierName } = useStockText()
  const products = useProducts()
  const batches = useBatches()
  const suppliers = useSuppliers()
  const draft = usePurchaseOrders().find((p) => p.status === "draft")
  const count = useCurrentCount()
  const f = stockFigures(products, batches)
  const items: Item[] = []

  // The first product out at a branch while another branch has it: move the reorder point's worth over.
  for (const p of products) {
    const out = BRANCHES.find((br) => branchStock(batches, p.id, br) === 0)
    if (!out) continue
    const from = [...BRANCHES].sort((x, y) => branchStock(batches, p.id, y) - branchStock(batches, p.id, x))[0]
    const have = branchStock(batches, p.id, from)
    if (!have) continue
    const qty = Math.min(have, p.reorder[out].point)
    items.push({
      key: "out",
      icon: "danger",
      tone: "destructive",
      title: t("out", { product: b(p.plural ?? p.short), branch: branch(out) }),
      sub: t("outSub", { n: have, from: branch(from), qty }),
      action: stockCan("create") && isTabEnabled("stock", "transfers") && (
        <Button variant="outline" size="sm" data-flow="st-att-transfer" onClick={() => onTransfer({ productId: p.id, from, to: out, qty })}>
          {ta("transfer")}
        </Button>
      ),
    })
    break
  }
  if (f.in90 > 0)
    items.push({
      key: "expiring",
      icon: "calendar-2",
      tone: "warning",
      title: t("expiring", { n: num(f.in90) }),
      sub: t("expiringSub", { value: money(f.in90Value, { whole: true }) }),
      action: isTabEnabled("stock", "batches") && (
        <Button variant="outline" size="sm" asChild data-flow="st-att-expiring">
          <Link href="/stock/batches">{ta("view")}</Link>
        </Button>
      ),
    })
  if (f.low > 0)
    items.push({
      key: "reorder",
      icon: "box",
      tone: "warning",
      title: t("reorder", { n: num(f.low) }),
      sub: draft ? t("reorderSub", { supplier: (suppliers.find((s) => s.id === draft.supplierId)?.name ?? supplierName(draft.supplierId)).split(" ").slice(0, 2).join(" ") }) : "",
      action: stockCan("create") && isTabEnabled("stock", "purchasing") && (
        <Button variant="outline" size="sm" data-flow="st-att-review" onClick={() => onPo(draft ? { supplierId: draft.supplierId, branch: draft.branch, draftId: draft.id } : {})}>
          {ta("review")}
        </Button>
      ),
    })
  if (count && count.status !== "awaitingApproval") {
    const d = countDiffs(count, products)
    if (d.items > 0)
      items.push({
        key: "count",
        icon: "clipboard-tick",
        tone: "info",
        title: t("count", { branch: branch(count.branch), n: d.items }),
        sub: t("countSub", { time: count.startedAt.slice(11, 16) }),
        action: isTabEnabled("stock", "counts") && (
          <Button variant="outline" size="sm" asChild>
            <Link href="/stock/counts">{ta("open")}</Link>
          </Button>
        ),
      })
  }

  return (
    <Card flow="st-attention" title={t("title")} className="h-full">
      {items.length ? (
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

/** Stock value: total at cost, turnover, one bar per branch (its share of the total). */
function StockValue() {
  const t = useTranslations("stock.value")
  const { branch, money } = useStockText()
  const f = stockFigures(useProducts(), useBatches())
  const total = Math.max(f.totalValue, 1)
  return (
    <Card flow="st-value" title={t("title")} description={t("sub")} className="h-full">
      <div className="flex flex-col gap-1">
        <span className="text-2xl font-semibold tabular-nums text-foreground">
          <bdi>{money(f.totalValue, { whole: true })}</bdi>
        </span>
        <span className="pt-2 text-xs text-muted-foreground">{t("turns", { n: CATALOG.turnsDays })}</span>
      </div>
      <ul className="flex flex-col gap-4">
        {BRANCHES.map((br: BranchId) => (
          <li key={br} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-foreground">{branch(br)}</span>
              <span className="tabular-nums text-foreground">{money(f.value[br], { whole: true })}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(f.value[br] / total) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Purchase orders (overview and the Purchasing tab): table on md+, rows with a chevron on mobile. */
export function PoList() {
  const t = useTranslations("stock.pos")
  const ts = useTranslations("stock")
  const ta = useTranslations("stock.actions")
  const { b, branch, money, supplierName } = useStockText()
  const pos = usePurchaseOrders()
  // The order the guide opens: the newest one sent to its supplier (new orders list first).
  const sentId = pos.find((p) => p.status === "sent")?.id
  const items = (p: (typeof pos)[number]) => ts("pos.itemsAt", { items: p.itemsLabel ? b(p.itemsLabel) : ts("items", { n: p.lines.length }), branch: branch(p.branch) })
  return (
    <Card flow="st-pos" title={t("title")} description={t("sub")}>
      <Table head={[t("col.order"), t("col.items"), t("col.total"), t("col.status"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={[undefined, "w-[22%]", "w-[14%]", "w-[18%]", "w-[96px]"]}>
        {pos.map((p) => (
          <tr key={p.id}>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{supplierName(p.supplierId)}</span>
                <Latin className="self-start text-xs text-muted-foreground">{p.id}</Latin>
              </div>
            </td>
            <td className={cn(TD, "truncate text-muted-foreground")}>{items(p)}</td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{money(poTotal(p), { whole: true })}</td>
            <td className={TD}>
              <PoStatusBadge po={p} />
            </td>
            <td className={cn(TD, "text-end")}>
              <Button variant="outline" size="sm" asChild data-flow={p.id === sentId ? "st-po-open" : undefined}>
                <Link href={poHref(p.id)} aria-label={t("open", { no: p.id })}>
                  {ta("open")}
                </Link>
              </Button>
            </td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {pos.map((p) => (
          <MobileRow
            key={p.id}
            icon="truck"
            title={supplierName(p.supplierId)}
            sub={t("rowSub", { no: `⁦${p.id}⁩`, total: money(poTotal(p), { whole: true }) })}
            badge={<PoStatusBadge po={p} />}
            href={poHref(p.id)}
            label={t("open", { no: p.id })}
            flow={p.id === sentId ? "st-po-open" : undefined}
          />
        ))}
      </MobileList>
    </Card>
  )
}

/** Overview (module home): header "Home / Stock"; Start a count · New purchase order. */
export function OverviewTab() {
  const t = useTranslations("stock")
  const ta = useTranslations("stock.actions")
  const tn = useTranslations("shell.nav")
  usePageTitle({ title: t("title"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })
  const [transfer, setTransfer] = React.useState<TransferInit | null>(null)
  const [po, setPo] = React.useState<PoInit | null>(null)
  const [counting, setCounting] = React.useState(false)
  return (
    <StockFrame
      actions={
        stockCan("create") && (
          <>
            {isTabEnabled("stock", "counts") && (
              <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={() => setCounting(true)} data-flow="st-start-count">
                <Icon name="clipboard-tick" size={18} />
                {ta("startCount")}
              </Button>
            )}
            {isTabEnabled("stock", "purchasing") && (
              <Button className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={() => setPo({})}>
                <Icon name="add" size={18} />
                {ta("newPo")}
              </Button>
            )}
          </>
        )
      }
    >
      <Kpis />
      <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
        <NeedsAttention onTransfer={setTransfer} onPo={setPo} />
        <StockValue />
      </div>
      {isTabEnabled("stock", "purchasing") && <PoList />}
      {transfer && <TransferDialog init={transfer} onOpenChange={(o) => !o && setTransfer(null)} />}
      {po && <PoDialog init={po} onOpenChange={(o) => !o && setPo(null)} />}
      {counting && <StartCountDialog onOpenChange={setCounting} />}
    </StockFrame>
  )
}
