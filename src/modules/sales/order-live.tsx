"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import {
  ApiError,
  getSalesOrder,
  getSalesReceipt,
  listSalesDeliverers,
  moveSalesOrder,
  tickSalesOrder,
  type ApiSalesDeliverer,
  type ApiSalesOrder,
  type ApiSalesOrderLine,
  type ApiSalesOrderMove,
  type ApiSalesReceipt,
  type ApiSalesStep,
  type ApiSaleWarning,
} from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import type { IconName } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { MobilePageBar, ORDERS_HREF, accountHref } from "./frame"
import { codeOf, useSalesLive } from "./live"
import { ORDER_STATUS } from "./orders-live"
import { Card, KvRows, Latin, Note, Totals, ltr, num } from "./parts"

const CancelOrderLive = dynamic(() => import("./order-dialogs-live").then((m) => m.CancelOrderLive), { ssr: false })
const ReprintOrderLive = dynamic(() => import("./order-dialogs-live").then((m) => m.ReprintOrderLive), { ssr: false })
const CounterCheckLive = dynamic(() => import("@/modules/pharmacy/counter-check-live").then((m) => m.CounterCheckLive), { ssr: false })
const SalesReceipt = dynamic(() => import("./counter-receipt").then((m) => m.SalesReceipt), { ssr: false })

const SKELETON_LINES = 3
/** The amount the design prints: online orders are free to deliver from here. */
const FREE_DELIVERY_FROM = 200

type StepWord = "paid" | "packing" | "out" | "delivered" | "ready" | "pickedUp" | "ordered" | "invoiced" | "settled"
const STEP: Record<ApiSalesStep["key"], StepWord> = { paid: "paid", packing: "packing", out: "out", delivered: "delivered", ready: "ready", picked_up: "pickedUp", ordered: "ordered", invoiced: "invoiced", settled: "settled" }

type Act = { key: string; label: string; icon: IconName; primary?: boolean; destructive?: boolean; disabled?: boolean; /** On the screen but not built yet. */ off?: boolean; run: () => void }

/** The order of the address: another number starts from nothing. */
export function SalesOrderLive() {
  const no = useSearchParams().get("id")?.trim() ?? ""
  return <OrderView key={no} no={no} />
}

function useCrumbs() {
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.sales")
  return [
    { label: tn("sales"), href: "/sales" },
    { label: tp("orders"), href: ORDERS_HREF },
  ]
}

function OrderView({ no }: { no: string }) {
  const t = useTranslations("sales.order")
  const tv = useTranslations("sales.order.live")
  const crumbs = useCrumbs()
  const [order, setOrder] = React.useState<ApiSalesOrder | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "missing" | "error">(no ? "loading" : "missing")
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    if (!no) return
    const c = new AbortController()
    getSalesOrder(no, c.signal).then(
      ({ data }) => {
        if (c.signal.aborted) return
        setOrder(data)
        setPhase("ready")
      },
      (e: unknown) => {
        if (c.signal.aborted) return
        setPhase(e instanceof ApiError && e.status === 404 ? "missing" : "error")
      }
    )
    return () => c.abort()
  }, [no, tick])

  /** Reads it again without taking the page away. */
  const reload = React.useCallback(() => setTick((n) => n + 1), [])

  if (phase === "missing" || (phase === "error" && !order)) {
    const missing = phase === "missing"
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={ORDERS_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon={missing ? "receipt-2" : "danger"}
              title={missing ? t("notFound") : tv("errorTitle")}
              description={missing ? t("notFoundText") : tv("errorText")}
              className="py-16"
              actions={
                missing ? (
                  <Button variant="outline" asChild>
                    <Link href={ORDERS_HREF}>{t("back")}</Link>
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setPhase("loading")
                      reload()
                    }}
                  >
                    {tv("retry")}
                  </Button>
                )
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  return order ? <Order o={order} set={setOrder} reload={reload} /> : <OrderSkeleton no={no} />
}

function OrderSkeleton({ no }: { no: string }) {
  const t = useTranslations("sales.order")
  const crumbs = useCrumbs()
  const rows = (n: number) => Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-7 w-full" />)
  return (
    <>
      <PageTitle title={no} crumbs={crumbs} back={ORDERS_HREF} />
      <MobilePageBar back={ORDERS_HREF} title={<Latin>{no}</Latin>} />
      <PageContainer aria-busy>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("where")}>
              <div className="flex flex-col gap-3">{rows(SKELETON_LINES + 1)}</div>
            </Card>
            <Card title={t("items")}>
              <div className="flex flex-col gap-3">{rows(SKELETON_LINES)}</div>
            </Card>
          </div>
          <Card title={<Skeleton className="h-6 w-40" />}>
            <div className="flex flex-col gap-3">{rows(SKELETON_LINES)}</div>
          </Card>
        </div>
      </PageContainer>
    </>
  )
}

/** The drivers and couriers of the branch, asked for once and only when somebody can pick one. */
function useDeliverers(needed: boolean) {
  const [list, setList] = React.useState<ApiSalesDeliverer[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const wanted = needed && list === null && !failed
  React.useEffect(() => {
    if (!wanted) return
    const c = new AbortController()
    listSalesDeliverers(c.signal).then(
      ({ data }) => !c.signal.aborted && setList(data),
      () => !c.signal.aborted && setFailed(true)
    )
    return () => c.abort()
  }, [wanted])
  return { list, failed, again: () => setFailed(false) }
}

type Check = { warnings: ApiSaleWarning[]; controlled: boolean }

function Order({ o, set, reload }: { o: ApiSalesOrder; set: React.Dispatch<React.SetStateAction<ApiSalesOrder | null>>; reload: () => void }) {
  const t = useTranslations("sales.order")
  const tv = useTranslations("sales.order.live")
  const ta = useTranslations("sales.actions")
  const tt = useTranslations("sales.toast")
  const ts = useTranslations("sales")
  const tm = useTranslations("billing.method")
  const tu = useTranslations("common.availability")
  const tc = useTranslations("billing.req.live.paper")
  const crumbs = useCrumbs()
  const { named, branch, money, clock, when, longDay } = useSalesLive()
  const moveKey = useRequestKey()
  const [dlg, setDlg] = React.useState<"cancel" | "reprint" | Check | null>(null)
  const [moving, setMoving] = React.useState(false)
  const [ticking, setTicking] = React.useState(0)
  const [picked, setPicked] = React.useState<string | null>(null)
  const [paper, setPaper] = React.useState<{ sale: ApiSalesReceipt; copy: number; mark: boolean } | null>(null)
  const lastTick = React.useRef<Promise<unknown>>(Promise.resolve())

  const toPack = o.status === "to_pack"
  const delivery = o.delivery?.how === "delivery" && o.channel !== "business" ? o.delivery : null
  const canDrive = o.can.act && !!delivery && (toPack || o.status === "packed")
  const drivers = useDeliverers(canDrive)
  const driverId = picked ?? (delivery?.driver ? String(delivery.driver.id) : "")
  const driver = drivers.list?.find((d) => String(d.id) === driverId) ?? (delivery?.driver && String(delivery.driver.id) === driverId ? delivery.driver : undefined)
  const allPicked = o.lines.every((l) => l.picked)
  const lineName = (l: ApiSalesOrderLine) => (l.hidden ? tv("hiddenItem") : named(l))

  const changed = () => {
    setDlg(null)
    toast.warning(t("changed"))
    reload()
  }
  /** True when the refusal is one every button of the page shares. */
  const shared = (e: unknown): boolean => {
    const code = codeOf(e)
    if (code === "order_changed" || code === "prescription_closed" || code === "payment_cancelled") {
      changed()
      return true
    }
    if (code === "cancel_waits") {
      setDlg(null)
      toast.warning(t("cancelWaiting"))
      reload()
      return true
    }
    return false
  }

  /** Saved one after the other, so the last press is what stays. "Mark as packed" waits until all are saved. */
  const togglePick = (line: ApiSalesOrderLine, on: boolean) => {
    const put = (value: boolean) => set((x) => x && { ...x, lines: x.lines.map((l) => (l.id === line.id ? { ...l, picked: value } : l)) })
    put(on)
    setTicking((n) => n + 1)
    lastTick.current = lastTick.current.then(() =>
      tickSalesOrder(o.no, [{ line_id: line.id, picked: on }])
        .catch((e: unknown) => {
          put(!on)
          if (!shared(e)) toast.error(tv("tickFailed"), { description: tv("errorText"), retry: () => togglePick(line, on) })
        })
        .finally(() => setTicking((n) => n - 1))
    )
  }

  const packedToast = () => {
    if (o.delivery?.how === "pickup") {
      const name = o.customer && !o.customer.hidden && o.customer.kind === "patient" ? named(o.customer) : null
      toast.success(tt("packedPickup"), { description: name ? `${tt("packedPickupText", { name })} · ${tu("thirdParty")}` : ltr(o.no) })
    } else toast.success(tt("packed"), { description: driver ? `${tt("packedText", { name: named(driver) })} · ${tu("notAvailable")}` : ltr(o.no) })
  }
  const refusedMove = (e: unknown, input: ApiSalesOrderMove) => {
    const code = codeOf(e)
    const products = e instanceof ApiError ? (e.packing?.products ?? []) : []
    if (e instanceof ApiError && code === "check_needed" && (e.sale?.warnings?.length || e.packing?.controlled)) return setDlg({ warnings: e.sale?.warnings ?? [], controlled: !!e.packing?.controlled })
    if (code === "collector_needed") return setDlg((d) => ({ warnings: d !== null && typeof d === "object" ? d.warnings : [], controlled: true }))
    if (shared(e)) return
    if (code === "short") {
      setDlg(null)
      return void toast.warning(products.map((p) => t("short", { name: named(p), branch })).join(" ") || tv("moveFailed"))
    }
    if (code === "credit_blocked") {
      setDlg(null)
      return void toast.warning(ts("biz.accept.blocked", { name: o.customer?.kind === "business" ? named({ name_en: o.customer.name_en ?? "", name_ar: o.customer.name_ar ?? "" }) : ts("status.channel.business") }))
    }
    if (code === "pick_first") {
      toast.warning(t("pickFirst"))
      return reload()
    }
    if (code === "driver_needed") {
      drivers.again()
      return void toast.warning(tv("driverNeeded"))
    }
    if (code === "controlled_not_allowed" || (e instanceof ApiError && e.status === 403)) {
      setDlg(null)
      return void toast.warning(input.to === "packed" ? t("needsPharmacist") : tv("forbidden"))
    }
    if (products.length > 0) {
      setDlg(null)
      return void toast.warning(products.map((p) => tv("rxProblem", { name: named(p) })).join(" "))
    }
    toast.error(tv("moveFailed"), { description: tv("errorText"), retry: () => void move(input) })
  }
  const move = async (input: ApiSalesOrderMove) => {
    if (moving) return
    setMoving(true)
    try {
      const { data } = await moveSalesOrder(o.no, { ...input, request_key: moveKey(input) })
      set(data)
      setDlg(null)
      if (input.to === "packed") packedToast()
      else toast.success(tt("status", { status: ts(`status.order.${ORDER_STATUS[data.status]}`) }), { description: ltr(o.no) })
    } catch (e) {
      refusedMove(e, input)
    } finally {
      setMoving(false)
    }
  }
  const sendOut = () => {
    if (!driver) return void toast.warning(tv("driverNeeded"))
    void move({ to: "out_for_delivery", deliverer_id: driver.id })
  }
  const print = (copy: number, mark: boolean) =>
    void getSalesReceipt(o.no).then(
      ({ data }) => setPaper({ sale: data, copy, mark }),
      () => toast.error(tv("receiptFailed"), { description: tv("errorText"), retry: () => print(copy, mark) })
    )

  const step = o.can.act
  const acts = (
    [
      (o.can.reprint || o.can.reprint_later) && { key: "reprint", label: ta("reprint"), icon: "printer", off: !o.can.reprint, run: () => setDlg("reprint") },
      o.can.cancel && { key: "cancel", label: ta("cancelOrder"), icon: "trash", destructive: true, disabled: moving, run: () => setDlg("cancel") },
      step && toPack && { key: "pack", label: ta("markPacked"), icon: "tick-circle", primary: true, disabled: !allPicked || !o.can.pack || ticking > 0 || moving, run: () => void move({ to: "packed" }) },
      step && delivery && o.status === "packed" && { key: "out", label: ta("outForDelivery"), icon: "truck-fast", primary: true, disabled: moving, run: sendOut },
      step && o.status === "out_for_delivery" && { key: "delivered", label: ta("delivered"), icon: "tick-circle", primary: true, disabled: moving, run: () => void move({ to: "delivered" }) },
      step && o.status === "ready_for_pickup" && { key: "picked", label: ta("pickedUp"), icon: "tick-circle", primary: true, disabled: moving, run: () => void move({ to: "picked_up" }) },
    ] as (Act | false | null)[]
  ).filter((x): x is Act => !!x)
  const button = (a: Act, mobile = false) => {
    const b = (
      <Button key={a.key} variant={a.primary ? "default" : "outline"} onClick={a.run} disabled={a.disabled || a.off} loading={!!a.primary && moving} className={cn(mobile && a.off && "h-10 w-full")}>
        {a.label}
      </Button>
    )
    return a.off ? (
      <UnavailableTip key={a.key} className={cn("cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", mobile ? "flex flex-1" : "inline-flex")}>
        {b}
      </UnavailableTip>
    ) : (
      b
    )
  }

  const c = o.customer
  const patient = c?.kind === "patient" && !c.hidden ? c : null
  const who = c === null ? ts("walkIn") : c.hidden ? ts("orders.noName") : c.name_en || c.name_ar ? named({ name_en: c.name_en ?? "", name_ar: c.name_ar ?? "" }) : ts("status.channel.business")
  const paid = o.paid_with.map((m) => tm(m)).join(" + ")
  const slot = () => {
    if (!o.delivery?.slot_from) return null
    // A business order has a day without hours.
    if (o.channel === "business") return longDay(o.delivery.slot_from)
    const from = clock(o.delivery.slot_from)
    const day = when(o.delivery.slot_from)
    const hours = ltr(o.delivery.slot_to ? `${from}–${clock(o.delivery.slot_to)}` : from)
    // Today's words already hold the time.
    return day.includes(from) ? ts("todayAt", { time: hours }) : `${day} ${hours}`
  }
  const facts: [React.ReactNode, React.ReactNode][] = []
  if (patient?.mobile) facts.push([t("mobile"), <Latin key="m">{patient.mobile}</Latin>])
  if (o.delivery?.address) facts.push([t("deliverTo"), <bdi key="a">{o.delivery.address}</bdi>])
  const hours = slot()
  if (hours) facts.push([t("slot"), hours])
  if (o.delivery?.how === "pickup") facts.push([t("pickupAt"), branch])

  return (
    <>
      <PageTitle title={o.no} crumbs={crumbs} back={ORDERS_HREF} />
      <MobilePageBar
        back={ORDERS_HREF}
        title={<Latin>{o.no}</Latin>}
        menuTitle={<Latin>{o.no}</Latin>}
        items={acts.map((a) => ({ key: a.key, icon: a.icon, label: a.off ? `${a.label} · ${tu("notAvailable")}` : a.label, onSelect: a.run, destructive: a.destructive, disabled: a.disabled || a.off }))}
      />
      <PageContainer className={cn(acts.length > 0 && "max-md:pb-24")}>
        {acts.length > 0 && <PageHeader className="max-md:hidden" actions={acts.map((a) => button(a))} />}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {o.status === "cancelled" && <Note tone="warning">{t("cancelled", { amount: money(o.refunded ?? 0) })}</Note>}
            {o.receipt_request && <Note tone={o.receipt_request.approved ? "warning" : "info"}>{t(o.receipt_request.approved ? "cancelledReceipt" : "cancelAsked", { id: ltr(o.receipt_request.no) })}</Note>}
            {o.cancel_waiting && <Note>{t("cancelWaiting")}</Note>}
            {step && toPack && !o.can.pack && <Note>{t("needsPharmacist")}</Note>}
            {step && toPack && o.can.pack && !allPicked && <Note>{t("pickFirst")}</Note>}
            {o.status === "overdue" && o.invoice?.late_days != null && <Note tone="destructive">{t("overdueNote", { amount: money(o.invoice.amount, { whole: Number.isInteger(o.invoice.amount) }), n: num(o.invoice.late_days) })}</Note>}
            {o.status === "invoiced" && o.invoice?.due_days != null && <Note>{t("invoicedNote", { n: num(o.invoice.due_days) })}</Note>}
            <Card title={t("where")} description={o.promised_by ? t("promised", { time: ltr(clock(o.promised_by)) }) : undefined}>
              <ol className="flex flex-col gap-3">
                {o.steps.map((st, i) => (
                  <li key={st.key} className="flex items-center gap-3">
                    <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-xs tabular-nums", st.done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{num(i + 1)}</span>
                    <span className={cn("flex-1 text-sm", st.done ? "text-foreground" : "text-muted-foreground")}>{t(`steps.${STEP[st.key]}`)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{st.at ? clock(st.at) : "—"}</span>
                  </li>
                ))}
              </ol>
            </Card>
            <Card title={toPack ? t("pick") : t("items")} description={toPack ? t("pickSub", { branch }) : t("itemsSub", { n: o.items })}>
              <ul className="flex flex-col">
                {o.lines.map((l) => {
                  const name = lineName(l)
                  return (
                    <li key={l.id} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                      {toPack && <Checkbox checked={l.picked} onCheckedChange={(v) => togglePick(l, v === true)} aria-label={t("picked", { name })} disabled={!step || moving} />}
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm text-foreground">{name}</span>
                        <span className="text-xs text-muted-foreground">{l.shelf ? t("lineQty", { n: num(l.qty), shelf: ltr(l.shelf) }) : t("lineQtyOnly", { n: num(l.qty) })}</span>
                      </div>
                      {l.amount > 0 && (
                        <span className="shrink-0 text-sm tabular-nums text-foreground">
                          <bdi>{money(l.amount)}</bdi>
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
              {o.totals.items !== null && (
                <Totals
                  rows={[
                    [t("itemsTotal"), money(o.totals.items)],
                    ...(o.totals.coupon ? [[tv("coupon"), `− ${money(o.totals.coupon)}`, "success"] as [string, string, "success"]] : []),
                    ...(o.totals.delivery !== null ? [[t("delivery"), o.totals.delivery > 0 ? money(o.totals.delivery) : t("freeOver", { amount: money(FREE_DELIVERY_FROM, { whole: true }) })] as [string, string]] : []),
                  ]}
                />
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-foreground">{paid ? t("paidWith", { method: paid }) : t("total")}</span>
                <span className="text-xl font-semibold tabular-nums text-foreground">
                  <bdi>{money(o.totals.total)}</bdi>
                </span>
              </div>
              {o.cashier && (
                <p className="text-xs text-muted-foreground">
                  <bdi>{t("cashier", { name: named(o.cashier), shift: ltr(o.cashier.shift) })}</bdi>
                </p>
              )}
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={who} description={patient ? t("customer", { kind: t("patient", { sex: patient.sex === "male" ? "m" : "f" }), mrn: ltr(patient.mrn), n: patient.orders }) : undefined}>
              {facts.length > 0 && <KvRows rows={facts} />}
              {c?.kind === "business" && c.account_id !== null && (
                <Button variant="outline" className="w-full" asChild>
                  <Link href={accountHref(String(c.account_id))}>{t("account")}</Link>
                </Button>
              )}
            </Card>
            {delivery && (
              <Card title={t("deliveryCard")} description={t("deliverySub")}>
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm text-foreground">{t("driver")}</span>
                  <Select value={driverId} onValueChange={setPicked} disabled={!canDrive || moving}>
                    <SelectTrigger className="w-full" aria-label={t("driver")}>
                      <SelectValue placeholder="—">{driver ? named(driver) : undefined}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {(drivers.list ?? []).map((d) => (
                        <SelectItem key={d.id} value={String(d.id)}>
                          {named(d)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {canDrive && drivers.failed && (
                    <p role="alert" className="flex items-center gap-2 text-xs text-destructive">
                      {tv("driversFailed")}
                      <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={drivers.again}>
                        {tv("retry")}
                      </Button>
                    </p>
                  )}
                </div>
                <Note>{t("cold", { answer: delivery.cold ? t("yes") : t("no") })}</Note>
              </Card>
            )}
          </div>
        </div>
      </PageContainer>
      {acts.length > 0 && <MobileActionBar>{acts.slice(-2).map((a) => button(a, true))}</MobileActionBar>}
      {dlg === "cancel" && <CancelOrderLive order={o} name={who} paid={paid} onDone={set} shared={shared} onOpenChange={(open) => !open && setDlg(null)} />}
      {dlg === "reprint" && o.can.reprint && <ReprintOrderLive order={o} can={o.can.reprint} name={who} paid={paid} onDone={set} onPrint={print} shared={shared} onOpenChange={(open) => !open && setDlg(null)} />}
      {dlg !== null && typeof dlg === "object" && (
        <CounterCheckLive
          warnings={dlg.warnings}
          controlled={dlg.controlled}
          saving={moving}
          label={ta("markPacked")}
          onSubmit={(answers) => void move({ to: "packed", ...answers })}
          onOpenChange={(open) => !open && setDlg(null)}
        />
      )}
      {paper && <SalesReceipt key={paper.copy} sale={paper.sale} copy={paper.mark ? `${tc("copy")} · ${tc("copyNo", { n: paper.copy })}` : undefined} onDone={() => setPaper(null)} />}
    </>
  )
}
