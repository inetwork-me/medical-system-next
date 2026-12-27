"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { listStockOrders, type ApiStockOrder, type ApiStockOrderList } from "@/lib/api"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney } from "@/modules/billing/money"
import { poHref } from "./frame"
import { keepOpenOrders } from "./open-orders"
import { Card, Latin, MobileList, MobileRow, PoStatusBadge, Table, TD, ltr, num, orderNo } from "./parts"
import { usePaged } from "./use-paged"

const COLS = [undefined, "w-[22%]", "w-[14%]", "w-[18%]", "w-[96px]"]
const SKELETON_ROWS = 7
const BADGE = { draft: "draft", awaiting_approval: "awaitingApproval", sent: "sent", partly_received: "partlyReceived", received: "received" } as const

/** The purchase orders of the API, 20 a page: open ones first, then the newest. */
export function useOrders() {
  const load = React.useCallback((page: number, signal: AbortSignal) => listStockOrders(page, signal), [])
  const list = usePaged<ApiStockOrder, ApiStockOrderList>(load, 0)
  const open = list.meta?.open
  React.useEffect(() => {
    if (open !== undefined) keepOpenOrders(open)
  }, [open])
  return list
}

/** Purchase orders card of the Purchasing tab and the overview. `first` rows show until Show more is used. */
export function OrdersCardLive({ list, first = Infinity }: { list: ReturnType<typeof useOrders>; first?: number }) {
  const t = useTranslations("stock.pos")
  const tl = useTranslations("stock.pos.live")
  const ts = useTranslations("stock")
  const ta = useTranslations("stock.actions")
  const tp = useTranslations("stock.products")
  const locale = useLocale()
  const ar = locale === "ar"
  const { rows, meta, phase, more, moreFailed, showMore, reload } = list
  const [all, setAll] = React.useState(false)
  const shown = all ? rows : rows.slice(0, first)
  const hidden = shown.length < rows.length
  // The rows the first page already brought come first, then the next page is asked for.
  const next = () => (hidden ? setAll(true) : showMore())

  const loading = phase === "loading"
  const name = (v: { name_en: string; name_ar: string }) => (ar ? v.name_ar : v.name_en)
  const items = (x: ApiStockOrder) => t("itemsAt", { items: ts("items", { n: x.items }), branch: name(x.branch) })
  const total = (x: ApiStockOrder) => (x.total === null ? "—" : formatMoney(x.total, locale, { whole: true }))
  const badge = (x: ApiStockOrder) => <PoStatusBadge po={{ status: BADGE[x.status], suggested: x.suggested }} />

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
              t("col.order"),
              t("col.items"),
              t("col.total"),
              t("col.status"),
              <span key="a" className="sr-only">
                {ta("open")}
              </span>,
            ]}
            cols={COLS}
          >
            {loading
              ? Array.from({ length: Math.min(first, SKELETON_ROWS) }, (_, i) => (
                  <tr key={i} aria-hidden>
                    <td colSpan={COLS.length} className={TD}>
                      <Skeleton className="h-9" />
                    </td>
                  </tr>
                ))
              : shown.map((x) => (
                  <tr key={x.id}>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm text-foreground">{name(x.supplier)}</span>
                        <Latin className="self-start text-xs text-muted-foreground">{orderNo(x)}</Latin>
                      </div>
                    </td>
                    <td className={cn(TD, "truncate text-muted-foreground")}>{items(x)}</td>
                    <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{total(x)}</td>
                    <td className={TD}>{badge(x)}</td>
                    <td className={cn(TD, "text-end")}>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={poHref(String(x.id))} aria-label={t("open", { no: x.number ?? name(x.supplier) })}>
                          {ta("open")}
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
          </Table>
          {loading ? (
            <div aria-hidden className="flex flex-col gap-2 xl:hidden">
              {Array.from({ length: Math.min(first, SKELETON_ROWS) }, (_, i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : (
            <>
              <MobileList>
                {shown.map((x) => (
                  <MobileRow
                    key={x.id}
                    icon="truck"
                    title={name(x.supplier)}
                    sub={t("rowSub", { no: ltr(orderNo(x)), total: total(x) })}
                    badge={badge(x)}
                    href={poHref(String(x.id))}
                    label={t("open", { no: x.number ?? name(x.supplier) })}
                  />
                ))}
              </MobileList>
              {moreFailed && (
                <p role="alert" className="text-xs text-muted-foreground">
                  {tl("moreFailed")}
                </p>
              )}
              <footer className="flex items-center gap-3">
                <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
                  {tp("showing", { shown: num(shown.length), total: num(meta?.total ?? rows.length) })}
                </span>
                <Button variant="outline" size="sm" onClick={next} disabled={hidden ? false : more || !meta || meta.page >= meta.last_page}>
                  {ta("showMore")}
                </Button>
              </footer>
            </>
          )}
        </>
      )}
    </Card>
  )
}
