"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DRIVERS, FREE_DELIVERY_OVER, MORE_RECEIPTS, ORDERS_TODAY, type Channel, type Order } from "./data"
import { canCancel, couponValue, deliveryFee, orderItemsValue, orderTotal } from "./rules"
import { advanceOrder, markPacked, retryPayment, setDriver, togglePicked, useOrder, useOrders, useSubscriptions } from "./store"
import { CancelOrderDialog } from "./dialogs"
import { ReprintDialog } from "./request-dialogs"
import { person } from "@/modules/treasury/data"
import { useRequestsFor } from "@/modules/treasury/checks-store"
import { MobilePageBar, ORDERS_HREF, SalesFrame, accountHref, orderHref, salesCan, useToPack } from "./frame"
import { Totals, Card, ChannelBadge, CodeLine, KvRows, Latin, MobileList, MobileRow, Note, OrderStatusBadge, Table, TD, downloadCsv, ltr, num, useExported, useSalesText } from "./parts"

type Filter = "all" | Channel
const FILTERS: Filter[] = ["all", "counter", "online", "business", "subscription"]
const FIRST = 6
/** Business totals print whole ("SAR 14,400"); shop totals keep halalas ("SAR 149.00"). */
const big = (n: number) => n >= 1000 && Number.isInteger(n)
const STEP = 20

/* ================================================================== List */

/** Orders: every channel in one list (counter receipts, online D2C, business B2B, subscription renewals). */
export function OrdersTab() {
  const t = useTranslations("sales.orders")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const ts = useTranslations("sales")
  const { b, money, when } = useSalesText()
  const exported = useExported()
  const params = useSearchParams()
  const orders = useOrders()
  const toPack = useToPack()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>((params.get("channel") as Filter) || "all")
  const [extra, setExtra] = React.useState(0)
  const all = [...orders, ...MORE_RECEIPTS]
  const query = q.trim().toLowerCase()
  const match = (o: Order) => !query || [o.id, o.customer.en, o.customer.ar].some((v) => v.toLowerCase().includes(query))
  const rows = all.filter((o) => match(o) && (filter === "all" || o.channel === filter))
  const shown = Math.min(FIRST + extra, rows.length)
  const list = rows.slice(0, shown)
  const total = q || filter !== "all" ? rows.length : Math.max(ORDERS_TODAY, rows.length)
  const label = (f: Filter) => (f === "all" ? t("all") : f === "online" && toPack ? t("onlineN", { n: toPack }) : t(f))
  const itemsText = (o: Order) => (o.summary ? b(o.summary) : ts("items", { n: o.items }))
  const more = () => {
    const n = Math.min(STEP, rows.length - shown)
    if (n <= 0) return
    setExtra((e) => e + STEP)
    toast.info(tt("moreLoaded", { n }), { description: tt("moreLoadedText") })
  }
  const exportCsv = () => {
    downloadCsv(t("exported"), [["Order", "Customer", "Channel", "Items", "Total", "Status"], ...rows.map((o) => [o.id, o.customer.en, o.channel, o.items, orderTotal(o), o.status])])
    exported()
  }
  return (
    <SalesFrame
      actions={
        salesCan("export") && (
          <Button data-flow="sl-or-export" variant="outline" onClick={exportCsv}>
            <Icon name="export" size={18} />
            {ta("export")}
          </Button>
        )
      }
    >
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input data-flow="sl-or-search" type="search" value={q} onChange={(e) => (setQ(e.target.value), setExtra(0))} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div data-flow="sl-or-filter" className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={(v) => (setFilter(v), setExtra(0))} aria-label={t("channel")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: label(f) }))} />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table head={[t("order"), t("channel"), t("items"), t("total"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={[undefined, "w-[17%]", "w-[15%]", "w-[11%]", "w-[15%]", "w-[96px]"]}>
              {list.map((o) => (
                <tr key={o.id}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-foreground">{b(o.customer)}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        <CodeLine code={o.id}>{when(o.at)}</CodeLine>
                      </span>
                    </div>
                  </td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col items-start gap-0.5">
                      <ChannelBadge channel={o.channel} />
                      <span className="max-w-full truncate text-xs text-muted-foreground">{b(o.how)}</span>
                    </div>
                  </td>
                  <td className={cn(TD, "truncate text-muted-foreground")}>{itemsText(o)}</td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{money(orderTotal(o), { whole: big(orderTotal(o)) })}</td>
                  <td className={TD}>
                    <OrderStatusBadge status={o.status} />
                  </td>
                  <td className={cn(TD, "text-end")}>
                    <Button data-flow="sl-or-open" variant="outline" size="sm" asChild>
                      <Link href={orderHref(o.id)}>{ta("open")}</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <div data-flow="sl-or-mlist">
            <MobileList>
              {list.map((o) => (
                <MobileRow
                  key={o.id}
                  icon={o.channel === "online" ? "truck-fast" : o.channel === "business" ? "buildings" : o.channel === "subscription" ? "repeat" : "shop"}
                  title={b(o.customer)}
                  sub={
                    <>
                      <CodeLine code={o.id}>{money(orderTotal(o))}</CodeLine>
                    </>
                  }
                  badge={<OrderStatusBadge status={o.status} />}
                  href={orderHref(o.id)}
                  label={o.id}
                />
              ))}
            </MobileList>
            </div>
            <footer className="flex items-center gap-3">
              <span className="hidden flex-1 text-xs text-muted-foreground xl:block" aria-live="polite">
                {t("showing", { n: num(shown), total: num(total) })}
              </span>
              <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={more} disabled={shown >= rows.length}>
                <Icon name="add" size={16} />
                {ta("showMore")}
              </Button>
            </footer>
          </>
        )}
      </Card>
    </SalesFrame>
  )
}

/* ================================================================== Order page */

type Step = { key: string; label: string; time?: string; done: boolean }
function useSteps(o: Order): Step[] {
  const t = useTranslations("sales.order.steps")
  const s = o.status
  const ti = o.times ?? {}
  if (o.channel === "business")
    return [
      { key: "ordered", label: t("ordered"), time: o.at.slice(11, 16), done: true },
      { key: "invoiced", label: t("invoiced"), done: s !== "cancelled" },
      { key: "settled", label: t("settled"), done: s === "paid" },
    ]
  if (o.channel === "counter") return [{ key: "paid", label: t("paid"), time: o.at.slice(11, 16), done: s === "paid" }]
  const paid = s !== "paymentFailed"
  if (o.fulfilment?.kind === "pickup")
    return [
      { key: "paid", label: t("paid"), time: ti.paid ?? (paid ? o.at.slice(11, 16) : undefined), done: paid },
      { key: "packing", label: t("packing"), time: ti.packing, done: ["toPack", "readyForPickup", "pickedUp"].includes(s) && !!ti.packing },
      { key: "ready", label: t("ready"), time: s === "readyForPickup" || s === "pickedUp" ? ti.packing : undefined, done: s === "readyForPickup" || s === "pickedUp" },
      { key: "pickedUp", label: t("pickedUp"), time: ti.delivered, done: s === "pickedUp" },
    ]
  return [
    { key: "paid", label: t("paid"), time: ti.paid ?? (paid ? o.at.slice(11, 16) : undefined), done: paid },
    { key: "packing", label: t("packing"), time: ti.packing, done: !!ti.packing || ["packed", "outForDelivery", "delivered"].includes(s) },
    { key: "out", label: t("out"), time: ti.out, done: s === "outForDelivery" || s === "delivered" },
    { key: "delivered", label: t("delivered"), time: ti.delivered, done: s === "delivered" },
  ]
}

function Progress({ o }: { o: Order }) {
  const t = useTranslations("sales.order")
  const steps = useSteps(o)
  return (
    <Card flow="sl-or-progress" title={t("where")} description={o.fulfilment?.promisedBy ? t("promised", { time: o.fulfilment.promisedBy }) : undefined}>
      <ol className="flex flex-col gap-3">
        {steps.map((st, i) => (
          <li key={st.key} className="flex items-center gap-3">
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-xs tabular-nums", st.done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{i + 1}</span>
            <span className={cn("flex-1 text-sm", st.done ? "text-foreground" : "text-muted-foreground")}>{st.label}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{st.time ?? "—"}</span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

/** Order page (online fulfilment as drawn; counter, business and subscription orders use the same frame). */
export function OrderPage() {
  const t = useTranslations("sales.order")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const ts = useTranslations("sales")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.sales")
  const { b, money, branch, customer, productName, when } = useSalesText()
  const id = useSearchParams().get("id") ?? ""
  const found = useOrder(id)
  const o = found ?? MORE_RECEIPTS.find((x) => x.id === id)
  const subs = useSubscriptions()
  const [cancelling, setCancelling] = React.useState(false)
  const [reprinting, setReprinting] = React.useState(false)
  const receipt = o ? receiptOf(o) : ""
  const reqs = useRequestsFor(receipt)
  const crumbs = [
    { label: tn("sales"), href: "/sales" },
    { label: tp("orders"), href: ORDERS_HREF },
  ]
  if (!o) {
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={ORDERS_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="receipt-2"
              title={t("notFound")}
              description={t("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={ORDERS_HREF}>{t("back")}</Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  const c = customer(o.customerId)
  const pickList = o.channel === "online" && o.status === "toPack"
  const canAct = salesCan("create") && !!found
  const delivery = o.fulfilment?.kind === "delivery"
  const pack = () => {
    markPacked(o.id)
    const driver = o.fulfilment?.driver ? b(DRIVERS[o.fulfilment.driver]).split(" · ")[0] : ""
    if (o.fulfilment?.kind === "pickup") toast.success(tt("packedPickup"), { description: tt("packedPickupText", { name: b(o.customer) }) })
    else toast.success(tt("packed"), { description: tt("packedText", { name: driver }) })
  }
  const advance = () => {
    advanceOrder(o.id)
    const next = o.status === "packed" ? "outForDelivery" : o.status === "outForDelivery" ? "delivered" : "pickedUp"
    toast.success(tt("status", { status: ts(`status.order.${next}`) }), { description: ltr(o.id) })
  }
  const sub = o.channel === "subscription" ? subs.find((x) => x.customerId === o.customerId) : undefined
  const sendLink = () => {
    if (sub) retryPayment(sub.id)
    toast.success(tt("linkSent"), { description: tt("linkSentText", { name: b(o.customer) }) })
  }
  type Act = { key: string; label: string; primary?: boolean; destructive?: boolean; icon: "tick-circle" | "trash" | "truck-fast" | "send-2" | "printer"; run: () => void }
  const cancelReq = reqs.find((r) => r.type === "cancelReceipt" && r.status !== "rejected")
  const receiptCancelled = cancelReq?.status === "approved"
  const printable = !!o.paidWith && o.status !== "cancelled" && o.status !== "paymentFailed" && !receiptCancelled
  const acts: Act[] = !canAct
    ? []
    : ([
        printable && { key: "reprint", label: ta("reprint"), icon: "printer" as const, run: () => setReprinting(true) },
        canCancel(o) && { key: "cancel", label: ta("cancelOrder"), icon: "trash" as const, destructive: true, run: () => setCancelling(true) },
        o.status === "toPack" && { key: "pack", label: ta("markPacked"), icon: "tick-circle" as const, primary: true, run: pack },
        o.status === "packed" && { key: "out", label: ta("outForDelivery"), icon: "truck-fast" as const, primary: true, run: advance },
        o.status === "outForDelivery" && { key: "delivered", label: ta("delivered"), icon: "tick-circle" as const, primary: true, run: advance },
        o.status === "readyForPickup" && { key: "picked", label: ta("pickedUp"), icon: "tick-circle" as const, primary: true, run: advance },
        o.status === "paymentFailed" && isModuleEnabled("messages") && { key: "link", label: ta("paymentLink"), icon: "send-2" as const, primary: true, run: sendLink },
      ] as (Act | false)[]).filter((x): x is Act => !!x)
  const items = orderItemsValue(o)
  const coupon = couponValue(o)
  const fee = deliveryFee(o)
  const total = orderTotal(o)
  return (
    <>
      <PageTitle title={o.id} crumbs={crumbs} back={ORDERS_HREF} />
      <MobilePageBar back={ORDERS_HREF} title={<Latin>{o.id}</Latin>} menuTitle={<Latin>{o.id}</Latin>} items={acts.map((a) => ({ key: a.key, flow: `sl-or-${a.key}`, icon: a.icon, label: a.label, onSelect: a.run, destructive: a.destructive }))} />
      <PageContainer className={cn(acts.length && "max-md:pb-24")}>
        {acts.length > 0 && (
          <PageHeader
            className="max-md:hidden"
            actions={acts.map((a) => (
              <Button key={a.key} data-flow={`sl-or-${a.key}`} variant={a.primary ? "default" : "outline"} onClick={a.run}>
                {a.label}
              </Button>
            ))}
          />
        )}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {o.status === "cancelled" && <Note tone="warning">{t("cancelled", { amount: money(total) })}</Note>}
            {cancelReq && <Note tone={receiptCancelled ? "warning" : "info"}>{receiptCancelled ? t("cancelledReceipt", { id: ltr(cancelReq.id) }) : t("cancelAsked", { id: ltr(cancelReq.id) })}</Note>}
            {o.status === "paymentFailed" && <Note tone="destructive">{t("failedNote")}</Note>}
            {o.status === "overdue" && <Note tone="destructive">{t("overdueNote", { amount: money(total, { whole: true }), n: 18 })}</Note>}
            {o.status === "invoiced" && <Note>{t("invoicedNote", { n: 30 })}</Note>}
            <Progress o={o} />
            <Card flow="sl-or-items" title={pickList ? t("pick") : t("items")} description={pickList ? t("pickSub", { branch: branch(o.branch) }) : t("itemsSub", { n: o.items })}>
              <ul className="flex flex-col">
                {o.lines.map((l, i) => {
                  const name = l.productId ? productName(l.productId) : l.name ? b(l.name) : ""
                  return (
                    <li key={i} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                      {pickList && <Checkbox checked={!!l.picked} onCheckedChange={() => canAct && togglePicked(o.id, i)} aria-label={t("picked", { name })} disabled={!canAct} />}
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm text-foreground">{name}</span>
                        <span className="text-xs text-muted-foreground">{l.shelf ? t("lineQty", { n: l.qty, shelf: l.shelf }) : t("lineQtyOnly", { n: num(l.qty) })}</span>
                      </div>
                      {l.price > 0 && <span className="shrink-0 text-sm tabular-nums text-foreground">{money(l.qty * l.price)}</span>}
                    </li>
                  )
                })}
              </ul>
              {o.channel === "online" && (
                <Totals
                  rows={[
                    [t("itemsTotal"), money(items)],
                    ...(coupon ? [[t("coupon", { code: o.coupon!.code }), `− ${money(coupon)}`, "success"] as [string, string, "success"]] : []),
                    ...(delivery ? [[t("delivery"), fee ? money(fee) : t("freeOver", { amount: money(FREE_DELIVERY_OVER, { whole: true }) })] as [string, string]] : []),
                  ]}
                />
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-foreground">{o.paidWith ? t("paidWith", { method: b(o.paidWith) }) : t("total")}</span>
                <span className="text-xl font-semibold tabular-nums text-foreground">
                  <bdi>{money(total)}</bdi>
                </span>
              </div>
              {o.cashier && o.shift && (
                <p className="text-xs text-muted-foreground">
                  <bdi>{t("cashier", { name: b(person(o.cashier).name), shift: o.shift })}</bdi>
                </p>
              )}
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={b(o.customer)} description={c ? t("customer", { kind: t("patient", { sex: c.sex ?? "other" }), mrn: ltr(c.mrn), n: c.orders ?? 1 }) : undefined}>
              <KvRows
                rows={[
                  ...(c ? [[t("mobile"), <Latin key="m">{c.mobile}</Latin>] as [string, React.ReactNode]] : []),
                  ...(o.fulfilment?.address ? [[t("deliverTo"), b(o.fulfilment.address)] as [string, string]] : []),
                  ...(o.fulfilment?.slot ? [[t("slot"), b(o.fulfilment.slot)] as [string, string]] : []),
                  ...(o.fulfilment?.kind === "pickup" ? [[t("pickupAt"), branch(o.branch)] as [string, string]] : []),
                ]}
              />
              {o.accountId && (
                <Button variant="outline" asChild>
                  <Link href={accountHref(o.accountId)}>{t("account")}</Link>
                </Button>
              )}
            </Card>
            {delivery && (
              <Card title={t("deliveryCard")} description={t("deliverySub")}>
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm text-foreground">{t("driver")}</span>
                  <Select value={o.fulfilment!.driver ?? ""} onValueChange={(v) => setDriver(o.id, v)} disabled={!canAct || o.status === "delivered" || o.status === "cancelled"}>
                    <SelectTrigger data-flow="sl-or-driver" className="w-full" aria-label={t("driver")}>
                      <SelectValue placeholder="—" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(DRIVERS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>
                          {b(v)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Note>{t("cold", { answer: o.fulfilment!.cold ? t("yes") : t("no") })}</Note>
              </Card>
            )}
          </div>
        </div>
      </PageContainer>
      {acts.length > 0 && (
        <MobileActionBar>
          {acts.slice(-2).map((a) => (
            <Button key={a.key} data-flow={`sl-or-${a.key}`} variant={a.primary ? "default" : "outline"} onClick={a.run}>
              {a.label}
            </Button>
          ))}
        </MobileActionBar>
      )}
      {cancelling && <CancelOrderDialog order={o} customer={c} onOpenChange={setCancelling} />}
      {reprinting && (
        <ReprintDialog
          orderId={o.id}
          receipt={receipt}
          customer={b(o.customer)}
          how={o.paidWith ? b(o.paidWith) : "—"}
          printedAt={when(o.at)}
          onOpenChange={setReprinting}
        />
      )}
    </>
  )
}

/** The receipt printed for an order: counter sales are their own receipt; the design's SO-2611-0412 was R-OLY-118430. */
function receiptOf(o: Order) {
  if (o.receipt) return o.receipt
  if (o.id.startsWith("R-")) return o.id
  if (o.id === "SO-2611-0412") return "R-OLY-118430"
  return `R-OLY-1184${o.id.slice(-2)}`
}
