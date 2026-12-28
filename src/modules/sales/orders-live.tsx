"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { exportSalesOrders, listSalesOrders, type ApiSalesChannel, type ApiSalesOrderFilter, type ApiSalesOrderRow, type ApiSalesOrders, type ApiSalesOrderStatus } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { can } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import type { OrderStatus } from "./data"
import { orderHref } from "./frame"
import { SalesFrameLive, useSalesLive } from "./live"
import { Card, ChannelBadge, CodeLine, MobileList, MobileRow, OrderStatusBadge, Table, TD, num } from "./parts"

type Filter = "all" | ApiSalesChannel
const FILTERS: Filter[] = ["all", "counter", "online", "business", "subscription"]
/** The API searches from this many characters. */
const MIN_SEARCH = 3
const SEARCH_WAIT = 150
const SKELETON_ROWS = 6

export const ORDER_STATUS: Record<ApiSalesOrderStatus, OrderStatus> = {
  to_pack: "toPack",
  packed: "packed",
  out_for_delivery: "outForDelivery",
  delivered: "delivered",
  ready_for_pickup: "readyForPickup",
  picked_up: "pickedUp",
  invoiced: "invoiced",
  overdue: "overdue",
  paid: "paid",
  cancelled: "cancelled",
}
/** Business totals print whole ("SAR 14,400"); shop totals keep halalas ("SAR 149.00"). */
const big = (n: number) => n >= 1000 && Number.isInteger(n)
const filterOf = (v: string | null): Filter => FILTERS.find((f) => f === v) ?? "all"

/** Page 1 of the orders, then "Show more" appends the next page without repeats. A newer request cancels the older one. */
function useOrderPages(q: string, channel: Filter) {
  const [rows, setRows] = React.useState<ApiSalesOrderRow[]>([])
  const [meta, setMeta] = React.useState<ApiSalesOrders["meta"] | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [adding, setAdding] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)
  const query: ApiSalesOrderFilter = { q: q || undefined, channel: channel === "all" ? undefined : channel }

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    listSalesOrders({ q: q || undefined, channel: channel === "all" ? undefined : channel, page: 1 }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows(res.data)
        setMeta(res.meta)
        setAdding(false)
        setPhase("ready")
      },
      () => {
        if (c.signal.aborted) return
        setAdding(false)
        setPhase("error")
      }
    )
    return () => {
      ctl.current?.abort()
      c.abort()
    }
  }, [q, channel, tick])

  /** Gives how many rows came, or null when it failed. */
  const showMore = async (): Promise<number | null | undefined> => {
    if (adding || !meta?.more) return undefined
    const c = new AbortController()
    ctl.current = c
    setAdding(true)
    try {
      const res = await listSalesOrders({ ...query, page: meta.page + 1 }, c.signal)
      if (c.signal.aborted) return undefined
      const have = new Set(rows.map((r) => r.no))
      const fresh = res.data.filter((r) => !have.has(r.no))
      setRows([...rows, ...fresh])
      setMeta(res.meta)
      setAdding(false)
      return fresh.length
    } catch {
      if (c.signal.aborted) return undefined
      setAdding(false)
      return null
    }
  }
  const reload = () => {
    setPhase("loading")
    setTick((n) => n + 1)
  }
  return { rows, meta, phase, adding, query, showMore, reload }
}

function ExportButton({ query }: { query: ApiSalesOrderFilter }) {
  const t = useTranslations("sales.orders")
  const tv = useTranslations("sales.orders.live")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const { ar } = useSalesLive()
  const [busy, setBusy] = React.useState(false)
  const ctl = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => ctl.current?.abort(), [])

  const run = () => {
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    setBusy(true)
    exportSalesOrders({ ...query, locale: ar ? "ar" : "en" }, c.signal).then(
      (blob) => {
        if (c.signal.aborted) return
        setBusy(false)
        saveBlob(blob, t("exported"))
        toast.info(tt("exported"), { description: tt("exportedText") })
      },
      () => {
        if (c.signal.aborted) return
        setBusy(false)
        toast.error(tv("exportFailed"), { description: tv("errorText"), retry: run })
      }
    )
  }
  return (
    <Button variant="outline" onClick={run} disabled={busy} aria-busy={busy}>
      <Icon name="export" size={18} />
      {ta("export")}
    </Button>
  )
}

/** Sales · Orders on the API: today's orders and the older ones that are not finished (D338); a search goes through every order of the branch. */
export function SalesOrdersLive() {
  const t = useTranslations("sales.orders")
  const tv = useTranslations("sales.orders.live")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const ts = useTranslations("sales")
  const { named, branch, money, when } = useSalesLive()
  const params = useSearchParams()
  const [text, setText] = React.useState("")
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>(() => filterOf(params.get("channel")))
  const { rows, meta, phase, adding, query, showMore, reload } = useOrderPages(q, filter)

  React.useEffect(() => {
    const typed = text.trim()
    const timer = window.setTimeout(() => setQ(typed.length < MIN_SEARCH ? "" : typed), SEARCH_WAIT)
    return () => window.clearTimeout(timer)
  }, [text])

  const more = async () => {
    const n = await showMore()
    if (n === null) toast.error(tv("moreFailed"), { retry: () => void more() })
    else if (n) toast.info(tt("moreLoaded", { n }), { description: tt("moreLoadedText") })
  }
  const label = (f: Filter) => (f === "online" ? t("onlineN", { n: num(meta?.counts.online ?? 0) }) : t(f))
  const customer = (o: ApiSalesOrderRow) => (o.customer === null ? ts("walkIn") : o.customer.hidden ? t("noName") : named(o.customer))
  const total = (o: ApiSalesOrderRow) => money(o.total, { whole: big(o.total) })
  const loading = phase === "loading"

  return (
    <SalesFrameLive counts={{ pharmacy: null, orders: meta?.to_pack ?? null }} actions={can("sales", "export") && <ExportButton query={query} />}>
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("channel")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: label(f) }))} />
          </div>
        </div>
        {phase === "error" ? (
          <EmptyState
            icon="danger"
            title={tv("errorTitle")}
            description={tv("errorText")}
            className="py-12"
            actions={
              <Button variant="outline" onClick={reload}>
                {tv("retry")}
              </Button>
            }
          />
        ) : !loading && rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table head={[t("order"), t("channel"), t("items"), t("total"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={[undefined, "w-[17%]", "w-[15%]", "w-[11%]", "w-[15%]", "w-[96px]"]}>
              {loading
                ? Array.from({ length: SKELETON_ROWS }, (_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 6 }, (_, k) => (
                        <td key={k} className={TD}>
                          <Skeleton className={cn("h-5", k === 0 ? "w-3/5" : "w-4/5")} />
                        </td>
                      ))}
                    </tr>
                  ))
                : rows.map((o) => (
                    <tr key={o.no}>
                      <td className={TD}>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-sm text-foreground">{customer(o)}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            <CodeLine code={o.no}>{when(o.at)}</CodeLine>
                          </span>
                        </div>
                      </td>
                      <td className={TD}>
                        <div className="flex min-w-0 flex-col items-start gap-0.5">
                          <ChannelBadge channel={o.channel} />
                          <span className="max-w-full truncate text-xs text-muted-foreground">{t(`how.${o.how}`, { branch })}</span>
                        </div>
                      </td>
                      <td className={cn(TD, "truncate text-muted-foreground")}>{ts("items", { n: o.items })}</td>
                      <td className={cn(TD, "whitespace-nowrap tabular-nums")}>
                        <bdi>{total(o)}</bdi>
                      </td>
                      <td className={TD}>
                        <OrderStatusBadge status={ORDER_STATUS[o.status]} />
                      </td>
                      <td className={cn(TD, "text-end")}>
                        <Button variant="outline" size="sm" asChild>
                          <Link href={orderHref(o.no)}>{ta("open")}</Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
            </Table>
            {loading ? (
              <div className="flex flex-col gap-2 xl:hidden" aria-hidden>
                {Array.from({ length: SKELETON_ROWS }, (_, i) => (
                  <Skeleton key={i} className="h-16 rounded-lg" />
                ))}
              </div>
            ) : (
              <MobileList>
                {rows.map((o) => (
                  <MobileRow
                    key={o.no}
                    icon={o.channel === "online" ? "truck-fast" : o.channel === "business" ? "buildings" : o.channel === "subscription" ? "repeat" : "shop"}
                    title={customer(o)}
                    sub={<CodeLine code={o.no}>{money(o.total)}</CodeLine>}
                    badge={<OrderStatusBadge status={ORDER_STATUS[o.status]} />}
                    href={orderHref(o.no)}
                    label={o.no}
                  />
                ))}
              </MobileList>
            )}
            <footer className="flex items-center gap-3">
              <span className="hidden flex-1 text-xs text-muted-foreground xl:block" aria-live="polite">
                {meta && t("showingOpen", { n: num(rows.length), total: num(meta.total) })}
              </span>
              <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={() => void more()} disabled={loading || adding || !meta?.more} aria-busy={adding}>
                <Icon name="add" size={16} />
                {ta("showMore")}
              </Button>
            </footer>
          </>
        )}
      </Card>
    </SalesFrameLive>
  )
}
