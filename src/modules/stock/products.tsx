"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isTabEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { BRANCHES, FIRST_PAGE, HOME_BRANCH, type Product } from "./data"
import { branchStock, fefo, lastsDays, margin, perDay, productStatus, stockFigures, totalStock } from "./rules"
import { useBatches, useProduct, useProducts } from "./store"
import { AddProductDialog, AdjustDialog, PoDialog, PricesDialog, ReorderDialog, TransferDialog } from "./dialogs"
import { MobilePageBar, PRODUCTS_HREF, StockFrame, productHref, stockCan } from "./frame"
import { BatchBadge, Card, IconTile, KvRows, Latin, MiniStat, StatGrid, MobileList, MobileRow, ProductCell, ProductStatusBadge, Table, TD, num, useShowMore, useStockText } from "./parts"

type Filter = "all" | "medicines" | "low" | "out" | "controlled"
const FILTERS: Filter[] = ["all", "medicines", "low", "out", "controlled"]
const FILTERS_COMPACT: Filter[] = ["all", "medicines", "low"]

/* ------------------------------------------------------------------ Products tab */

/**
 * Products: search by name, SKU, barcode or SFDA code; All · Medicines · Low · Out · Controlled; table Product (+ SKU / SFDA)
 * · Category · Price · Stock (O · M · J) · Status · Open; "Showing 7 of 2,418" + Show more. Mobile: 3 filters, rows.
 */
function ProductsList() {
  const t = useTranslations("stock.products")
  const tc = useTranslations("stock.category")
  const ta = useTranslations("stock.actions")
  const { b, money } = useStockText()
  const products = useProducts()
  const batches = useBatches()
  const f = stockFigures(products, batches)
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const { extra, more } = useShowMore(`${filter}|${query.trim()}`)
  const q = query.trim().toLowerCase()
  const match = (p: Product) =>
    !q || [p.name.en, p.sku, p.gtin ?? "", p.sfdaCode ?? ""].some((v) => v.toLowerCase().includes(q)) || p.name.ar.includes(query.trim())
  const inFilter = (p: Product) => {
    const s = productStatus(p, batches)
    if (filter === "medicines") return p.category === "medicines"
    if (filter === "low") return s.kind === "low"
    if (filter === "out") return s.kind === "out"
    if (filter === "controlled") return p.controlled
    return true
  }
  const rows = products.filter((p) => match(p) && inFilter(p))
  const shown = Math.min(FIRST_PAGE + extra, rows.length)
  // Without a search the totals are the catalogue's (2,418 · Low 12 · Out 3); a search looks through the loaded rows.
  const total = q ? rows.length : filter === "all" ? f.products : filter === "low" ? f.low : filter === "out" ? f.out : rows.length
  const label = (x: Filter) => (x === "low" ? t("filter.low", { n: f.low }) : x === "out" ? t("filter.out", { n: f.out }) : t(`filter.${x}`))
  const stockText = (p: Product) => BRANCHES.map((br) => branchStock(batches, p.id, br)).join(" · ")
  const list = rows.slice(0, shown)
  return (
    <Card flow="st-p-list" title={t("title")} description={t("sub", { n: num(f.products) })}>
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          data-flow="st-p-search"
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="xl:w-96"
        />
        <div data-flow="st-p-filter" className="hidden xl:ms-auto xl:block">
          <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter.label")} className="*:h-6" options={FILTERS.map((x) => ({ value: x, label: label(x) }))} />
        </div>
        <div data-flow="st-p-filter" className="xl:hidden">
          <Segmented
            size="sm"
            value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
            onValueChange={setFilter}
            aria-label={t("filter.label")}
            className="*:h-6 *:flex-1"
            options={FILTERS_COMPACT.map((x) => ({ value: x, label: label(x) }))}
          />
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon="box"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            <Button
              variant="outline"
              onClick={() => {
                setQuery("")
                setFilter("all")
              }}
            >
              {t("clear")}
            </Button>
          }
        />
      ) : (
        <>
          <Table
            head={[t("col.product"), t("col.category"), t("col.price"), t("col.stock"), t("col.status"), <span key="a" className="sr-only">{ta("open")}</span>]}
            cols={[undefined, "w-[13%]", "w-[11%]", "w-[15%]", "w-[15%]", "w-[96px]"]}
          >
            {list.map((p, i) => (
              <tr key={p.id}>
                <td className={TD}>
                  <ProductCell p={p} />
                </td>
                <td className={cn(TD, "truncate text-muted-foreground")}>{tc(p.category)}</td>
                <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{money(p.prices.counter)}</td>
                <td className={cn(TD, "whitespace-nowrap tabular-nums")}>
                  <bdi dir="ltr">{stockText(p)}</bdi>
                </td>
                <td className={TD}>
                  <ProductStatusBadge status={productStatus(p, batches)} />
                </td>
                <td className={cn(TD, "text-end")}>
                  <Button variant="outline" size="sm" asChild data-flow={i === 0 ? "st-p-open" : undefined}>
                    <Link href={productHref(p.id)} aria-label={t("open", { name: b(p.name) })}>
                      {ta("open")}
                    </Link>
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
          <MobileList>
            {list.map((p, i) => (
              <MobileRow
                key={p.id}
                icon="box"
                title={b(p.name)}
                sub={
                  <>
                    {money(p.prices.counter)} · <bdi dir="ltr">{stockText(p)}</bdi>
                  </>
                }
                badge={<ProductStatusBadge status={productStatus(p, batches)} />}
                href={productHref(p.id)}
                label={t("open", { name: b(p.name) })}
                flow={i === 0 ? "st-p-open" : undefined}
              />
            ))}
          </MobileList>
          <footer className="flex items-center gap-3">
            <span className="hidden flex-1 text-xs text-muted-foreground xl:block" aria-live="polite">
              {t("showing", { shown: num(shown), total: num(Math.max(total, shown)) })}
            </span>
            <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={() => more(Math.max(rows.length - shown, total - shown))} disabled={shown >= total}>
              {ta("showMore")}
            </Button>
          </footer>
        </>
      )}
    </Card>
  )
}

/** Products tab: Import · Add product. */
export function ProductsTab() {
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const [adding, setAdding] = React.useState(false)
  return (
    <StockFrame
      actions={
        stockCan("create") && (
          <>
            <Button variant="outline" onClick={() => toast.info(tt("importStarted"), { description: tt("importStartedText") })}>
              <Icon name="import" size={18} />
              {ta("import")}
            </Button>
            <Button onClick={() => setAdding(true)} data-flow="st-add-product">
              <Icon name="add" size={18} />
              {ta("addProduct")}
            </Button>
          </>
        )
      }
    >
      <ProductsList />
      {adding && <AddProductDialog onOpenChange={setAdding} />}
    </StockFrame>
  )
}

/* ------------------------------------------------------------------ Product page */

type Dlg = "adjust" | "order" | "move" | "prices" | "reorder" | null

function ProductHeader({ p }: { p: Product }) {
  const t = useTranslations("stock.product")
  const tc = useTranslations("stock.category")
  const ts = useTranslations("stock.products")
  const { b } = useStockText()
  const cat = p.sub ? `${tc(p.category)} › ${b(p.sub)}` : tc(p.category)
  const meta = [cat, p.rxOnly && t("rxOnly"), p.controlled && t("controlled"), p.coldChain && t("cold"), p.vatRate === 0 ? t("vat0") : t("vat15")].filter(Boolean).join(" · ")
  const chips = [ts("sku", { sku: p.sku }), p.sfdaCode && ts("sfda", { code: p.sfdaCode }), p.gtin && `GTIN ${p.gtin}`].filter(Boolean) as string[]
  return (
    <section data-flow="st-pp-header" className="flex items-center gap-4 rounded-xl border bg-card p-4 md:p-5">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
        <Icon name={p.category === "medicines" ? "drop" : "box"} size={24} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-xl font-semibold text-foreground">{b(p.fullName ?? p.name)}</h2>
        <p className="text-xs text-muted-foreground">{meta}</p>
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {chips.map((c) => (
            <Latin key={c} className="rounded-sm bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {c}
            </Latin>
          ))}
        </div>
      </div>
    </section>
  )
}

function ByBatch({ p }: { p: Product }) {
  const t = useTranslations("stock.product")
  const { branch, month } = useStockText()
  const batches = useBatches()
  const mine = batches.filter((x) => x.productId === p.id && x.qty > 0).sort((a, b) => BRANCHES.indexOf(a.branch) - BRANCHES.indexOf(b.branch) || fefo(a, b))
  return (
    <Card flow="st-pp-batches" title={t("byBatch")} description={t("byBatchSub", { n: num(totalStock(batches, p.id)) })}>
      {mine.length ? (
        <>
          <Table head={[t("col.batch"), t("col.branch"), t("col.expires"), t("col.qty"), t("col.status")]} cols={["w-[22%]", "w-[19%]", "w-[17%]", "w-[11%]", undefined]}>
            {mine.map((x) => (
              <tr key={x.id}>
                <td className={TD}>
                  <Latin>{x.batchNo}</Latin>
                </td>
                <td className={TD}>{branch(x.branch)}</td>
                <td className={cn(TD, "tabular-nums")}>{month(x.expiry)}</td>
                <td className={cn(TD, "tabular-nums")}>{num(x.qty)}</td>
                <td className={TD}>
                  <BatchBadge expiry={x.expiry} />
                </td>
              </tr>
            ))}
          </Table>
          <MobileList>
            {mine.map((x) => (
              <MobileRow
                key={x.id}
                icon="box"
                tone="muted"
                title={t("batchRow", { batch: `⁦${x.batchNo}⁩`, branch: branch(x.branch) })}
                sub={t("batchSub", { date: month(x.expiry), n: num(x.qty) })}
                badge={<BatchBadge expiry={x.expiry} />}
              />
            ))}
          </MobileList>
        </>
      ) : (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("noBatches")}</p>
      )}
    </Card>
  )
}

function Prices({ p, onEdit }: { p: Product; onEdit?: () => void }) {
  const t = useTranslations("stock.product")
  const ta = useTranslations("stock.actions")
  const { money } = useStockText()
  // SAR amounts without the unit, as drawn (the SFDA line above carries it).
  const v = (n: number) => n.toFixed(2)
  return (
    <Card
      flow="st-pp-prices"
      title={t("prices")}
      description={p.sfdaMaxPrice !== undefined ? t("sfdaMax", { amount: money(p.sfdaMaxPrice) }) : t("noSfdaMax")}
      action={
        onEdit && (
          <Button variant="outline" size="sm" onClick={onEdit} data-flow="st-prices-edit">
            {ta("edit")}
          </Button>
        )
      }
    >
      <StatGrid wide>
        <MiniStat label={t("price.counter")} value={v(p.prices.counter)} />
        <MiniStat label={t("price.online")} value={v(p.prices.online)} />
        <MiniStat label={t("price.business")} value={v(p.prices.business)} />
        <MiniStat label={t("price.cost")} value={v(p.prices.cost)} caption={t("margin", { n: margin(p) })} tone="success" />
      </StatGrid>
    </Card>
  )
}

function Reorder({ p, onEdit }: { p: Product; onEdit?: () => void }) {
  const t = useTranslations("stock.product")
  const ta = useTranslations("stock.actions")
  const { branch } = useStockText()
  return (
    <Card
      flow="st-pp-reorder"
      title={t("reorder")}
      description={t("perBranch")}
      action={
        onEdit && (
          <Button variant="outline" size="sm" onClick={onEdit} data-flow="st-reorder-edit">
            {ta("edit")}
          </Button>
        )
      }
    >
      <KvRows rows={BRANCHES.map((br) => [branch(br), t("rule", { point: p.reorder[br].point, qty: p.reorder[br].qty })])} />
    </Card>
  )
}

function Sold({ p }: { p: Product }) {
  const t = useTranslations("stock.product")
  const lasts = lastsDays(p, useBatches())
  return (
    <Card flow="st-pp-sold" title={t("sold")} description={t("last30")}>
      <StatGrid>
        <MiniStat label={t("unitsLabel")} value={num(p.sold30)} />
        <MiniStat label={t("perDay")} value={num(perDay(p))} caption={lasts !== undefined ? t("lasts", { n: lasts }) : undefined} tone={lasts !== undefined && lasts <= 14 ? "warning" : undefined} />
      </StatGrid>
    </Card>
  )
}

function Suppliers({ p }: { p: Product }) {
  const t = useTranslations("stock.product")
  const ts = useTranslations("stock")
  const { money, supplierName } = useStockText()
  if (!p.suppliers.length) return null
  const on = isTabEnabled("stock", "suppliers")
  return (
    <Card title={t("suppliers")}>
      <ul className="flex flex-col">
        {p.suppliers.map((s) => {
          const sub = [t("supplierRow", { cost: money(s.cost), days: ts("days", { n: s.leadDays }) }), s.main && t("main")].filter(Boolean).join(" · ")
          const body = (
            <>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{supplierName(s.supplierId)}</span>
                <span className="truncate text-xs text-muted-foreground">{sub}</span>
              </div>
              {on && <Icon name="arrow-right-1" size={20} className="text-muted-foreground" />}
            </>
          )
          return (
            <li key={s.supplierId} className="border-b last:border-b-0">
              {on ? (
                <Link href="/stock/suppliers" className="flex items-center gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  {body}
                </Link>
              ) : (
                <div className="flex items-center gap-3 py-3">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/**
 * Product page (`/stock/products/product?id=amlodipine-5`): header back · "Stock / Products" over the product; actions
 * Adjust stock · Order more. Desktop: header card, Stock by batch, Prices | Reorder, Sold, Suppliers. Tablet and mobile:
 * one column; mobile has the actions in the ⋯ menu (Adjust stock · Order more · Move to another branch).
 */
export function ProductPage() {
  const t = useTranslations("stock.product")
  const ta = useTranslations("stock.actions")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.stock")
  const { b } = useStockText()
  const id = useSearchParams().get("id") ?? ""
  const p = useProduct(id)
  const [dlg, setDlg] = React.useState<Dlg>(null)
  const close = (o: boolean) => !o && setDlg(null)
  const crumbs = [
    { label: tn("stock"), href: "/stock" },
    { label: tt("products"), href: PRODUCTS_HREF },
  ]
  if (!p) {
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={PRODUCTS_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="box"
              title={t("notFound")}
              description={t("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={PRODUCTS_HREF}>{t("back")}</Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  const canEdit = stockCan("edit")
  const canOrder = stockCan("create") && isTabEnabled("stock", "purchasing")
  const canMove = stockCan("create") && isTabEnabled("stock", "transfers")
  const mainSupplier = p.suppliers.find((s) => s.main) ?? p.suppliers[0]
  return (
    <>
      <PageTitle title={b(p.short)} crumbs={crumbs} back={PRODUCTS_HREF} />
      <MobilePageBar
        back={PRODUCTS_HREF}
        title={b(p.short)}
        flow="st-pp-more"
        items={[
          canEdit && { key: "adjust", icon: "box" as const, label: ta("adjust"), onSelect: () => setDlg("adjust"), flow: "st-adjust" },
          canOrder && { key: "order", icon: "truck" as const, label: ta("orderMore"), onSelect: () => setDlg("order"), flow: "st-order-more" },
          canMove && { key: "move", icon: "arrow-swap-horizontal" as const, label: ta("moveBranch"), onSelect: () => setDlg("move"), flow: "st-move-branch" },
        ].filter((x): x is Exclude<typeof x, false> => !!x)}
      />
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              {canEdit && (
                <Button variant="outline" onClick={() => setDlg("adjust")} data-flow="st-adjust">
                  {ta("adjust")}
                </Button>
              )}
              {canOrder && (
                <Button onClick={() => setDlg("order")} data-flow="st-order-more">
                  {ta("orderMore")}
                </Button>
              )}
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <ProductHeader p={p} />
            <ByBatch p={p} />
            <Prices p={p} onEdit={canEdit ? () => setDlg("prices") : undefined} />
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Reorder p={p} onEdit={canEdit ? () => setDlg("reorder") : undefined} />
            <Sold p={p} />
            <Suppliers p={p} />
          </div>
        </div>
      </PageContainer>
      {dlg === "adjust" && <AdjustDialog productId={p.id} branch={HOME_BRANCH} onOpenChange={close} />}
      {dlg === "order" && <PoDialog init={{ supplierId: mainSupplier?.supplierId, branch: HOME_BRANCH }} onOpenChange={close} />}
      {dlg === "move" && <TransferDialog init={{ productId: p.id }} onOpenChange={close} />}
      {dlg === "prices" && <PricesDialog productId={p.id} onOpenChange={close} />}
      {dlg === "reorder" && <ReorderDialog productId={p.id} onOpenChange={close} />}
    </>
  )
}
