"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { ApiError, exportPharmacyProducts, getPharmacyLookups, listPharmacyProducts, type ApiPharmacyLookups, type ApiPharmacyProduct, type ApiPharmacyRx, type ApiPharmacyTiles, type ApiStockCategory } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { can } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { usePaged } from "@/modules/stock/use-paged"
import { PharmacyFrame } from "./frame"
import { productHref } from "./href"
import { Cap, Card, Chip, KpiGrid, Note, NUM, PnlCell, TD, Table, XL, expiryTone, num, usePharmacyText } from "./parts"
import { expiryBucket } from "./rules"

/** The two forms, loaded when their button is pressed. */
const ReceiveBatchLive = dynamic(() => import("./receive-batch-live").then((m) => m.ReceiveBatchLive), { ssr: false })
const AddPharmacyProductLive = dynamic(() => import("./add-product-live").then((m) => m.AddPharmacyProductLive), { ssr: false })

/** The server gives 7 rows first, then 20 with each Show more. */
const FIRST = 7
const MORE = 20

/** Branches, categories and suppliers, asked for once per visit to the page. */
function useLookups() {
  const [data, setData] = React.useState<ApiPharmacyLookups | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getPharmacyLookups(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setData(res.data)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [tick])
  return { data, failed, reload: () => setTick((n) => n + 1) }
}

/** The rows as grey bars while the first page loads. */
function RowsSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2">
      <Skeleton className="hidden h-10 md:block" />
      {Array.from({ length: FIRST }, (_, i) => (
        <Skeleton key={i} className="h-14" />
      ))}
    </div>
  )
}

/**
 * Pharmacy · Products on the API: the tiles count the whole catalogue, the search and the filters run on the server. Avg sold, P&L and the profit tile
 * are those of the last 30 days. A row opens the product.
 */
export function PharmacyProductsLive() {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.products")
  const tl = useTranslations("pharmacy.products.live")
  const tt = useTranslations("pharmacy.toast")
  const locale = useLocale()
  const router = useRouter()
  const { money, n2, packMonth, pct, ar } = usePharmacyText()
  const lookups = useLookups()
  const [tiles, setTiles] = React.useState<ApiPharmacyTiles | null>(null)
  const [dlg, setDlg] = React.useState<"receive" | "add" | null>(null)
  // A product just added here: Receive batch opens on it (its first batch).
  const [added, setAdded] = React.useState<number>()
  const [query, setQuery] = React.useState("")
  const [sup, setSup] = React.useState("all")
  const [cat, setCat] = React.useState<ApiStockCategory | "all">("all")
  const [rx, setRx] = React.useState<ApiPharmacyRx>("all")
  const [filters, setFilters] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  // Goes up after a save: the list and its tiles are asked for again.
  const [version, setVersion] = React.useState(0)
  const tilesOf = React.useRef(-1)

  const q = query.trim()
  const view = React.useMemo(() => ({ q, supplier_id: sup === "all" ? null : Number(sup), category: cat === "all" ? null : cat, rx }), [q, sup, cat, rx])
  const load = React.useCallback(
    async (page: number, signal: AbortSignal) => {
      const res = await listPharmacyProducts({ ...view, offset: page === 1 ? 0 : FIRST + (page - 2) * MORE, tiles: page === 1 && tilesOf.current !== version }, signal)
      if (res.meta.tiles && !signal.aborted) {
        tilesOf.current = version
        setTiles(res.meta.tiles)
      }
      return { data: res.data, meta: { page, last_page: res.meta.more ? page + 1 : page, total: res.meta.total } }
    },
    [view, version]
  )
  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiPharmacyProduct, Awaited<ReturnType<typeof load>>>(load, q ? 250 : 0)

  const look = lookups.data
  const failed = phase === "error" || lookups.failed
  const ready = !failed && phase === "ready" && look !== null
  const total = meta?.total ?? 0
  const side = (v: { name_en: string; name_ar: string }) => (ar ? v.name_ar : v.name_en)
  const supplierOf = (id: string) => look?.suppliers.find((s) => String(s.id) === id)
  const canAdd = can("pharmacy", "create")
  const saved = () => setVersion((n) => n + 1)
  const sub = (p: ApiPharmacyProduct) => tp("sub", { cat: (ar ? p.sub_ar : p.sub_en) ?? t(`category.${p.category}`), rx: p.cold_chain ? tp("fridge") : p.rx ? tp("rxWord") : tp("otcWord") })
  const tone = (iso: string) => expiryTone(look ? expiryBucket({ expiry: iso }, look.today) : "later")

  const download = () => {
    if (exporting || !look) return
    setExporting(true)
    const file = `pharmacy-products-${look.today}.csv`
    exportPharmacyProducts(view, locale).then(
      (blob) => {
        setExporting(false)
        saveBlob(blob, file)
        toast.success(tt("exported", { file }), { description: tl("exportedText") })
      },
      (e: unknown) => {
        setExporting(false)
        if (e instanceof ApiError && e.code === "export_too_large") toast.warning(tl("exportTooLarge"), { description: tl("exportTooLargeText") })
        else toast.error(tl("exportFailed"), { retry: download })
      }
    )
  }

  /** A figure of a tile: a grey bar until it is known, a dash when it could not be loaded. */
  const figure = (v: (x: ApiPharmacyTiles) => React.ReactNode) => (tiles ? v(tiles) : phase === "error" ? "—" : <Skeleton className="h-7 w-24" />)

  return (
    <PharmacyFrame
      tab="products"
      actions={
        <>
          {can("pharmacy", "export") && (
            <Button variant="outline" className="max-xl:hidden" onClick={download} disabled={exporting || !look}>
              <Icon name="export" size={16} />
              {t("actions.export")}
            </Button>
          )}
          {canAdd && (
            <Button variant="outline" onClick={() => setDlg("receive")} disabled={!look}>
              <Icon name="box-add" size={16} />
              {t("actions.receive")}
            </Button>
          )}
          {canAdd && (
            <Button onClick={() => setDlg("add")} disabled={!look}>
              <Icon name="add" size={16} />
              {t("actions.addProduct")}
            </Button>
          )}
        </>
      }
    >
      <KpiGrid>
        <StatCard icon="box" tile="accent" label={tp("kpi.products")} value={figure((x) => num(x.products))} caption={tiles && <Cap tone="warning">{tp("kpi.productsCap", { n: num(tiles.low) })}</Cap>} />
        <StatCard
          icon="timer-1"
          tile="warning"
          label={tp("kpi.near")}
          value={figure((x) => tp("kpi.nearVal", { n: num(x.near.batches) }))}
          caption={tiles && <Cap tone="warning">{tp("kpi.nearCap", { amount: money(tiles.near.cost, { whole: true }) })}</Cap>}
        />
        <StatCard icon="wallet-money" tile="accent" label={tp("kpi.value")} value={figure((x) => money(x.stock.cost, { whole: true }))} caption={tiles && tp("kpi.valueCap", { amount: money(tiles.stock.sells, { whole: true }) })} />
        <StatCard
          icon="trend-up"
          tile="success"
          label={tp("kpi.profit")}
          value={figure((x) => money(Math.round(x.profit_30.amount), { whole: true }))}
          caption={tiles && <Cap tone={tiles.profit_30.amount < 0 ? "destructive" : "success"}>{tp("kpi.profitCap", { pct: tiles.profit_30.margin === null ? "—" : pct(tiles.profit_30.margin) })}</Cap>}
        />
      </KpiGrid>
      <Card title={tp("title")} description={tp("text")}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="flex gap-2 xl:flex-1">
            <Input aria-label={tp("search")} placeholder={tp("search")} maxLength={100} value={query} onChange={(e) => setQuery(e.target.value)} startIcon={<Icon name="search-normal-1" size={16} />} className="flex-1" />
            <Button variant="outline" size="icon" className="xl:hidden" aria-label={t("actions.filters")} aria-expanded={filters} onClick={() => setFilters((f) => !f)}>
              <Icon name="filter" size={16} />
            </Button>
          </div>
          <div className={cn("flex-col gap-2 sm:flex-row sm:items-center xl:flex", filters ? "flex" : "hidden")}>
            <Select value={sup} onValueChange={setSup}>
              <SelectTrigger className="w-full sm:w-auto sm:min-w-32" aria-label={tp("allSuppliers")}>
                <SelectValue>{sup === "all" ? tp("allSuppliers") : side(supplierOf(sup) ?? { name_en: "", name_ar: "" })}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tp("allSuppliers")}</SelectItem>
                {look?.suppliers.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    {side(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={cat} onValueChange={(v) => setCat(v as ApiStockCategory | "all")}>
              <SelectTrigger className="w-full sm:w-auto sm:min-w-32" aria-label={tp("allCategories")}>
                <SelectValue>{cat === "all" ? tp("allCategories") : t(`category.${cat}`)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tp("allCategories")}</SelectItem>
                {look?.categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {t(`category.${c}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Segmented<ApiPharmacyRx>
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
        {failed ? (
          <EmptyState
            icon="danger"
            title={tl("errorTitle")}
            description={tl("errorText")}
            className="py-10"
            actions={
              <Button
                variant="outline"
                onClick={() => {
                  if (lookups.failed) lookups.reload()
                  if (phase === "error") reload()
                }}
              >
                {tl("retry")}
              </Button>
            }
          />
        ) : !ready ? (
          <RowsSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState icon="search-normal-1" title={tp("emptyTitle")} description={tp("empty")} className="py-10" />
        ) : (
          <>
            <Table
              head={[tp("col.product"), tp("col.supplier"), tp("col.batches"), tp("col.stock"), tp("col.avgCost"), tp("col.price"), tp("col.avgSold"), tp("col.pnl"), tp("col.next")]}
              from="md"
              cols={["w-[17%]", "w-[16%]", "w-[7%] num xl", "w-[8%] num", "w-[8%] num xl", "w-[8%] num xl", "w-[8%] num xl", "w-[10%] num", "w-[11%]"]}
            >
              {rows.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-muted/40" onClick={() => router.push(productHref(String(p.id)))}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Link href={productHref(String(p.id))} className="text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={(e) => e.stopPropagation()}>
                        {side(p)}
                      </Link>
                      <span className="text-xs text-muted-foreground">{sub(p)}</span>
                    </div>
                  </td>
                  <td className={TD}>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm text-foreground">{p.supplier ? side(p.supplier) : "—"}</span>
                      {p.more_suppliers > 0 && <span className="text-xs text-muted-foreground">{tp("moreSuppliers", { n: p.more_suppliers })}</span>}
                    </div>
                  </td>
                  <td className={cn(TD, NUM, XL)}>{num(p.open_batches)}</td>
                  <td className={cn(TD, NUM)}>
                    <div className="flex flex-col items-end gap-0.5">
                      <span>{num(p.in_stock)}</span>
                      {p.low && <span className="text-xs text-warning">{tp("low")}</span>}
                    </div>
                  </td>
                  <td className={cn(TD, NUM, XL)}>{p.avg_cost !== null ? n2(p.avg_cost) : "—"}</td>
                  <td className={cn(TD, NUM, XL)}>{p.price !== null ? n2(p.price) : "—"}</td>
                  <td className={cn(TD, NUM, XL)}>{p.avg_sold !== null ? n2(p.avg_sold) : "—"}</td>
                  <td className={cn(TD, NUM)}>{p.profit_30 !== null ? <PnlCell value={p.profit_30} /> : "—"}</td>
                  <td className={TD}>
                    {p.next ? (
                      <div className="flex flex-col gap-1">
                        <Chip tone={tone(p.next.expires_on)} dot>
                          {p.next.batch_no}
                        </Chip>
                        <span className="text-xs text-muted-foreground tabular-nums">{tp("exp", { month: packMonth(p.next.expires_on) })}</span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">{tp("noBatch")}</span>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <ul className="flex flex-col overflow-hidden rounded-lg border md:hidden">
              {rows.map((p) => (
                <li key={p.id} className="border-b last:border-b-0">
                  <Link href={productHref(String(p.id))} className="flex items-start gap-3 px-3.5 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                      <span className="text-sm font-medium text-foreground">{side(p)}</span>
                      <span className="text-xs text-muted-foreground">{tp("mobileLine", { supplier: p.supplier ? side(p.supplier) : "—", n: p.open_batches, stock: num(p.in_stock) })}</span>
                      {p.next ? (
                        <Chip tone={tone(p.next.expires_on)} dot>
                          {`${p.next.batch_no} · ${packMonth(p.next.expires_on)}`}
                        </Chip>
                      ) : (
                        <span className="text-xs text-muted-foreground">{tp("noBatch")}</span>
                      )}
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                      <bdi>{p.price !== null ? money(p.price) : "—"}</bdi>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex flex-col items-center gap-2">
              {meta && meta.page < meta.last_page && (
                <Button variant="outline" onClick={showMore} disabled={more}>
                  {t("actions.showMore")}
                </Button>
              )}
              {moreFailed && (
                <p role="alert" className="text-xs text-destructive">
                  {tl("moreFailed")}
                </p>
              )}
              <p className="text-xs text-muted-foreground tabular-nums">{tp("showing", { shown: num(rows.length), total: num(total) })}</p>
            </div>
          </>
        )}
        <Note>{tp("note")}</Note>
      </Card>
      {dlg === "receive" && look && <ReceiveBatchLive lookups={look} productId={added} onSaved={saved} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg === "add" && look && (
        <AddPharmacyProductLive
          lookups={look}
          onSaved={(p) => {
            setAdded(p.id)
            saved()
          }}
          onOpenChange={(o) => !o && setDlg(null)}
        />
      )}
    </PharmacyFrame>
  )
}
