"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { can } from "@/lib/permissions"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import type { Product } from "@/modules/stock/data"
import { useSuppliers } from "@/modules/stock/store"
import { PharmacyExportDialog, PharmacyExportHost } from "./export"
import { MAX_PER_RX, PHARMACY_BRANCH, PHARMACY_TODAY, WINDOW_DAYS } from "./data"
import { AddProductDialog, ReceiveBatchDialog } from "./dialogs"
import { PHARMACY_HREF, batchesBySupplierHref } from "./href"
import { Card, Chip, DaysChip, IconTile, KvRows, Latin, MiniStat, NUM, PnlCell, TD, Table, expiryTone, usePharmacyText } from "./parts"
import { batchPnl, daysUntil, expiryBucket, inWindow, productPnl, sellOrder, sellOrderCompare, sumPnl, weightedCost, type PBatch } from "./rules"
import { useLedger, usePharmacyBatches, usePharmacyProducts } from "./store"

/*
 * Pharmacy · Product page (Figma "Product · Amlodipine 5 mg", `/pharmacy/products/product?id=`): head card (stock, weighted
 * cost, price, average sold; Reorder · Storage · Dispensing · Sold), Sell next, every batch with its supplier, expiry, cost,
 * average sold and P&L (weighted "All batches" row), P&L · all batches and the product's suppliers.
 */

type Dlg = "receive" | "edit" | "export" | null

export function ProductPage() {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.productPage")
  const { b } = usePharmacyText()
  const id = useSearchParams().get("id") ?? ""
  const products = usePharmacyProducts()
  const p = products.find((x) => x.id === id)
  const [dlg, setDlg] = React.useState<Dlg>(null)
  const crumbs = [
    { label: t("title"), href: PHARMACY_HREF },
    { label: t("tabs.products"), href: `${PHARMACY_HREF}/products` },
  ]
  if (!p) {
    return (
      <>
        <PageTitle title={tp("back")} crumbs={crumbs} back={`${PHARMACY_HREF}/products`} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="pill"
              title={tp("notFound")}
              description={tp("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={`${PHARMACY_HREF}/products`}>{tp("back")}</Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  const canEdit = can("pharmacy", "edit")
  const canAdd = can("pharmacy", "create")
  return (
    <>
      <PageTitle title={b(p.short)} crumbs={crumbs} back={`${PHARMACY_HREF}/products`} mobileTitle />
      <PageContainer>
        <PageHeader
          actions={
            <>
              <Button data-flow="ph-p-export" variant="outline" onClick={() => setDlg("export")}>
                <Icon name="export" size={16} />
                {t("actions.export")}
              </Button>
              {canEdit && (
                <Button data-flow="ph-edit-product" variant="outline" onClick={() => setDlg("edit")}>
                  <Icon name="edit-2" size={16} />
                  {t("actions.editProduct")}
                </Button>
              )}
              {canAdd && (
                <Button data-flow="ph-receive" onClick={() => setDlg("receive")}>
                  <Icon name="box-add" size={16} />
                  {t("actions.receive")}
                </Button>
              )}
            </>
          }
        />
        <Body productId={p.id} />
      </PageContainer>
      {dlg === "receive" && <ReceiveBatchDialog productId={p.id} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg === "edit" && <AddProductDialog edit={p} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg === "export" && <PharmacyExportDialog kind="products" one={p.id} onOpenChange={(o) => !o && setDlg(null)} />}
      <PharmacyExportHost />
    </>
  )
}

function Body({ productId }: { productId: string }) {
  const tp = useTranslations("pharmacy.productPage")
  const t = useTranslations("pharmacy")
  const { b, money, pct, supplier, pack, day, signed, n2 } = usePharmacyText()
  const products = usePharmacyProducts()
  const all = usePharmacyBatches()
  const { lines, writeOffs } = useLedger()
  const p = products.find((x) => x.id === productId)!
  const mine = all.filter((x) => x.productId === productId)
  const order = sellOrder(mine, productId, PHARMACY_TODAY)
  const openKeys = new Set(order.map((x) => x.key))
  // Open batches in selling order, then the rest (expired ones still on the shelf, closed ones) by expiry.
  const listed = [...order, ...mine.filter((x) => !openKeys.has(x.key)).sort(sellOrderCompare)]
  const [view, setView] = React.useState<"all" | "open">("all")
  const rows = view === "open" ? order : listed
  const total = productPnl(productId, lines, writeOffs)
  const stock = order.reduce((n, x) => n + x.qty, 0)
  const sold30 = inWindow(lines, PHARMACY_TODAY, WINDOW_DAYS)
    .filter((l) => l.productId === productId)
    .reduce((n, l) => n + l.qty, 0)
  const perDay = sold30 / WINDOW_DAYS
  const main = p.suppliers.find((s) => s.main) ?? p.suppliers[0]
  const wo = writeOffs.filter((w) => w.productId === productId)
  const woFirst = wo[0]
  const cat = t(`category.${p.category}`)
  const rx = p.rxOnly ? tp("rxOnly") : tp("otc")
  const storage = p.coldChain ? tp("fridge") : tp("room")
  const meta = p.sub ? tp("meta", { cat, sub: b(p.sub), rx, vat: p.vatRate, storage }) : tp("metaNoSub", { cat, rx, vat: p.vatRate, storage })
  const max = MAX_PER_RX[p.id]
  const supplierCount = new Set(mine.map((x) => x.supplierId)).size
  const left = mine.reduce((n, x) => n + x.qty, 0)
  const received = mine.reduce((n, x) => n + x.receivedQty, 0)
  const recvCost = weightedCost(mine, "received")
  const mainShort = supplier(main?.supplierId).split(" ").slice(0, 2).join(" ")

  return (
    <>
      <div className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Head card */}
        <Card flow="ph-pp-head">
          <div className="flex items-start gap-4">
            <IconTile icon="pill" className="size-12" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <h2 className="text-xl font-semibold text-foreground">{b(p.fullName ?? p.name)}</h2>
              <p className="text-xs text-muted-foreground">{meta}</p>
              <div className="flex flex-wrap gap-1.5">
                <Chip className="rounded-sm">{`SKU ${p.sku}`}</Chip>
                {p.sfdaCode && <Chip className="rounded-sm">{`SFDA ${p.sfdaCode}`}</Chip>}
                {p.gtin && <Chip className="rounded-sm">{`GTIN ${p.gtin}`}</Chip>}
              </div>
            </div>
          </div>
          <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4">
            <MiniStat label={tp("inStock")} value={stock} caption={tp("openBatches", { n: order.length })} />
            <MiniStat label={tp("avgCost")} value={weightedCost(order, "left") !== undefined ? money(weightedCost(order, "left")!) : "—"} caption={tp("weighted")} />
            <MiniStat label={tp("sellPrice")} value={money(p.prices.counter)} caption={p.sfdaMaxPrice ? tp("sfdaMax", { amount: money(p.sfdaMaxPrice) }) : tp("noMax")} />
            <MiniStat label={tp("avgSold")} value={total.avgSold !== undefined ? money(total.avgSold) : "—"} caption={tp("allSold", { n: total.qty })} />
          </div>
          <KvRows
            rows={[
              [tp("reorder"), tp("reorderVal", { point: p.reorder[PHARMACY_BRANCH].point, qty: p.reorder[PHARMACY_BRANCH].qty, supplier: mainShort })],
              [tp("storage"), tp(`storageVal.${p.coldChain ? "fridge" : "room"}`)],
              [tp("dispensing"), p.rxOnly ? (max ? tp("dispRx", { n: max }) : tp("dispRxNoMax")) : tp("dispOtc")],
              [tp("sold30"), sold30 ? tp("sold30Val", { n: sold30, perDay: perDay.toFixed(1), days: perDay ? Math.round(stock / perDay) : "—" }) : tp("sold30None")],
            ]}
          />
        </Card>
        <SellNext order={order} />
      </div>

      {/* Batches */}
      <Card
        flow="ph-pp-batches"
        title={tp("batches.title")}
        description={tp("batches.text", { n: listed.length, open: order.length })}
        action={
          <Segmented<"all" | "open">
            value={view}
            onValueChange={setView}
            aria-label={tp("batches.show")}
            options={[
              { value: "all", label: tp("batches.all") },
              { value: "open", label: tp("batches.open") },
            ]}
          />
        }
      >
        <Table
          head={[tp("batches.col.n"), tp("batches.col.batch"), tp("batches.col.supplier"), tp("batches.col.expires"), tp("batches.col.left"), tp("batches.col.cost"), tp("batches.col.price"), tp("batches.col.avgSold"), tp("batches.col.sold"), tp("batches.col.pnl")]}
          cols={["w-[4%]", "w-[13%]", "w-[15%]", "w-[11%]", "w-[11%] num", "w-[7%] num", "w-[8%] num", "w-[8%] num", "w-[6%] num", "w-[11%] num"]}
          foot={
            <tr>
              <td className={TD}>Σ</td>
              <td className={TD}>{tp("batches.total")}</td>
              <td className={TD}>{tp("batches.suppliers", { n: supplierCount })}</td>
              <td className={TD} />
              <td className={cn(TD, NUM)}>{`${left} / ${received}`}</td>
              <td className={cn(TD, NUM)}>{recvCost !== undefined ? n2(recvCost) : "—"}</td>
              <td className={cn(TD, NUM)}>—</td>
              <td className={cn(TD, NUM)}>{total.avgSold !== undefined ? n2(total.avgSold) : "—"}</td>
              <td className={cn(TD, NUM)}>{total.qty}</td>
              <td className={TD}>
                <PnlCell value={total.profit} note={tp("batches.margin", { pct: pct(total.margin) })} />
              </td>
            </tr>
          }
        >
          {rows.map((x) => {
            const bp = batchPnl(x.key, lines, writeOffs)
            const i = order.findIndex((o) => o.key === x.key)
            return (
              <tr key={x.key}>
                <td className={TD}>{i >= 0 ? i + 1 : "—"}</td>
                <td className={TD}>
                  <div className="flex flex-col gap-0.5">
                    <Latin className="self-start text-sm text-foreground">{x.batchNo}</Latin>
                    <span className="text-xs text-muted-foreground">
                      {x.closed ? (bp.writeOffQty ? tp("batches.closedWo", { n: bp.writeOffQty }) : tp("batches.closedOut")) : x.receivedAt ? tp("batches.received", { date: day(x.receivedAt) }) : ""}
                    </span>
                  </div>
                </td>
                <td className={TD}>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm text-foreground">{supplier(x.supplierId)}</span>
                    {x.invoice && <Latin className="self-start text-xs text-muted-foreground">{tp("batches.inv", { no: x.invoice })}</Latin>}
                  </div>
                </td>
                <td className={TD}>
                  <div className="flex flex-col items-start gap-1">
                    <span className="tabular-nums">{pack(x.expiry)}</span>
                    {(!x.closed || daysUntil(x.expiry, PHARMACY_TODAY) < 0) && <DaysChip expiry={x.expiry} />}
                  </div>
                </td>
                <td className={cn(TD, NUM)}>{`${x.qty} / ${x.receivedQty}`}</td>
                <td className={cn(TD, NUM)}>{n2(x.unitCost)}</td>
                <td className={cn(TD, NUM)}>{n2(x.sellPrice)}</td>
                <td className={cn(TD, NUM)}>{bp.avgSold !== undefined ? n2(bp.avgSold) : "—"}</td>
                <td className={cn(TD, NUM)}>{bp.qty}</td>
                <td className={TD}>
                  <PnlCell value={bp.profit} note={bp.qty ? tp("batches.margin", { pct: pct(bp.margin) }) : undefined} />
                </td>
              </tr>
            )
          })}
        </Table>
        <ul className="flex flex-col overflow-hidden rounded-lg border xl:hidden">
          {rows.map((x) => {
            const bp = batchPnl(x.key, lines, writeOffs)
            return (
              <li key={x.key} className="flex items-start gap-3 border-b px-3.5 py-3 last:border-b-0">
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <span className="text-sm font-medium text-foreground">{tp("batches.mobileHead", { batch: x.batchNo, supplier: supplier(x.supplierId) })}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{tp("batches.mobileLine", { date: pack(x.expiry), left: x.qty, received: x.receivedQty })}</span>
                  <div className="flex flex-wrap gap-1.5">
                    <Chip className="rounded-sm">{tp("batches.costChip", { cost: n2(x.unitCost) })}</Chip>
                    {bp.avgSold !== undefined && <Chip className="rounded-sm">{tp("batches.avgChip", { avg: n2(bp.avgSold) })}</Chip>}
                  </div>
                </div>
                <PnlCell value={bp.profit} note={bp.qty ? tp("batches.margin", { pct: pct(bp.margin) }) : undefined} />
              </li>
            )
          })}
        </ul>
        <div className="flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3 xl:hidden">
          <span className="min-w-0 flex-1 text-xs text-foreground">{tp("batches.mobileTotal", { n: total.qty, amount: total.avgSold !== undefined ? money(total.avgSold) : "—" })}</span>
          <span className={cn("text-sm font-semibold tabular-nums", total.profit < 0 ? "text-destructive" : "text-success")}>
            <bdi>{signed(total.profit)}</bdi>
          </span>
        </div>
      </Card>

      <div className="grid auto-rows-fr gap-4 md:gap-6 xl:grid-cols-2">
        <Card flow="ph-pp-pnl" title={tp("pnl.title")} description={tp("pnl.text")}>
          <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-3">
            <MiniStat label={tp("pnl.revenue")} value={money(total.revenue)} caption={tp("pnl.packs", { n: total.qty })} />
            <MiniStat label={tp("pnl.cost")} value={money(total.cost)} caption={tp("pnl.byCost")} />
            <MiniStat
              label={tp("pnl.written")}
              value={money(total.writeOffs)}
              caption={woFirst ? <Latin>{tp("pnl.writtenCap", { batch: woFirst.batchNo, n: total.writeOffQty })}</Latin> : tp("pnl.writtenNone")}
              tone={woFirst ? "destructive" : undefined}
            />
            <MiniStat label={tp("pnl.profit")} value={money(total.profit)} caption={tp("pnl.margin", { pct: pct(total.margin) })} tone={total.profit < 0 ? "destructive" : "success"} />
          </div>
        </Card>
        <SupplierCard product={p} batches={mine} />
      </div>
    </>
  )
}

function SellNext({ order }: { order: PBatch[] }) {
  const tp = useTranslations("pharmacy.productPage")
  const { supplier, pack, packMonth, days } = usePharmacyText()
  const first = order[0]
  if (!first) {
    return (
      <Card title={tp("next.title")} description={tp("next.text")}>
        <p className="text-sm text-muted-foreground">{tp("next.none")}</p>
      </Card>
    )
  }
  const bucket = expiryBucket(first, PHARMACY_TODAY)
  const oldest = [...order].sort((x, y) => (x.receivedAt ?? "9").localeCompare(y.receivedAt ?? "9"))[0]
  const share = first.receivedQty ? first.qty / first.receivedQty : 0
  return (
    <Card flow="ph-pp-next" title={tp("next.title")} description={tp("next.text")}>
      <div className="flex items-center gap-2">
        <Latin className="min-w-0 flex-1 text-xl font-semibold text-foreground">{first.batchNo}</Latin>
        <StatusBadge tone={bucket === "later" ? "success" : expiryTone(bucket)}>{tp("next.sellFirst")}</StatusBadge>
      </div>
      <p className="text-xs text-muted-foreground">{tp("next.line", { supplier: supplier(first.supplierId), date: pack(first.expiry), n: days(first.expiry) })}</p>
      <div className="flex flex-col gap-2">
        <div className="flex items-center text-xs">
          <span className="min-w-0 flex-1 text-muted-foreground">{tp("next.left")}</span>
          <span className="font-semibold text-foreground tabular-nums">
            <bdi>{`${first.qty} / ${first.receivedQty}`}</bdi>
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={first.receivedQty} aria-valuenow={first.qty} aria-label={tp("next.left")}>
          <div className={cn("h-full rounded-full", bucket === "later" ? "bg-success" : "bg-warning")} style={{ width: `${Math.round(share * 100)}%` }} />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Chip tone="info">{tp("next.soonest")}</Chip>
        {oldest?.key === first.key && <Chip tone="info">{tp("next.oldest")}</Chip>}
      </div>
      {order.length > 1 && (
        <ol className="flex flex-col overflow-hidden rounded-lg border">
          {order.slice(1).map((x, i) => (
            <li key={x.key} className="flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground tabular-nums">{i + 2}</span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <Latin className="self-start text-sm font-medium text-foreground">{x.batchNo}</Latin>
                <span className="text-xs text-muted-foreground">{tp(i === order.length - 2 ? "next.last" : "next.then", { month: packMonth(x.expiry), left: x.qty })}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

function SupplierCard({ product: p, batches }: { product: Product; batches: PBatch[] }) {
  const tp = useTranslations("pharmacy.productPage")
  const { money, supplier } = usePharmacyText()
  const { lines, writeOffs } = useLedger()
  const suppliers = useSuppliers()
  const main = p.suppliers.find((s) => s.main) ?? p.suppliers[0]
  const ids = [...new Set([main?.supplierId, ...batches.map((x) => x.supplierId)].filter(Boolean) as string[])]
  return (
    <Card title={tp("sup.title")} description={tp("sup.text")}>
      <ul className="flex flex-col overflow-hidden rounded-lg border">
        {ids.map((sid) => {
          const theirs = batches.filter((x) => x.supplierId === sid)
          const open = theirs.filter((x) => !x.closed)
          const latest = [...theirs].sort((x, y) => (y.receivedAt ?? "").localeCompare(x.receivedAt ?? ""))[0]
          const sp = sumPnl(theirs.map((x) => batchPnl(x.key, lines, writeOffs)))
          const lead = p.suppliers.find((s) => s.supplierId === sid)?.leadDays ?? suppliers.find((s) => s.id === sid)?.leadDays ?? 0
          const isMain = sid === main?.supplierId
          const line = open.length
            ? tp("sup.open", { n: open.length, cost: latest ? money(latest.unitCost) : "—", days: lead })
            : sp.writeOffQty
              ? tp("sup.closed", { n: theirs.length, cost: latest ? money(latest.unitCost) : "—", wo: sp.writeOffQty })
              : tp("sup.closedNoWo", { n: theirs.length, cost: latest ? money(latest.unitCost) : "—" })
          return (
            <li key={sid} className="border-b last:border-b-0">
              <Link href={batchesBySupplierHref(sid)} data-flow="ph-pp-sup" aria-label={tp("sup.view", { supplier: supplier(sid) })} className="flex items-center gap-3 px-3.5 py-3 outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{supplier(sid)}</span>
                  <span className="text-xs text-muted-foreground">{line}</span>
                </div>
                {isMain && <StatusBadge tone="info">{tp("sup.main")}</StatusBadge>}
                {!isMain && sp.profit < 0 && <StatusBadge tone="destructive">{tp("sup.loss")}</StatusBadge>}
                <Icon name="arrow-right-1" size={18} className="shrink-0 text-muted-foreground" />
              </Link>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
