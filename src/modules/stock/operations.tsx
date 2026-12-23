"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { saveBlob } from "@/lib/export/files"
import { cn } from "@/lib/utils"
import { PageTitle, usePageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { COUNT_APPROVAL_OVER, FILL_RATE_WARN, PO_APPROVAL_OVER, type PurchaseOrder, type StockCount } from "./data"
import { backOrder, countDiffs, expiryState, isBlocked, lineDiff, needsPoApproval, poReceivedValue, poTotal, stockFigures } from "./rules"
import { assignRecount, confirmTransfer, pauseCount, sendRequestedTransfer, startReceiving, useBatches, useCurrentCount, useProducts, usePurchaseOrder, useRecounts, useSuppliers, useTransfers } from "./store"
import { FinishCountDialog, PoDialog, ReceiptDialog, StartCountDialog, TransferDialog, WriteOffDialog, AddSupplierDialog, type PoInit, type TransferInit } from "./dialogs"
import { PoList } from "./overview"
import { MobilePageBar, PURCHASING_HREF, StockFrame, stockCan } from "./frame"
import { Card, ExpiryBadge, IconTile, KvRows, Latin, ltr, MiniStat, StatGrid, MobileList, MobileRow, Note, Table, TD, TransferBadge, num, useNames, useStockText } from "./parts"

/* ================================================================== Batches and expiry */

/**
 * Batches and expiry: tiles Expired (blocked at …) · In 30 days · In 90 days (value at cost) · Batches; table Product · Batch ·
 * Branch · Expires · Qty · Status · Move (→ New transfer) / Write off (expired). Export saves the expiry list.
 */
export function BatchesTab() {
  const t = useTranslations("stock.batches")
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const tb = useTranslations("stock.status.batch")
  const { b, branch, money, month, product } = useStockText()
  const products = useProducts()
  const batches = useBatches()
  const f = stockFigures(products, batches)
  const [move, setMove] = React.useState<TransferInit | null>(null)
  const [writeOff, setWriteOff] = React.useState<string | null>(null)
  const rows = batches
    .filter((x) => x.qty > 0 && expiryState(x) !== "ok")
    .sort((a, c) => Number(isBlocked(c)) - Number(isBlocked(a)) || a.expiry.localeCompare(c.expiry))
  const expiredAt = rows.find((x) => isBlocked(x))
  // Guide hooks: the first expired batch (Write off) and the first one still on sale (Move).
  const firstBlocked = expiredAt?.id
  const firstLive = rows.find((x) => !isBlocked(x))?.id
  const name = (id: string) => (product(id) ? b(product(id)!.name) : id)
  const canMove = stockCan("create") && isTabEnabled("stock", "transfers")
  const canWriteOff = stockCan("edit")
  const exportList = () => {
    const head = [t("col.product"), t("col.batch"), t("col.branch"), t("col.expires"), t("col.qty"), t("col.status")]
    const lines = rows.map((x) => [name(x.productId), x.batchNo, branch(x.branch), month(x.expiry), String(x.qty), tb(expiryState(x))])
    const csv = [head, ...lines].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\r\n")
    const file = "expiry-list.csv"
    saveBlob(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), file)
    toast.info(tt("exported"), { description: file })
  }
  const action = (x: (typeof rows)[number]) =>
    isBlocked(x)
      ? canWriteOff && (
          <Button variant="outline" size="sm" data-flow={x.id === firstBlocked ? "st-b-writeoff" : undefined} onClick={() => setWriteOff(x.id)}>
            {ta("writeOff")}
          </Button>
        )
      : canMove && (
          <Button variant="outline" size="sm" data-flow={x.id === firstLive ? "st-b-move" : undefined} onClick={() => setMove({ productId: x.productId, from: x.branch, batchNo: x.batchNo })}>
            {ta("move")}
          </Button>
        )
  return (
    <StockFrame
      actions={
        stockCan("export") && (
          <Button variant="outline" onClick={exportList} data-flow="st-b-export">
            <Icon name="export" size={18} />
            {ta("export")}
          </Button>
        )
      }
    >
      <Card flow="st-b-card" title={t("title")} description={t("sub")}>
        <StatGrid wide flow="st-b-tiles">
          <MiniStat label={t("tile.expired")} value={num(f.expired)} caption={expiredAt ? t("blockedAt", { branch: branch(expiredAt.branch) }) : undefined} tone="destructive" />
          <MiniStat label={t("tile.in30")} value={num(f.in30)} />
          <MiniStat label={t("tile.in90")} value={num(f.in90)} caption={t("atCost", { value: money(f.in90Value, { whole: true }) })} tone="warning" />
          <MiniStat label={t("tile.batches")} value={num(f.batches)} />
        </StatGrid>
        {rows.length ? (
          <>
            <Table
              head={[t("col.product"), t("col.batch"), t("col.branch"), t("col.expires"), t("col.qty"), t("col.status"), <span key="a" className="sr-only">{ta("more")}</span>]}
              cols={[undefined, "w-[9%]", "w-[9%]", "w-[9%]", "w-[7%]", "w-[17%]", "w-[112px]"]}
            >
              {rows.map((x) => (
                <tr key={x.id}>
                  <td className={cn(TD, "truncate")}>{name(x.productId)}</td>
                  <td className={TD}>
                    <Latin>{x.batchNo}</Latin>
                  </td>
                  <td className={TD}>{branch(x.branch)}</td>
                  <td className={cn(TD, "tabular-nums")}>{month(x.expiry)}</td>
                  <td className={cn(TD, "tabular-nums")}>{num(x.qty)}</td>
                  <td className={TD}>
                    <ExpiryBadge expiry={x.expiry} />
                  </td>
                  <td className={cn(TD, "text-end")}>{action(x)}</td>
                </tr>
              ))}
            </Table>
            <MobileList>
              {rows.map((x) => (
                <MobileRow
                  key={x.id}
                  icon="box"
                  tone={isBlocked(x) ? "destructive" : "accent"}
                  title={name(x.productId)}
                  sub={t("rowSub", { batch: `⁦${x.batchNo}⁩`, branch: branch(x.branch), date: month(x.expiry), n: num(x.qty) })}
                  badge={<ExpiryBadge expiry={x.expiry} />}
                  end={action(x) || undefined}
                />
              ))}
            </MobileList>
          </>
        ) : (
          <EmptyState icon="calendar-tick" title={t("empty")} description={t("emptyText")} className="py-12" />
        )}
      </Card>
      {move && <TransferDialog init={move} onOpenChange={(o) => !o && setMove(null)} />}
      {writeOff && <WriteOffDialog batchId={writeOff} onOpenChange={(o) => !o && setWriteOff(null)} />}
    </StockFrame>
  )
}

/* ================================================================== Transfers */

/**
 * Transfers between branches: route · product · quantity, number · cold box · driver, status. The sending branch sends a
 * requested transfer (Send); the receiving branch confirms an arrival (Confirm arrival) — only then does stock enter it.
 */
export function TransfersTab() {
  const t = useTranslations("stock.transfers")
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const { b, branch, product } = useStockText()
  const transfers = useTransfers()
  const [creating, setCreating] = React.useState(false)
  const canAct = stockCan("create")
  const short = (id: string) => (product(id) ? b(product(id)!.short) : id)
  return (
    <StockFrame
      actions={
        canAct && (
          <Button onClick={() => setCreating(true)} data-flow="st-new-transfer">
            <Icon name="add" size={18} />
            {ta("newTransfer")}
          </Button>
        )
      }
    >
      <Card title={t("title")} description={t("sub")}>
        {transfers.length ? (
          <ul className="flex flex-col">
            {transfers.map((x, i) => {
              const sub =
                x.status === "requested"
                  ? t("requested", { id: `⁦${x.id}⁩`, from: branch(x.from) })
                  : x.status === "received"
                    ? t("received", { id: `⁦${x.id}⁩`, name: x.receivedBy ? b(x.receivedBy) : "" })
                    : x.driver
                      ? x.coldBox
                        ? t("onTheWay", { id: `⁦${x.id}⁩`, driver: b(x.driver) })
                        : t("onTheWayNoBox", { id: `⁦${x.id}⁩`, driver: b(x.driver) })
                      : t("onTheWayNoDriver", { id: `⁦${x.id}⁩` })
              return (
                <li key={x.id} data-flow={i === 0 ? "st-tr-first" : undefined} data-transfer={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b py-3 last:border-b-0">
                  <IconTile icon="arrow-swap-horizontal" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm text-foreground">{t("row", { from: branch(x.from), to: branch(x.to), product: short(x.productId), qty: x.qty })}</span>
                    <span className="text-xs text-muted-foreground">{sub}</span>
                  </div>
                  <div className="flex items-center gap-2 max-md:w-full max-md:ps-12">
                    <TransferBadge status={x.status} />
                    {canAct && x.status === "requested" && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="max-md:ms-auto"
                        data-flow="st-tr-send-req"
                        onClick={() => {
                          sendRequestedTransfer(x.id)
                          toast.success(tt("transferSent", { id: x.id }), { description: tt("transferSentText", { to: branch(x.to) }) })
                        }}
                      >
                        {ta("send")}
                      </Button>
                    )}
                    {canAct && x.status === "onTheWay" && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="max-md:ms-auto"
                        data-flow={i === 0 ? "st-tr-arrive" : undefined}
                        onClick={() => {
                          confirmTransfer(x.id)
                          toast.success(tt("transferArrived", { branch: branch(x.to) }), { description: tt("transferArrivedText", { qty: x.qty, product: short(x.productId), id: x.id }) })
                        }}
                      >
                        {ta("confirmArrival")}
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState icon="arrow-swap-horizontal" title={t("empty")} description={t("emptyText")} className="py-12" />
        )}
      </Card>
      {creating && <TransferDialog onOpenChange={setCreating} />}
    </StockFrame>
  )
}

/* ================================================================== Counts */

function CountTable({ c }: { c: StockCount }) {
  const t = useTranslations("stock.count")
  const { b, product } = useStockText()
  const name = (id: string) => (product(id) ? b(product(id)!.name).replace(/ (tabs|caps|ml|حبة|كبسولة|مل)$/u, "") : id)
  const diffBadge = (l: StockCount["lines"][number]) => {
    if (l.counted === undefined) return <StatusBadge tone="neutral">{t("notCounted")}</StatusBadge>
    const d = lineDiff(l)
    if (d === 0) return <StatusBadge tone="success">{t("matches")}</StatusBadge>
    const main = d < 0 ? t("short", { n: -d }) : t("extra", { n: d })
    return <StatusBadge tone="warning">{l.damaged ? `${main} · ${t("damaged", { n: l.damaged })}` : main}</StatusBadge>
  }
  return (
    <>
      <Table head={[t("col.item"), t("col.system"), t("col.counted"), t("col.difference")]} cols={[undefined, "w-[13%]", "w-[13%]", "w-[30%]"]}>
        {c.lines.map((l) => (
          <tr key={l.productId}>
            <td className={cn(TD, "truncate")}>{name(l.productId)}</td>
            <td className={cn(TD, "tabular-nums text-muted-foreground")}>{num(l.system)}</td>
            <td className={cn(TD, "tabular-nums")}>{l.counted === undefined ? "—" : num(l.counted)}</td>
            <td className={TD}>{diffBadge(l)}</td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {c.lines.map((l) => (
          <MobileRow
            key={l.productId}
            icon="clipboard-tick"
            tone="muted"
            title={name(l.productId)}
            sub={l.counted === undefined ? t("rowSubNotCounted", { system: num(l.system) }) : t("rowSub", { system: num(l.system), counted: num(l.counted) })}
            badge={diffBadge(l)}
          />
        ))}
      </MobileList>
    </>
  )
}

/**
 * Counts (the tab opens the current count): progress (blind or open count, counters), Item · System · Counted · Difference.
 * Side: Differences so far (SAR 500 approval rule) and Recount before closing. Actions Pause / Resume · Finish count; on
 * mobile they sit in the bottom action bar. With no count open: Start a count.
 */
export function CountsTab() {
  const t = useTranslations("stock.count")
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const tn = useTranslations("shell.nav")
  const tabs = useTranslations("shell.tabs.stock")
  const { b, branch, money, counter } = useStockText()
  const names = useNames()
  const products = useProducts()
  const c = useCurrentCount()
  const recounts = useRecounts()
  const [finishing, setFinishing] = React.useState(false)
  const [starting, setStarting] = React.useState(false)
  usePageTitle(c ? { title: t("headerTitle", { branch: branch(c.branch) }), mobileTitle: true, crumbs: [{ label: tn("stock"), href: "/stock" }] } : { title: tabs("counts"), crumbs: [{ label: tn("stock"), href: "/stock" }] })
  if (!c) {
    return (
      <StockFrame>
        <div className="rounded-xl border bg-card" data-flow="st-count-none">
          <EmptyState
            icon="clipboard-tick"
            title={t("none")}
            description={t("noneText")}
            className="py-16"
            actions={
              stockCan("create") && (
                <Button onClick={() => setStarting(true)}>
                  <Icon name="clipboard-tick" size={18} />
                  {ta("startCount")}
                </Button>
              )
            }
          />
        </div>
        {starting && <StartCountDialog onOpenChange={setStarting} />}
      </StockFrame>
    )
  }
  const d = countDiffs(c, products)
  const open = c.status === "running" || c.status === "paused"
  const canAct = open && stockCan("edit")
  const recountTo = recounts[c.id]
  const recountName = counter(c.counters.at(-1) ?? "majed")
  const togglePause = () => {
    const paused = c.status === "running"
    pauseCount(c.id, paused)
    if (paused) toast.info(tt("countPaused"), { description: tt("countPausedText") })
    else toast.info(tt("countResumed"), { description: tt("countResumedText") })
  }
  const buttons = (
    <>
      <Button variant="outline" onClick={togglePause}>
        {c.status === "paused" ? ta("resume") : ta("pause")}
      </Button>
      <Button onClick={() => setFinishing(true)} data-flow="st-finish">
        {ta("finishCount")}
      </Button>
    </>
  )
  const pct = c.total ? Math.round((c.counted / c.total) * 100) : 0
  return (
    <StockFrame actions={canAct && <div className="contents max-md:hidden">{buttons}</div>}>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
        <Card flow="st-count-card" title={t("title", { area: b(c.areaTitle) })} description={c.blind ? t("blind") : t("open")}>
          <div className="flex flex-col gap-2">
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs text-muted-foreground">{t("progress", { counted: num(c.counted), total: num(c.total), counters: names(c.counters) })}</span>
          </div>
          {c.status === "paused" && <Note>{t("paused")}</Note>}
          {c.status === "awaitingApproval" && <Note tone="warning">{t("awaiting", { amount: money(Math.abs(d.value), { whole: true }) })}</Note>}
          <CountTable c={c} />
        </Card>
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          <Card flow="st-count-diffs" title={t("diffs")}>
            <StatGrid>
              <MiniStat label={t("diffItems")} value={num(d.items)} />
              <MiniStat
                label={t("diffValue")}
                value={money(Math.abs(d.value), { whole: true })}
                caption={d.value > 0 ? t("netShort") : d.value < 0 ? t("netExtra") : t("even")}
                tone={d.value === 0 ? undefined : "warning"}
              />
            </StatGrid>
            <Note>{t("rule", { amount: money(COUNT_APPROVAL_OVER, { whole: true }) })}</Note>
          </Card>
          {open && d.items > 0 && (
            <Card title={t("recount")} description={t("recountSub")}>
              <Button
                variant="outline"
                className="w-full"
                data-flow="st-recount"
                disabled={!!recountTo || !canAct}
                onClick={() => {
                  const who = c.counters.at(-1) ?? "majed"
                  assignRecount(c.id, who)
                  toast.success(tt("recountAssigned", { name: counter(who) }), { description: tt("recountAssignedText", { n: d.items }) })
                }}
              >
                {recountTo ? t("assigned", { name: counter(recountTo) }) : t("assign", { name: recountName })}
              </Button>
            </Card>
          )}
        </div>
      </div>
      {canAct && <MobileActionBar>{buttons}</MobileActionBar>}
      {finishing && <FinishCountDialog countId={c.id} onOpenChange={setFinishing} />}
    </StockFrame>
  )
}

/* ================================================================== Purchasing */

/** Purchasing: the purchase orders (drafts suggested from reorder points); New purchase order. */
export function PurchasingTab() {
  const ta = useTranslations("stock.actions")
  const [po, setPo] = React.useState<PoInit | null>(null)
  return (
    <StockFrame
      actions={
        stockCan("create") && (
          <Button onClick={() => setPo({})} data-flow="st-new-po">
            <Icon name="add" size={18} />
            {ta("newPo")}
          </Button>
        )
      }
    >
      <PoList />
      {po && <PoDialog init={po} onOpenChange={(o) => !o && setPo(null)} />}
    </StockFrame>
  )
}

function ReceiveTable({ po }: { po: PurchaseOrder }) {
  const t = useTranslations("stock.po")
  const { lineName, month } = useStockText()
  const note = (l: PurchaseOrder["lines"][number]) =>
    backOrder(l) > 0 ? <StatusBadge tone="warning">{t("short", { n: backOrder(l) })}</StatusBadge> : <StatusBadge tone="success">{t("complete")}</StatusBadge>
  return (
    <>
      <Table head={[t("col.item"), t("col.ordered"), t("col.received"), t("col.batch"), t("col.expires"), t("col.note")]} cols={[undefined, "w-[9%]", "w-[10%]", "w-[12%]", "w-[11%]", "w-[24%]"]}>
        {po.lines.map((l, i) => (
          <tr key={i}>
            <td className={cn(TD, "truncate")}>{lineName(l)}</td>
            <td className={cn(TD, "tabular-nums text-muted-foreground")}>{num(l.ordered)}</td>
            <td className={cn(TD, "tabular-nums", backOrder(l) > 0 && "text-warning")}>{num(l.received ?? 0)}</td>
            <td className={TD}>
              <Latin>{l.batchNo ?? "—"}</Latin>
            </td>
            <td className={cn(TD, "tabular-nums")}>{l.expiry ? month(l.expiry) : "—"}</td>
            <td className={TD}>{note(l)}</td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {po.lines.map((l, i) => (
          <MobileRow
            key={i}
            icon="box-add"
            tone="muted"
            title={lineName(l)}
            sub={t("rowSub", { received: num(l.received ?? 0), ordered: num(l.ordered), batch: `⁦${l.batchNo ?? "—"}⁩` })}
            badge={note(l)}
          />
        ))}
      </MobileList>
    </>
  )
}

function OrderTable({ po }: { po: PurchaseOrder }) {
  const t = useTranslations("stock.po")
  const { lineName, money } = useStockText()
  const got = po.lines.some((l) => l.received !== undefined)
  return (
    <>
      <Table
        head={[t("col.item"), t("col.ordered"), ...(got ? [t("col.received")] : []), t("col.cost"), t("col.total")]}
        cols={[undefined, "w-[13%]", ...(got ? ["w-[13%]"] : []), "w-[15%]", "w-[17%]"]}
      >
        {po.lines.map((l, i) => (
          <tr key={i}>
            <td className={cn(TD, "truncate")}>{lineName(l)}</td>
            <td className={cn(TD, "tabular-nums")}>{num(l.ordered)}</td>
            {got && <td className={cn(TD, "tabular-nums", backOrder(l) > 0 && "text-warning")}>{num(l.received ?? 0)}</td>}
            <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{money(l.cost)}</td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{money(l.ordered * l.cost)}</td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {po.lines.map((l, i) => (
          <MobileRow key={i} icon="box" tone="muted" title={lineName(l)} sub={t("rowSubOrder", { ordered: num(l.ordered), cost: money(l.cost) })} end={<span className="text-sm tabular-nums">{money(l.ordered * l.cost)}</span>} />
        ))}
      </MobileList>
    </>
  )
}

function SupplierBill({ po }: { po: PurchaseOrder }) {
  const t = useTranslations("stock.po")
  const dates = useDates()
  return (
    <Card flow="st-po-bill" title={t("bill")} description={po.supplierBill ? t("billSub") : undefined}>
      {po.supplierBill ? (
        <div className="flex flex-col items-start gap-3">
          <StatusBadge tone={po.supplierBill.matches ? "success" : "warning"}>{t("billMatches", { no: po.supplierBill.no })}</StatusBadge>
          <span className="text-xs text-muted-foreground">{isModuleEnabled("billing") ? t("billDue", { date: dates.dayMonth(po.supplierBill.due) }) : t("billDueOnly", { date: dates.dayMonth(po.supplierBill.due) })}</span>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t("billWaiting")}</p>
      )}
    </Card>
  )
}

/**
 * Purchase order page (`/stock/purchasing/order?id=PO-2611-021`). A delivery waiting to be confirmed shows Receive (as drawn):
 * the GS1 scan note, Item · Ordered · Received · Batch · Expires · Note, This delivery and the matched supplier bill; actions
 * Report a problem · Confirm receipt. Other orders show their lines and what comes next: a draft is sent (approval over
 * SAR 15,000), a sent order is received, a received order shows its bill.
 */
export function PoPage() {
  const t = useTranslations("stock.po")
  const ta = useTranslations("stock.actions")
  const tt = useTranslations("stock.toast")
  const tn = useTranslations("shell.nav")
  const tabs = useTranslations("shell.tabs.stock")
  const ts = useTranslations("stock")
  const { branch, money, supplierName } = useStockText()
  const dates = useDates()
  const id = useSearchParams().get("id") ?? ""
  const po = usePurchaseOrder(id)
  const [receipt, setReceipt] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const crumbs = [
    { label: tn("stock"), href: "/stock" },
    { label: tabs("purchasing"), href: PURCHASING_HREF },
  ]
  if (!po) {
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={PURCHASING_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="truck"
              title={t("notFound")}
              description={t("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={PURCHASING_HREF}>{t("back")}</Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  const total = poTotal(po)
  const canAct = stockCan("create")
  const receiving = !!po.pendingDelivery
  const report = () => toast.success(tt("problemReported"), { description: tt("problemReportedText", { supplier: supplierName(po.supplierId) }) })
  const receive = () => {
    startReceiving(po.id)
    toast.info(tt("receiving"), { description: tt("receivingText") })
  }
  const items = receiving
    ? [
        { key: "problem", icon: "danger" as const, label: ta("reportProblem"), onSelect: report },
        { key: "confirm", icon: "box-add" as const, label: ta("confirmReceipt"), onSelect: () => setReceipt(true) },
      ]
    : po.status === "draft"
      ? [{ key: "send", icon: "send-2" as const, label: ta("sendPo"), onSelect: () => setSending(true) }]
      : po.status === "sent"
        ? [{ key: "receive", icon: "box-add" as const, label: ta("receive"), onSelect: receive }]
        : []
  const headerActions = canAct && (
    <>
      {receiving && (
        <>
          <Button variant="outline" onClick={report} data-flow="st-po-problem">
            {ta("reportProblem")}
          </Button>
          <Button onClick={() => setReceipt(true)} data-flow="st-po-confirm">
            {ta("confirmReceipt")}
          </Button>
        </>
      )}
      {!receiving && po.status === "draft" && <Button onClick={() => setSending(true)}>{ta("sendPo")}</Button>}
      {!receiving && po.status === "sent" && (
        <Button onClick={receive} data-flow="st-po-receive">
          {ta("receive")}
        </Button>
      )}
    </>
  )
  const eta = po.eta
  return (
    <>
      <PageTitle title={po.id} crumbs={crumbs} back={PURCHASING_HREF} />
      <MobilePageBar back={PURCHASING_HREF} title={<Latin>{po.id}</Latin>} menuTitle={<Latin>{po.id}</Latin>} items={canAct ? items : []} />
      <PageContainer>
        <PageHeader className="max-md:hidden" actions={headerActions} />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <Card
            flow="st-po-lines"
            title={receiving ? t("receiveTitle", { id: ltr(po.id) }) : t("title", { id: ltr(po.id) })}
            description={
              receiving || po.deliveryNote
                ? t("sub", { supplier: supplierName(po.supplierId), branch: branch(po.branch), dn: po.deliveryNote ?? "—" })
                : t("subOrder", { supplier: supplierName(po.supplierId), branch: branch(po.branch), date: dates.dayMonth(po.createdAt) })
            }
          >
            {receiving && <Note icon="scan-barcode">{t("scan")}</Note>}
            {receiving ? <ReceiveTable po={po} /> : <OrderTable po={po} />}
          </Card>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            {receiving || po.status === "partlyReceived" || po.status === "received" ? (
              <Card flow="st-po-delivery" title={t("delivery")}>
                <KvRows
                  rows={[
                    [t("ordered"), money(total, { whole: true })],
                    [t("received"), money(poReceivedValue(po), { whole: true })],
                    ...(total - poReceivedValue(po) > 0 ? ([[t("backOrder"), money(total - poReceivedValue(po), { whole: true }), "warning"]] as [string, string, "warning"][]) : []),
                  ]}
                />
              </Card>
            ) : (
              <Card title={t("order")}>
                <KvRows
                  rows={[
                    [t("total"), money(total, { whole: true })],
                    [t("items"), ts("items", { n: po.lines.length })],
                    ...(eta ? ([[t("arrives"), dates.dayMonth(eta)]] as [string, string][]) : []),
                  ]}
                />
                {po.status === "draft" && needsPoApproval(total) && <Note tone="warning">{t("approval", { amount: money(PO_APPROVAL_OVER, { whole: true }) })}</Note>}
                {po.status === "awaitingApproval" && <Note tone="warning">{t("waitingApproval")}</Note>}
                {po.status === "sent" && <Note>{t("sentNote", { supplier: supplierName(po.supplierId) })}</Note>}
              </Card>
            )}
            {(receiving || po.supplierBill) && <SupplierBill po={po} />}
          </div>
        </div>
      </PageContainer>
      {canAct && items.length > 0 && (
        <MobileActionBar>
          {receiving ? (
            <>
              <Button variant="outline" onClick={report} data-flow="st-po-problem">
                {ta("reportProblem")}
              </Button>
              <Button onClick={() => setReceipt(true)} data-flow="st-po-confirm">
                {ta("confirmReceipt")}
              </Button>
            </>
          ) : po.status === "draft" ? (
            <Button onClick={() => setSending(true)}>{ta("sendPo")}</Button>
          ) : (
            <Button onClick={receive} data-flow="st-po-receive">
              {ta("receive")}
            </Button>
          )}
        </MobileActionBar>
      )}
      {receipt && <ReceiptDialog poId={po.id} onOpenChange={setReceipt} />}
      {sending && <PoDialog init={{ supplierId: po.supplierId, branch: po.branch, draftId: po.id }} onOpenChange={setSending} />}
    </>
  )
}

/* ================================================================== Suppliers */

/** Suppliers: delivery time and fill rate (last 90 days), what we owe, Order (→ New purchase order); Add supplier. */
export function SuppliersTab() {
  const t = useTranslations("stock.suppliers")
  const ta = useTranslations("stock.actions")
  const ts = useTranslations("stock")
  const { b, money } = useStockText()
  const suppliers = useSuppliers()
  const [po, setPo] = React.useState<PoInit | null>(null)
  const [adding, setAdding] = React.useState(false)
  const canOrder = stockCan("create") && isTabEnabled("stock", "purchasing")
  const about = (s: (typeof suppliers)[number]) => (s.products ? t("about", { about: b(s.about), n: num(s.products) }) : b(s.about))
  const order = (id: string) =>
    canOrder && (
      <Button variant="outline" size="sm" onClick={() => setPo({ supplierId: id })}>
        {ta("order")}
      </Button>
    )
  return (
    <StockFrame
      actions={
        stockCan("create") && (
          <Button onClick={() => setAdding(true)} data-flow="st-add-supplier">
            <Icon name="add" size={18} />
            {ta("addSupplier")}
          </Button>
        )
      }
    >
      <Card flow="st-su-list" title={t("title")} description={t("sub")}>
        <Table
          head={[t("col.supplier"), t("col.deliversIn"), t("col.fillRate"), t("col.weOwe"), <span key="a" className="sr-only">{ta("order")}</span>]}
          cols={[undefined, "w-[11%]", "w-[11%]", "w-[14%]", "w-[96px]"]}
        >
          {suppliers.map((s) => (
            <tr key={s.id}>
              <td className={TD}>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm text-foreground">{s.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{about(s)}</span>
                </div>
              </td>
              <td className={TD}>{ts("days", { n: s.leadDays })}</td>
              <td className={cn(TD, "tabular-nums", s.fillRate90d < FILL_RATE_WARN && "text-warning")}>{s.fillRate90d}%</td>
              <td className={cn(TD, "whitespace-nowrap tabular-nums")}>{money(s.owed, { whole: true })}</td>
              <td className={cn(TD, "text-end")}>{order(s.id)}</td>
            </tr>
          ))}
        </Table>
        <MobileList>
          {suppliers.map((s) => (
            <MobileRow
              key={s.id}
              icon="truck"
              title={s.name}
              sub={t("rowSub", { days: ts("days", { n: s.leadDays }), rate: s.fillRate90d, owed: money(s.owed, { whole: true }) })}
              end={order(s.id) || undefined}
            />
          ))}
        </MobileList>
      </Card>
      {po && <PoDialog init={po} onOpenChange={(o) => !o && setPo(null)} />}
      {adding && <AddSupplierDialog onOpenChange={setAdding} />}
    </StockFrame>
  )
}
