"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { getStockLookups, listStockProducts, type ApiStockBranch, type ApiStockProduct, type ApiStockProductFilter } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney } from "@/modules/billing/money"
import { StockFrame, stockCan } from "./frame"
import { Card, Latin, MobileList, MobileRow, Table, TD, num } from "./parts"
import { usePaged } from "./use-paged"

/** The Add product form, loaded when the button is pressed. */
const AddProductLive = dynamic(() => import("./add-product-live").then((m) => m.AddProductLive), { ssr: false })

const FILTERS: ApiStockProductFilter[] = ["all", "medicines", "low", "out", "controlled"]
const FILTERS_COMPACT: ApiStockProductFilter[] = ["all", "medicines", "low"]
/** The stock column names this many branches, then "+{n}" (D10). */
const BRANCHES_SHOWN = 3
const COLS = [undefined, "w-[13%]", "w-[11%]", "w-[15%]", "w-[15%]", "w-[96px]"]

/** The letter a branch goes by in the column title: "O" for Olaya, «ع» for العليا (without the article). */
const initial = (name: string) => name.trim().replace(/^ال(?=.)/, "").charAt(0).toUpperCase()

/** The branches of the stock column, asked for once per visit to the page. */
function useBranches() {
  const [branches, setBranches] = React.useState<ApiStockBranch[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getStockLookups(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setBranches(res.data.branches)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [tick])
  return { branches, failed, reload: () => setTick((n) => n + 1) }
}

/** Product name + SKU / SFDA line (table cell). */
function ProductCellLive({ p, name }: { p: ApiStockProduct; name: string }) {
  const t = useTranslations("stock.products")
  const ar = useLocale() === "ar"
  const tags = [t("sku", { sku: p.sku }), p.sfda_code && t("sfda", { code: p.sfda_code })].filter(Boolean).join(" · ")
  const extra = [p.cold_chain && t("cold"), p.controlled && t("controlled")].filter(Boolean).join(" · ")
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-sm text-foreground">{name}</span>
      <span className="truncate text-xs text-muted-foreground">
        {extra && ar && `${extra} · `}
        <Latin>{tags}</Latin>
        {extra && !ar && ` · ${extra}`}
      </span>
    </div>
  )
}

function StatusLive({ p, branches }: { p: ApiStockProduct; branches: ApiStockBranch[] }) {
  const t = useTranslations("stock.status.product")
  const ar = useLocale() === "ar"
  const { kind, branch_id } = p.status
  const br = branches.find((b) => b.id === branch_id)
  return (
    <StatusBadge tone={kind === "out" ? "destructive" : kind === "low" ? "warning" : "success"}>
      {kind === "ok" ? t("ok") : t(kind, { branch: br ? (ar ? br.name_ar : br.name_en) : "" })}
    </StatusBadge>
  )
}

/** The rows as grey bars while the first page loads. */
function RowsSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2">
      <Skeleton className="hidden h-10 xl:block" />
      {Array.from({ length: 7 }, (_, i) => (
        <Skeleton key={i} className="h-14" />
      ))}
    </div>
  )
}

/**
 * Products on the API: search and filters run on the server, 20 rows a page; "Low" and "Out" count the whole catalogue. `added` are products saved on this
 * visit: they stay on top of the unfiltered list, so a new product shows at once wherever its name sorts.
 */
function ProductsListLive({ added, version }: { added: ApiStockProduct[]; version: number }) {
  const t = useTranslations("stock.products")
  const tl = useTranslations("stock.products.live")
  const tc = useTranslations("stock.category")
  const ta = useTranslations("stock.actions")
  const tv = useTranslations("common.availability")
  const locale = useLocale()
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<ApiStockProductFilter>("all")
  const q = query.trim()
  const lookups = useBranches()
  // `version` goes up when a product was added: the list and its figures are asked for again.
  const load = React.useCallback((page: number, signal: AbortSignal) => (void version, listStockProducts({ filter, q, page }, signal)), [filter, q, version])
  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiStockProduct, Awaited<ReturnType<typeof listStockProducts>>>(load, q ? 250 : 0)

  const branches = lookups.branches ?? []
  const named = branches.slice(0, BRANCHES_SHOWN)
  const left = branches.length - named.length
  const side = (v: { name_en: string; name_ar: string }) => (locale === "ar" ? v.name_ar : v.name_en)
  const withMore = (s: string) => (left > 0 ? `${s} ${tl("more", { n: left })}` : s)
  const failed = phase === "error" || lookups.failed
  const ready = !failed && phase === "ready" && lookups.branches !== null
  const pinned = filter === "all" && !q ? added : []
  const list = [...pinned, ...rows.filter((r) => !pinned.some((p) => p.id === r.id))]
  const total = meta?.total ?? 0
  const totals = meta?.totals
  const label = (x: ApiStockProductFilter) =>
    x === "low" ? t("filter.low", { n: totals ? num(totals.low) : "…" }) : x === "out" ? t("filter.out", { n: totals ? num(totals.out) : "…" }) : t(`filter.${x}`)
  const stockText = (p: ApiStockProduct) =>
    named
      .map((br) => {
        const qty = p.stock.find((s) => s.branch_id === br.id)?.qty
        return qty === null || qty === undefined ? "—" : num(qty)
      })
      .join(" · ")

  return (
    <Card
      title={t("title")}
      description={
        ready && totals ? (
          tl("sub", { n: num(totals.all), branches: withMore(named.map(side).join(" · ")) })
        ) : failed ? undefined : (
          <span aria-hidden className="inline-block h-3 w-56 animate-pulse rounded-sm bg-muted align-middle motion-reduce:animate-none" />
        )
      }
    >
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
        <Input
          type="search"
          value={query}
          maxLength={100}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="xl:w-96"
        />
        <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter.label")} className="hidden xl:ms-auto xl:flex *:h-6" options={FILTERS.map((x) => ({ value: x, label: label(x) }))} />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 xl:hidden"
          options={FILTERS_COMPACT.map((x) => ({ value: x, label: label(x) }))}
        />
      </div>
      {failed ? (
        <EmptyState
          icon="danger"
          title={tl("errorTitle")}
          description={tl("errorText")}
          className="py-12"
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
      ) : list.length === 0 ? (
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
            head={[
              t("col.product"),
              t("col.category"),
              t("col.price"),
              tl("stock", { initials: withMore(named.map((br) => initial(side(br))).join(" · ")) }),
              t("col.status"),
              <span key="a" className="sr-only">
                {ta("open")}
              </span>,
            ]}
            cols={COLS}
          >
            {list.map((p) => (
              <tr key={p.id}>
                <td className={TD}>
                  <ProductCellLive p={p} name={side(p)} />
                </td>
                <td className={cn(TD, "truncate text-muted-foreground")}>{tc(p.category)}</td>
                <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{formatMoney(p.price, locale)}</td>
                <td className={cn(TD, "whitespace-nowrap tabular-nums")}>
                  <bdi dir="ltr">{stockText(p)}</bdi>
                </td>
                <td className={TD}>
                  <StatusLive p={p} branches={branches} />
                </td>
                {/* The product page is not on the API yet. */}
                <td className={cn(TD, "text-end")}>
                  <Unavailable reason="notAvailable">
                    <Button variant="outline" size="sm" disabled aria-label={t("open", { name: side(p) })}>
                      {ta("open")}
                    </Button>
                  </Unavailable>
                </td>
              </tr>
            ))}
          </Table>
          <MobileList>
            {list.map((p) => (
              <MobileRow
                key={p.id}
                icon="box"
                title={side(p)}
                sub={
                  <>
                    {formatMoney(p.price, locale)} · <bdi dir="ltr">{stockText(p)}</bdi>
                  </>
                }
                badge={
                  <>
                    <StatusLive p={p} branches={branches} />
                    <span className="text-xs text-muted-foreground">{tv("notAvailable")}</span>
                  </>
                }
                end={
                  <Button variant="ghost" size="icon-sm" disabled aria-label={t("open", { name: side(p) })}>
                    <Icon name="arrow-right-1" size={24} />
                  </Button>
                }
              />
            ))}
          </MobileList>
          {moreFailed && (
            <p role="alert" className="text-xs text-muted-foreground">
              {tl("moreFailed")}
            </p>
          )}
          <footer className="flex items-center gap-3">
            <span className="hidden flex-1 text-xs text-muted-foreground xl:block" aria-live="polite">
              {t("showing", { shown: num(list.length), total: num(Math.max(total, list.length)) })}
            </span>
            <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={showMore} disabled={more || !meta || meta.page >= meta.last_page}>
              {ta("showMore")}
            </Button>
          </footer>
        </>
      )}
    </Card>
  )
}

/** Stock > Products on the API: Import is switched off (products come in by command), Add product shows to who holds `stock.create`. */
export function ProductsTabLive() {
  const ta = useTranslations("stock.actions")
  const [adding, setAdding] = React.useState(false)
  const [added, setAdded] = React.useState<ApiStockProduct[]>([])
  return (
    <StockFrame
      actions={
        stockCan("create") && (
          <>
            <Unavailable reason="notAvailable" className="max-md:flex-1">
              <Button variant="outline" disabled className="max-md:w-full">
                <Icon name="import" size={18} />
                {ta("import")}
              </Button>
            </Unavailable>
            <Button onClick={() => setAdding(true)}>
              <Icon name="add" size={18} />
              {ta("addProduct")}
            </Button>
          </>
        )
      }
    >
      <ProductsListLive added={added} version={added.length} />
      {adding && <AddProductLive onOpenChange={setAdding} onSaved={(p) => setAdded((old) => [p, ...old])} />}
    </StockFrame>
  )
}
