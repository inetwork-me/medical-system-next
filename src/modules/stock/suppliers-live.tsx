"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { isTabEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { listStockSuppliers, type ApiStockSupplier, type ApiStockSupplierList } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { FILL_RATE_WARN } from "./data"
import { StockFrame, stockCan } from "./frame"
import { Card, MobileList, MobileRow, Table, TD, num } from "./parts"
import { usePaged } from "./use-paged"

/** The Add supplier form, loaded when the button is pressed. */
const AddSupplierLive = dynamic(() => import("./add-supplier-live").then((m) => m.AddSupplierLive), { ssr: false })

/** The New purchase order form, loaded when Order is pressed. */
const OrderDialogLive = dynamic(() => import("./order-dialog-live").then((m) => m.OrderDialogLive), { ssr: false })

const COLS = [undefined, "w-[11%]", "w-[11%]", "w-[14%]", "w-[96px]"]
const SKELETON_ROWS = 7

/**
 * Suppliers on the API, 20 a page. Delivers in and Fill rate show a dash without a delivery in 90 days, We owe until supplier bills are in the system.
 * `added` are suppliers saved on this visit: they stay on top, so a new one shows at once wherever its name sorts.
 */
function SuppliersListLive({ added, version }: { added: ApiStockSupplier[]; version: number }) {
  const t = useTranslations("stock.suppliers")
  const tl = useTranslations("stock.suppliers.live")
  const tp = useTranslations("stock.products")
  const ta = useTranslations("stock.actions")
  const ts = useTranslations("stock")
  const tv = useTranslations("common.availability")
  const ar = useLocale() === "ar"
  const canOrder = stockCan("create") && isTabEnabled("stock", "purchasing")
  const [ordering, setOrdering] = React.useState<number | null>(null)
  // `version` goes up when a supplier was added: the list is asked for again.
  const load = React.useCallback((page: number, signal: AbortSignal) => (void version, listStockSuppliers(page, signal)), [version])
  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiStockSupplier, ApiStockSupplierList>(load, 0)
  const list = [...added, ...rows.filter((r) => !added.some((a) => a.id === r.id))]

  const name = (s: ApiStockSupplier) => (ar ? s.name_ar : s.name_en)
  const about = (s: ApiStockSupplier) => {
    const what = ar ? s.about_ar : s.about_en
    return what ? t("about", { about: what, n: num(s.products) }) : tl("products", { n: num(s.products) })
  }
  const days = (s: ApiStockSupplier) => (s.delivers_in === null ? "—" : ts("days", { n: s.delivers_in }))
  const order = (s: ApiStockSupplier) =>
    canOrder && (
      <Button variant="outline" size="sm" onClick={() => setOrdering(s.id)}>
        {ta("order")}
      </Button>
    )
  const rate = (s: ApiStockSupplier) => (s.fill_rate === null ? "—" : tl("rate", { rate: s.fill_rate }))

  return (
    <Card title={t("title")} description={t("sub")}>
      {phase === "error" ? (
        <EmptyState
          icon="danger"
          title={tl("errorTitle")}
          description={tl("errorText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={reload}>
              {tl("retry")}
            </Button>
          }
        />
      ) : (
        <>
          <Table
            head={[
              t("col.supplier"),
              t("col.deliversIn"),
              t("col.fillRate"),
              t("col.weOwe"),
              <span key="a" className="sr-only">
                {ta("order")}
              </span>,
            ]}
            cols={COLS}
          >
            {phase === "loading"
              ? Array.from({ length: SKELETON_ROWS }, (_, i) => (
                  <tr key={i} aria-hidden>
                    <td colSpan={COLS.length} className={TD}>
                      <Skeleton className="h-8" />
                    </td>
                  </tr>
                ))
              : list.map((s) => (
                  <tr key={s.id}>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm text-foreground">{name(s)}</span>
                        <span className="truncate text-xs text-muted-foreground">{about(s)}</span>
                      </div>
                    </td>
                    <td className={TD}>{days(s)}</td>
                    <td className={cn(TD, "tabular-nums", s.fill_rate !== null && s.fill_rate < FILL_RATE_WARN && "text-warning")}>{rate(s)}</td>
                    <td className={TD}>
                      <div className="flex flex-col gap-0.5">
                        <span>—</span>
                        <span className="text-xs text-muted-foreground">{tv("notAvailable")}</span>
                      </div>
                    </td>
                    <td className={cn(TD, "text-end")}>{order(s)}</td>
                  </tr>
                ))}
          </Table>
          {phase === "loading" ? (
            <div aria-hidden className="flex flex-col gap-2 xl:hidden">
              {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : (
            <>
              <MobileList>
                {list.map((s) => (
                  <MobileRow
                    key={s.id}
                    icon="truck"
                    title={name(s)}
                    sub={tl("rowSub", { days: days(s), rate: rate(s), owed: "—" })}
                    badge={
                      <span className="text-xs text-muted-foreground">
                        {t("col.weOwe")}: {tv("notAvailable")}
                      </span>
                    }
                    end={order(s) || undefined}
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
                  {tp("showing", { shown: num(list.length), total: num(Math.max(meta?.total ?? 0, list.length)) })}
                </span>
                <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={showMore} disabled={more || !meta || meta.page >= meta.last_page}>
                  {ta("showMore")}
                </Button>
              </footer>
            </>
          )}
        </>
      )}
      {ordering !== null && <OrderDialogLive supplierId={ordering} onOpenChange={(o) => !o && setOrdering(null)} />}
    </Card>
  )
}

/** Stock > Suppliers on the API: Add supplier and Order show to who holds `stock.create`. */
export function SuppliersTabLive() {
  const ta = useTranslations("stock.actions")
  const [adding, setAdding] = React.useState(false)
  const [added, setAdded] = React.useState<ApiStockSupplier[]>([])
  return (
    <StockFrame
      actions={
        stockCan("create") && (
          <Button onClick={() => setAdding(true)}>
            <Icon name="add" size={18} />
            {ta("addSupplier")}
          </Button>
        )
      }
    >
      <SuppliersListLive added={added} version={added.length} />
      {adding && <AddSupplierLive onOpenChange={setAdding} onSaved={(s) => setAdded((old) => [s, ...old])} />}
    </StockFrame>
  )
}
