"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { listStockOrders, type ApiStockOrder, type ApiStockOrderList } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney } from "@/modules/billing/money"
import { StockFrame, stockCan } from "./frame"
import { keepOpenOrders } from "./open-orders"
import { Card, Latin, MobileList, MobileRow, PoStatusBadge, Table, TD, ltr, num } from "./parts"
import { usePaged } from "./use-paged"

/** The New purchase order dialog, loaded when it is opened. */
const OrderDialogLive = dynamic(() => import("./order-dialog-live").then((m) => m.OrderDialogLive), { ssr: false })

const COLS = [undefined, "w-[22%]", "w-[14%]", "w-[18%]", "w-[96px]"]
const SKELETON_ROWS = 7
const BADGE = { draft: "draft", awaiting_approval: "awaitingApproval", sent: "sent", partly_received: "partlyReceived", received: "received" } as const

/** Stock > Purchasing on the API: open orders first, then the newest, 20 a page. Open waits for the page of the order. */
export function PurchasingTabLive() {
  const t = useTranslations("stock.pos")
  const tl = useTranslations("stock.pos.live")
  const ts = useTranslations("stock")
  const ta = useTranslations("stock.actions")
  const tp = useTranslations("stock.products")
  const locale = useLocale()
  const ar = locale === "ar"
  const load = React.useCallback((page: number, signal: AbortSignal) => listStockOrders(page, signal), [])
  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiStockOrder, ApiStockOrderList>(load, 0)
  const [creating, setCreating] = React.useState(false)
  const open = meta?.open
  React.useEffect(() => {
    if (open !== undefined) keepOpenOrders(open)
  }, [open])

  const loading = phase === "loading"
  const name = (v: { name_en: string; name_ar: string }) => (ar ? v.name_ar : v.name_en)
  const items = (x: ApiStockOrder) => t("itemsAt", { items: ts("items", { n: x.items }), branch: name(x.branch) })
  const total = (x: ApiStockOrder) => (x.total === null ? "—" : formatMoney(x.total, locale, { whole: true }))
  const badge = (x: ApiStockOrder) => <PoStatusBadge po={{ status: BADGE[x.status], suggested: x.suggested }} />

  return (
    <StockFrame
      openOrders={open ?? null}
      actions={
        stockCan("create") && (
          <Button onClick={() => setCreating(true)}>
            <Icon name="add" size={18} />
            {ta("newPo")}
          </Button>
        )
      }
    >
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
                ? Array.from({ length: SKELETON_ROWS }, (_, i) => (
                    <tr key={i} aria-hidden>
                      <td colSpan={COLS.length} className={TD}>
                        <Skeleton className="h-9" />
                      </td>
                    </tr>
                  ))
                : rows.map((x) => (
                    <tr key={x.id}>
                      <td className={TD}>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-sm text-foreground">{name(x.supplier)}</span>
                          <Latin className="self-start text-xs text-muted-foreground">{x.number}</Latin>
                        </div>
                      </td>
                      <td className={cn(TD, "truncate text-muted-foreground")}>{items(x)}</td>
                      <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{total(x)}</td>
                      <td className={TD}>{badge(x)}</td>
                      <td className={cn(TD, "text-end")}>
                        <Unavailable reason="notAvailable">
                          <Button variant="outline" size="sm" disabled aria-label={t("open", { no: x.number })}>
                            {ta("open")}
                          </Button>
                        </Unavailable>
                      </td>
                    </tr>
                  ))}
            </Table>
            {loading ? (
              <div aria-hidden className="flex flex-col gap-2 xl:hidden">
                {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                  <Skeleton key={i} className="h-16" />
                ))}
              </div>
            ) : (
              <>
                <MobileList>
                  {rows.map((x) => (
                    <MobileRow
                      key={x.id}
                      icon="truck"
                      title={name(x.supplier)}
                      sub={t("rowSub", { no: ltr(x.number), total: total(x) })}
                      badge={badge(x)}
                      end={
                        <Unavailable reason="notAvailable">
                          <Button variant="ghost" size="icon" disabled aria-label={t("open", { no: x.number })}>
                            <Icon name="arrow-right-1" size={24} />
                          </Button>
                        </Unavailable>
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
                  <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
                    {tp("showing", { shown: num(rows.length), total: num(meta?.total ?? rows.length) })}
                  </span>
                  <Button variant="outline" size="sm" onClick={showMore} disabled={more || !meta || meta.page >= meta.last_page}>
                    {ta("showMore")}
                  </Button>
                </footer>
              </>
            )}
          </>
        )}
      </Card>
      {creating && <OrderDialogLive onOpenChange={setCreating} onSent={reload} />}
    </StockFrame>
  )
}
