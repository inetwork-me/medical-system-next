"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { can } from "@/lib/permissions"
import { saveBlob, xlsxBlob } from "@/lib/export/files"
import { Link, useRouter } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CATEGORIES, type Product } from "@/modules/stock/data"
import { useSuppliers } from "@/modules/stock/store"
import { PHARMACY_BRANCH, PHARMACY_TODAY, WINDOW_DAYS } from "./data"
import { AddProductDialog, ReceiveBatchDialog } from "./dialogs"
import { PharmacyFrame } from "./frame"
import { productHref } from "./href"
import { Cap, Card, Chip, KpiGrid, Note, NUM, PnlCell, TD, Table, XL, expiryTone, usePharmacyText } from "./parts"
import { expiryBucket, inWindow, pnl, sellOrder, weightedCost, type PBatch, type Pnl } from "./rules"
import { useLedger, usePharmacyBatches, usePharmacyFigures, usePharmacyProducts, usePnl30 } from "./store"

/*
 * Pharmacy · Products (Figma "Pharmacy · Products"): 4 KPIs, then the one catalogue with supplier, batches, stock, weighted
 * average cost, price, average sold and P&L over 30 days per product, and the batch that sells next. Filters: search,
 * supplier, category, prescription / no prescription. Tablet and mobile: list rows.
 */

export type ProductRow = {
  p: Product
  batches: PBatch[]
  open: PBatch[]
  stock: number
  avgCost?: number
  pnl30: Pnl
  next?: PBatch
  low: boolean
  supplierId?: string
  moreSuppliers: number
}

/** One row per product: its open batches, stock that can be sold, weighted cost, 30-day P&L and the next batch to sell. */
export function useProductRows(): ProductRow[] {
  const products = usePharmacyProducts()
  const batches = usePharmacyBatches()
  const { lines, writeOffs } = useLedger()
  return React.useMemo(() => {
    const l30 = inWindow(lines, PHARMACY_TODAY, WINDOW_DAYS)
    const w30 = inWindow(writeOffs, PHARMACY_TODAY, WINDOW_DAYS)
    return products.map((p) => {
      const mine = batches.filter((b) => b.productId === p.id)
      const live = mine.filter((b) => !b.closed && b.qty > 0)
      const open = sellOrder(mine, p.id, PHARMACY_TODAY)
      const stock = open.reduce((n, b) => n + b.qty, 0)
      const main = p.suppliers.find((s) => s.main) ?? p.suppliers[0]
      const suppliers = new Set([...p.suppliers.map((s) => s.supplierId), ...live.map((b) => b.supplierId).filter(Boolean)])
      return {
        p,
        batches: mine,
        open: live,
        stock,
        avgCost: weightedCost(open, "left"),
        pnl30: pnl(
          l30.filter((l) => l.productId === p.id),
          w30.filter((w) => w.productId === p.id)
        ),
        next: open[0],
        low: stock < p.reorder[PHARMACY_BRANCH].point,
        supplierId: main?.supplierId,
        moreSuppliers: Math.max(0, suppliers.size - 1),
      }
    })
  }, [products, batches, lines, writeOffs])
}

const FIRST_PAGE = 7
type Rx = "all" | "rx" | "otc"

export function PharmacyProducts() {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.products")
  const tt = useTranslations("pharmacy.toast")
  const { b, money, pct, n2, supplier, packMonth, ar } = usePharmacyText()
  const router = useRouter()
  const rows = useProductRows()
  const fig = usePharmacyFigures()
  const p30 = usePnl30()
  const suppliers = useSuppliers()
  const [dlg, setDlg] = React.useState<"receive" | "add" | null>(null)
  // A product just added here: Receive batch opens on it (its first batch).
  const [added, setAdded] = React.useState<string>()
  const [q, setQ] = React.useState("")
  const [sup, setSup] = React.useState("all")
  const [cat, setCat] = React.useState("all")
  const [rx, setRx] = React.useState<Rx>("all")
  const [more, setMore] = React.useState(false)
  const [filters, setFilters] = React.useState(false)
  const query = q.trim().toLowerCase()
  const shown = rows.filter(
    (r) =>
      (!query || [r.p.name.en, r.p.name.ar, r.p.sku, r.p.gtin ?? ""].some((s) => s.toLowerCase().includes(query))) &&
      (sup === "all" || r.supplierId === sup || r.batches.some((x) => x.supplierId === sup)) &&
      (cat === "all" || r.p.category === cat) &&
      (rx === "all" || (rx === "rx") === r.p.rxOnly)
  )
  const page = more ? shown : shown.slice(0, FIRST_PAGE)
  const canAdd = can("pharmacy", "create")
  const sub = (p: Product) => {
    const c = p.sub ? b(p.sub) : t(`category.${p.category}`)
    return tp("sub", { cat: c, rx: p.coldChain ? tp("fridge") : p.rxOnly ? tp("rxWord") : tp("otcWord") })
  }
  const exportRows = () => {
    const head = [tp("col.product"), tp("col.supplier"), tp("col.batches"), tp("col.stock"), tp("col.avgCost"), tp("col.price"), tp("col.avgSold"), tp("col.pnl"), tp("col.next")]
    const body = shown.map((r) => [b(r.p.name), supplier(r.supplierId), String(r.open.length), String(r.stock), r.avgCost ? r.avgCost.toFixed(2) : "", r.p.prices.counter.toFixed(2), r.pnl30.avgSold ? r.pnl30.avgSold.toFixed(2) : "", r.pnl30.profit.toFixed(2), r.next?.batchNo ?? ""])
    const file = `pharmacy-products-${PHARMACY_TODAY}.xlsx`
    saveBlob(xlsxBlob(head, body, { sheet: tp("title"), rtl: ar }), file)
    toast.success(tt("exported", { file }), { description: tt("exportedText") })
  }
  return (
    <PharmacyFrame
      tab="products"
      actions={
        <>
          <Button variant="outline" className="max-xl:hidden" onClick={exportRows}>
            <Icon name="export" size={16} />
            {t("actions.export")}
          </Button>
          {canAdd && (
            <Button data-flow="ph-receive" variant="outline" onClick={() => setDlg("receive")}>
              <Icon name="box-add" size={16} />
              {t("actions.receive")}
            </Button>
          )}
          {canAdd && (
            <Button data-flow="ph-add-product" onClick={() => setDlg("add")}>
              <Icon name="add" size={16} />
              {t("actions.addProduct")}
            </Button>
          )}
        </>
      }
    >
      <KpiGrid>
        <StatCard icon="box" tile="accent" label={tp("kpi.products")} value={fig.products} caption={<Cap tone="warning">{tp("kpi.productsCap", { n: fig.belowReorder })}</Cap>} />
        <StatCard icon="timer-1" tile="warning" label={tp("kpi.near")} value={tp("kpi.nearVal", { n: fig.in90 })} caption={<Cap tone="warning">{tp("kpi.nearCap", { amount: money(fig.in90Cost, { whole: true }) })}</Cap>} />
        <StatCard icon="wallet-money" tile="accent" label={tp("kpi.value")} value={money(fig.stockCost, { whole: true })} caption={tp("kpi.valueCap", { amount: money(fig.stockSells, { whole: true }) })} />
        <StatCard icon="trend-up" tile="success" label={tp("kpi.profit")} value={money(Math.round(p30.profit), { whole: true })} caption={<Cap tone="success">{tp("kpi.profitCap", { pct: pct(p30.margin) })}</Cap>} />
      </KpiGrid>
      <Card title={tp("title")} description={tp("text")}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="flex gap-2 xl:flex-1">
            <Input aria-label={tp("search")} placeholder={tp("search")} value={q} onChange={(e) => setQ(e.target.value)} startIcon={<Icon name="search-normal-1" size={16} />} className="flex-1" />
            <Button variant="outline" size="icon" className="xl:hidden" aria-label={t("actions.filters")} aria-expanded={filters} onClick={() => setFilters((f) => !f)}>
              <Icon name="filter" size={16} />
            </Button>
          </div>
          <div className={cn("flex-col gap-2 sm:flex-row sm:items-center xl:flex", filters ? "flex" : "hidden")}>
            <Select value={sup} onValueChange={setSup}>
              <SelectTrigger className="w-full sm:w-auto sm:min-w-32" aria-label={tp("allSuppliers")}>
                <SelectValue>{sup === "all" ? tp("allSuppliers") : supplier(sup)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tp("allSuppliers")}</SelectItem>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {supplier(s.id)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={cat} onValueChange={setCat}>
              <SelectTrigger className="w-full sm:w-auto sm:min-w-32" aria-label={tp("allCategories")}>
                <SelectValue>{cat === "all" ? tp("allCategories") : t(`category.${cat as "medicines"}`)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tp("allCategories")}</SelectItem>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {t(`category.${c}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Segmented<Rx>
              value={rx}
              onValueChange={setRx}
              aria-label={tp("rxLabel")}
              options={[
                { value: "all", label: tp("rx.all") },
                { value: "rx", label: tp("rx.rx") },
                { value: "otc", label: tp("rx.otc") },
              ]}
              className="whitespace-nowrap"
            />
          </div>
        </div>
        {shown.length === 0 ? (
          <EmptyState icon="search-normal-1" title={tp("emptyTitle")} description={tp("empty")} className="py-10" />
        ) : (
          <>
            <Table
              head={[tp("col.product"), tp("col.supplier"), tp("col.batches"), tp("col.stock"), tp("col.avgCost"), tp("col.price"), tp("col.avgSold"), tp("col.pnl"), tp("col.next")]}
              from="md"
              cols={["w-[17%]", "w-[16%]", "w-[7%] num xl", "w-[8%] num", "w-[8%] num xl", "w-[8%] num xl", "w-[8%] num xl", "w-[10%] num", "w-[11%]"]}
            >
              {page.map((r) => (
                <tr key={r.p.id} className="cursor-pointer hover:bg-muted/40" onClick={() => router.push(productHref(r.p.id))}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Link href={productHref(r.p.id)} className="text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={(e) => e.stopPropagation()}>
                        {b(r.p.fullName ?? r.p.name)}
                      </Link>
                      <span className="text-xs text-muted-foreground">{sub(r.p)}</span>
                    </div>
                  </td>
                  <td className={TD}>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm text-foreground">{supplier(r.supplierId)}</span>
                      {r.moreSuppliers > 0 && <span className="text-xs text-muted-foreground">{tp("moreSuppliers", { n: r.moreSuppliers })}</span>}
                    </div>
                  </td>
                  <td className={cn(TD, NUM, XL)}>{r.open.length}</td>
                  <td className={cn(TD, NUM)}>
                    <div className="flex flex-col items-end gap-0.5">
                      <span>{r.stock}</span>
                      {r.low && <span className="text-xs text-warning">{tp("low")}</span>}
                    </div>
                  </td>
                  <td className={cn(TD, NUM, XL)}>{r.avgCost !== undefined ? n2(r.avgCost) : "—"}</td>
                  <td className={cn(TD, NUM, XL)}>{n2(r.p.prices.counter)}</td>
                  <td className={cn(TD, NUM, XL)}>{r.pnl30.avgSold !== undefined ? n2(r.pnl30.avgSold) : "—"}</td>
                  <td className={cn(TD, NUM)}>{r.pnl30.qty || r.pnl30.writeOffs ? <PnlCell value={r.pnl30.profit} /> : "—"}</td>
                  <td className={TD}>
                    {r.next ? (
                      <div className="flex flex-col gap-1">
                        <Chip tone={expiryTone(expiryBucket(r.next, PHARMACY_TODAY))} dot>
                          {r.next.batchNo}
                        </Chip>
                        <span className="text-xs text-muted-foreground tabular-nums">{tp("exp", { month: packMonth(r.next.expiry) })}</span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">{tp("noBatch")}</span>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <ul className="flex flex-col overflow-hidden rounded-lg border md:hidden">
              {page.map((r) => (
                <li key={r.p.id} className="border-b last:border-b-0">
                  <Link href={productHref(r.p.id)} className="flex items-start gap-3 px-3.5 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                      <span className="text-sm font-medium text-foreground">{b(r.p.fullName ?? r.p.name)}</span>
                      <span className="text-xs text-muted-foreground">{tp("mobileLine", { supplier: supplier(r.supplierId), n: r.open.length, stock: r.stock })}</span>
                      {r.next ? (
                        <Chip tone={expiryTone(expiryBucket(r.next, PHARMACY_TODAY))} dot>
                          {`${r.next.batchNo} · ${packMonth(r.next.expiry)}`}
                        </Chip>
                      ) : (
                        <span className="text-xs text-muted-foreground">{tp("noBatch")}</span>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className="text-sm font-semibold text-foreground tabular-nums">
                        <bdi>{money(r.p.prices.counter)}</bdi>
                      </span>
                      {(r.pnl30.qty > 0 || r.pnl30.writeOffs > 0) && <PnlCell value={r.pnl30.profit} className="[&>span:first-child]:text-xs [&>span:first-child]:font-normal" />}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            {!more && shown.length > FIRST_PAGE && (
              <Button variant="outline" className="self-center" onClick={() => setMore(true)}>
                {t("actions.showMore")}
              </Button>
            )}
          </>
        )}
        <Note>{tp("note")}</Note>
      </Card>
      {dlg === "receive" && <ReceiveBatchDialog productId={added} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg === "add" && <AddProductDialog onAdded={setAdded} onOpenChange={(o) => !o && setDlg(null)} />}
    </PharmacyFrame>
  )
}

