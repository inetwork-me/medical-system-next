"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { can } from "@/lib/permissions"
import { isTabEnabled } from "@/lib/modules"
import { Link } from "@/i18n/navigation"
import { ButtonGroup } from "@/components/ds/button-group"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PharmacyExportDialog, type ExportRequest } from "./export"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { BRANCHES, type BranchId } from "@/modules/stock/data"
import { useSuppliers } from "@/modules/stock/store"
import { PHARMACY_TODAY } from "./data"
import { CloseBatchesDialog, ReceiveBatchDialog } from "./dialogs"
import { PharmacyFrame } from "./frame"
import { productHref } from "./href"
import { Cap, Card, DaysChip, KpiGrid, Latin, NUM, PnlCell, TD, Table, XL, usePharmacyText } from "./parts"
import { batchPnl, daysUntil, expiryBucket, isExpired, isSellable, recommendedBatch, sellOrderCompare, type PBatch } from "./rules"
import { setOffer, useLastReceived, useLedger, usePharmacyBatches, usePharmacyFigures, usePharmacyProducts, usePnl30 } from "./store"

/*
 * Pharmacy · Batches & expiry (Figma "Pharmacy · Batches & expiry"): 4 KPIs, every batch in selling order with expiry
 * buckets (≤ 90 days · expired · closed · all), branch and supplier filters (`?supplier=` from Suppliers), the action each
 * batch needs (Return to supplier · Sell first · Discount · Transfer · Write off), "Expired · act now" and how the order works.
 */

type View = "all" | "in90" | "expired" | "closed"

export function PharmacyBatches() {
  return (
    <React.Suspense fallback={null}>
      <BatchesScreen />
    </React.Suspense>
  )
}

function BatchesScreen() {
  const t = useTranslations("pharmacy")
  const tb = useTranslations("pharmacy.batches")
  const { money, pct, b, supplier, pack, branch: branchName } = usePharmacyText()
  const fig = usePharmacyFigures()
  const p30 = usePnl30()
  const batches = usePharmacyBatches()
  const products = usePharmacyProducts()
  const suppliers = useSuppliers()
  const { lines, writeOffs } = useLedger()
  const initialSupplier = useSearchParams().get("supplier")
  // The batch received last this session is marked "Just received"; the list opens on All when it wouldn't show in ≤ 90 days.
  const fresh = useLastReceived()
  const freshBatch = fresh ? batches.find((x) => x.key === fresh && !x.closed) : undefined
  const [view, setView] = React.useState<View>(initialSupplier || (freshBatch && daysUntil(freshBatch.expiry, PHARMACY_TODAY) > 90) ? "all" : "in90")
  // A batch received here (Receive batch on this tab) that ≤ 90 days wouldn't show: switch to All so its "Just received" row is on screen.
  const [seenFresh, setSeenFresh] = React.useState(fresh)
  if (fresh !== seenFresh) {
    setSeenFresh(fresh)
    if (freshBatch && daysUntil(freshBatch.expiry, PHARMACY_TODAY) > 90 && view === "in90") setView("all")
  }
  const [branch, setBranch] = React.useState<"all" | BranchId>("all")
  const [sup, setSup] = React.useState(initialSupplier ?? "all")
  const [dlg, setDlg] = React.useState(false)
  const [confirm, setConfirm] = React.useState<{ batches: PBatch[]; kind: "expired" | "returned" } | null>(null)
  const ask = (list: PBatch[], kind: "expired" | "returned") => setConfirm({ batches: list, kind })
  const canAct = can("pharmacy", "edit")
  const name = (id: string) => {
    const p = products.find((x) => x.id === id)
    return p ? b(p.fullName ?? p.name) : id
  }
  const inView = (x: PBatch) => {
    if (view === "closed") return x.closed
    if (view === "expired") return !x.closed && x.qty > 0 && isExpired(x, PHARMACY_TODAY)
    if (view === "in90") return isSellable(x, PHARMACY_TODAY) && daysUntil(x.expiry, PHARMACY_TODAY) <= 90
    return true
  }
  const list = batches
    .filter((x) => inView(x) && (branch === "all" || x.rows.some((r) => r.branch === branch)) && (sup === "all" || x.supplierId === sup))
    .sort(sellOrderCompare)
  const expired = batches.filter((x) => !x.closed && x.qty > 0 && isExpired(x, PHARMACY_TODAY)).sort(sellOrderCompare)
  const writeOffAll = () => ask(expired, "expired")
  const returnAll = () => ask(expired, "returned")
  // Export: the list as filtered, everything, or one batch (its row icon).
  const [exp, setExp] = React.useState<ExportRequest | null>(null)
  const exportRows = () => setExp({ kind: "batches", shown: list.map((x) => x.key) })
  const exportOne = (x: PBatch) => setExp({ kind: "batches", one: x.key, shown: list.map((y) => y.key) })
  return (
    <PharmacyFrame
      tab="batches"
      actions={
        <>
          <Button data-flow="ph-export" variant="outline" size="icon" className="hidden md:inline-flex xl:hidden" aria-label={t("actions.export")} onClick={exportRows}>
            <Icon name="export" size={16} />
          </Button>
          <Button data-flow="ph-export" variant="outline" className="md:max-xl:hidden" onClick={exportRows}>
            <Icon name="export" size={16} />
            {t("actions.export")}
          </Button>
          {can("pharmacy", "create") && (
            <Button data-flow="ph-receive" onClick={() => setDlg(true)}>
              <Icon name="box-add" size={16} />
              {t("actions.receive")}
            </Button>
          )}
        </>
      }
    >
      <KpiGrid>
        <StatCard icon="danger" tile="destructive" label={tb("kpi.expired")} value={tb("kpi.batchesVal", { n: fig.expired })} caption={<Cap tone="destructive">{tb("kpi.expiredCap", { amount: money(fig.expiredCost) })}</Cap>} />
        <StatCard icon="warning-2" tile="warning" label={tb("kpi.in30")} value={tb("kpi.batchesVal", { n: fig.in30 })} caption={<Cap tone="warning">{tb("kpi.in30Cap")}</Cap>} />
        <StatCard icon="timer-1" tile="warning" label={tb("kpi.in90")} value={tb("kpi.batchesVal", { n: fig.in90 })} caption={<Cap tone="warning">{tb("kpi.in90Cap")}</Cap>} />
        <StatCard
          icon="trash"
          tile="destructive"
          label={tb("kpi.wo")}
          value={money(Math.round(p30.writeOffs), { whole: true })}
          caption={<Cap tone="destructive">{tb("kpi.woCap", { n: p30.writeOffBatches, pct: pct(p30.cost ? p30.writeOffs / p30.cost : 0) })}</Cap>}
        />
      </KpiGrid>

      <Card flow="ph-batches-list" title={tb("title")} description={tb("text")}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div data-flow="ph-view" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 xl:flex-1">
            <Segmented<View>
              value={view}
              onValueChange={setView}
              aria-label={tb("chipsLabel")}
              className="w-max [&>*]:whitespace-nowrap"
              options={[
                { value: "all", label: tb("chips.all", { n: fig.batchesAll }) },
                { value: "in90", label: tb("chips.in90", { n: fig.in90 }) },
                { value: "expired", label: tb("chips.expired", { n: fig.expired }) },
                { value: "closed", label: tb("chips.closed", { n: fig.closed }) },
              ]}
            />
          </div>
          <div className="flex gap-2">
            <Select value={branch} onValueChange={(v) => setBranch(v as "all" | BranchId)}>
              <SelectTrigger className="w-full sm:w-44" aria-label={tb("allBranches")}>
                <Icon name="building-4" size={16} className="text-muted-foreground" />
                <SelectValue>{branch === "all" ? tb("allBranches") : tb("branchOpt", { branch: branchName(branch) })}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tb("allBranches")}</SelectItem>
                {BRANCHES.map((x) => (
                  <SelectItem key={x} value={x}>
                    {tb("branchOpt", { branch: branchName(x) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sup} onValueChange={setSup}>
              <SelectTrigger className="w-full sm:w-48" aria-label={tb("allSuppliers")}>
                <SelectValue>{sup === "all" ? tb("allSuppliers") : supplier(sup)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tb("allSuppliers")}</SelectItem>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {supplier(s.id)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {list.length === 0 ? (
          <EmptyState icon="box" title={tb("emptyTitle")} description={tb("empty")} className="py-10" />
        ) : (
          <>
            <Table
              head={[tb("col.n"), tb("col.product"), tb("col.batch"), tb("col.supplier"), tb("col.expires"), tb("col.left"), tb("col.cost"), tb("col.pnl"), tb("col.action"), <span key="x" className="sr-only">{t("actions.export")}</span>]}
              from="md"
              cols={["w-[4%] xl", "w-[15%]", "w-[15%] xl", "w-[14%] xl", "w-[11%]", "w-[5%] num", "w-[6%] num xl", "w-[9%] num xl", "w-[15%]", "w-[6%]"]}
            >
              {list.map((x, i) => (
                <tr key={x.key} data-flow={x.key === fresh ? "ph-new-batch" : undefined} className={cn(x.key === fresh && "bg-accent/50")}>
                  <td className={cn(TD, XL)}>{i + 1}</td>
                  <td className={TD}>
                    <div className="flex flex-col gap-0.5">
                      <Link href={productHref(x.productId)} className="text-sm text-foreground hover:underline">
                        {name(x.productId)}
                      </Link>
                      <span className="text-xs text-muted-foreground xl:hidden">
                        <Latin>{x.batchNo}</Latin> · {supplier(x.supplierId)}
                      </span>
                    </div>
                  </td>
                  <td className={cn(TD, XL)}>
                    <div className="flex flex-col items-start gap-0.5">
                      <Latin className="self-start text-sm text-foreground">{x.batchNo}</Latin>
                      {x.key === fresh ? <StatusBadge tone="info">{tb("justReceived")}</StatusBadge> : x.receivedAt && <ReceivedLine iso={x.receivedAt} />}
                    </div>
                  </td>
                  <td className={cn(TD, XL)}>{supplier(x.supplierId)}</td>
                  <td className={TD}>
                    <div className="flex flex-col items-start gap-1">
                      <span className="tabular-nums">{pack(x.expiry)}</span>
                      {!x.closed && <DaysChip expiry={x.expiry} />}
                    </div>
                  </td>
                  <td className={cn(TD, NUM)}>{x.qty}</td>
                  <td className={cn(TD, NUM, XL)}>{x.unitCost.toFixed(2)}</td>
                  <td className={cn(TD, XL)}>
                    <SoFar p={batchPnl(x.key, lines, writeOffs)} />
                  </td>
                  <td className={TD}>{canAct ? <RowAction x={x} all={batches} onClose={ask} /> : null}</td>
                  <td className={TD}>
                    <ExportIcon x={x} onClick={() => exportOne(x)} />
                  </td>
                </tr>
              ))}
            </Table>
            <ul className="flex flex-col overflow-hidden rounded-lg border md:hidden">
              {list.map((x) => (
                <li key={x.key} data-flow={x.key === fresh ? "ph-new-batch" : undefined} className={cn("flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0", x.key === fresh && "bg-accent/50")}>
                  <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <span className="text-sm font-medium text-foreground">{name(x.productId)}</span>
                    {x.key === fresh && <StatusBadge tone="info">{tb("justReceived")}</StatusBadge>}
                    <span className="text-xs text-muted-foreground">{tb("mobileLine", { batch: x.batchNo, supplier: supplier(x.supplierId), left: x.qty })}</span>
                    <StatusBadge tone={x.closed ? "neutral" : expiryBucket(x, PHARMACY_TODAY) === "later" ? "success" : expiryBucket(x, PHARMACY_TODAY) === "in90" ? "warning" : "destructive"}>
                      {x.closed ? pack(x.expiry) : `${pack(x.expiry)} · ${daysUntil(x.expiry, PHARMACY_TODAY) < 0 ? t("expiry.expired") : t("expiry.inDays", { n: daysUntil(x.expiry, PHARMACY_TODAY) })}`}
                    </StatusBadge>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    {canAct && <RowAction x={x} all={batches} onClose={ask} />}
                    <ExportIcon x={x} onClick={() => exportOne(x)} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <div className="grid auto-rows-fr gap-4 md:grid-cols-2 md:gap-6">
        <Card title={tb("act.title")} description={tb("act.text")}>
          {expired.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tb("act.none")}</p>
          ) : (
            <>
              <ul className="flex flex-col overflow-hidden rounded-lg border">
                {expired.map((x) => (
                  <li key={x.key} className="flex items-start gap-3 border-b px-3.5 py-3 last:border-b-0">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium text-foreground">
                        {b(products.find((p) => p.id === x.productId)?.short ?? { en: x.productId, ar: x.productId })} · <Latin>{x.batchNo}</Latin>
                      </span>
                      <span className="text-xs text-muted-foreground">{tb("act.line", { supplier: supplier(x.supplierId), date: pack(x.expiry), n: x.qty })}</span>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className="text-sm font-semibold text-destructive tabular-nums">
                        <bdi>{money(x.qty * x.unitCost)}</bdi>
                      </span>
                      <span className="text-xs text-muted-foreground">{tb("act.atCost")}</span>
                    </div>
                  </li>
                ))}
              </ul>
              {canAct && (
                <ButtonGroup className="mt-auto *:flex-1">
                  <Button variant="outline" onClick={returnAll}>
                    {t("actions.returnToSupplier")}
                  </Button>
                  <Button variant="destructive" onClick={writeOffAll}>
                    <Icon name="trash" size={16} />
                    {t("actions.writeOff")}
                  </Button>
                </ButtonGroup>
              )}
            </>
          )}
        </Card>
        <Card title={tb("how.title")} description={tb("how.text")}>
          <ol className="flex flex-col gap-4">
            {(["1", "2", "3", "4"] as const).map((n) => (
              <li key={n} className="flex items-start gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground">{n}</span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-semibold text-foreground">{tb(`how.s${n}`)}</span>
                  <span className="text-xs text-muted-foreground">{tb(`how.s${n}Text`)}</span>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
      {dlg && <ReceiveBatchDialog onOpenChange={(o) => !o && setDlg(false)} />}
      {exp && <PharmacyExportDialog {...exp} onOpenChange={(o) => !o && setExp(null)} />}
      {confirm && <CloseBatchesDialog batches={confirm.batches} kind={confirm.kind} onOpenChange={(o) => !o && setConfirm(null)} />}
    </PharmacyFrame>
  )
}

/** A batch row's own export (any batch, closed ones too). */
function ExportIcon({ x, onClick }: { x: PBatch; onClick: () => void }) {
  const t = useTranslations("pharmacy.export")
  return (
    <Button data-flow="ph-b-export" variant="outline" size="icon-sm" className="shrink-0" aria-label={t("batchIcon", { batch: x.batchNo })} onClick={onClick}>
      <Icon name="export" size={16} />
    </Button>
  )
}

/** P&L so far: "—" until the batch sold or lost something. */
function SoFar({ p }: { p: { qty: number; writeOffs: number; profit: number } }) {
  if (!p.qty && !p.writeOffs) return <span className="block text-end text-muted-foreground">—</span>
  return <PnlCell value={p.profit} />
}

function ReceivedLine({ iso }: { iso: string }) {
  const tb = useTranslations("pharmacy.batches")
  const { day } = usePharmacyText()
  return <span className="text-xs whitespace-nowrap text-muted-foreground">{tb("received", { date: day(iso) })}</span>
}

/**
 * What a batch needs now: closed → nothing; expired → write off; the design's own suggestion (return · discount · transfer);
 * the product's recommended batch within 90 days → "Sell first"; within 30 days → return to the supplier; else a discount.
 * Transfer needs Stock › Transfers on for the branch, otherwise the batch gets a discount instead.
 */
function RowAction({ x, all, onClose }: { x: PBatch; all: PBatch[]; onClose: (list: PBatch[], kind: "expired" | "returned") => void }) {
  const t = useTranslations("pharmacy")
  const tt = useTranslations("pharmacy.toast")
  const { money } = usePharmacyText()
  if (x.closed) return <StatusBadge tone="neutral">{t("batches.closedTag")}</StatusBadge>
  const bucket = expiryBucket(x, PHARMACY_TODAY)
  if (bucket === "expired") {
    return (
      <Button data-flow="ph-write-off" variant="outline" size="sm" onClick={() => onClose([x], "expired")}>
        <Icon name="trash" size={16} />
        {t("actions.writeOff")}
      </Button>
    )
  }
  const rec = recommendedBatch(all, x.productId, PHARMACY_TODAY)
  const transferOk = isTabEnabled("stock", "transfers") && can("stock", "create")
  let kind: "return" | "discount" | "transfer" | "sellFirst" | null = x.action ?? null
  if (kind === "transfer" && !transferOk) kind = "discount"
  if (!kind) kind = bucket === "in30" ? "return" : rec?.key === x.key && bucket === "in90" ? "sellFirst" : bucket === "in90" ? "discount" : null
  if (!kind) return null
  // A discount is applied once, from the batch's own price: after that the row shows the offer instead of the button.
  if (x.onOffer) return <StatusBadge data-flow="ph-offer" tone="info">{t("batches.onOffer", { price: money(x.sellPrice) })}</StatusBadge>
  if (kind === "sellFirst") return <StatusBadge tone="warning">{t("batches.sellFirst")}</StatusBadge>
  if (kind === "transfer") {
    return (
      <Button data-flow="ph-transfer" variant="outline" size="sm" asChild>
        <Link href="/stock/transfers">
          <Icon name="arrow-swap-horizontal" size={16} />
          {t("actions.transfer")}
        </Link>
      </Button>
    )
  }
  if (kind === "return") {
    return (
      <Button data-flow="ph-return" variant="outline" size="sm" onClick={() => onClose([x], "returned")}>
        {t("actions.returnToSupplier")}
      </Button>
    )
  }
  return (
    <Button
      data-flow="ph-discount"
      variant="outline"
      size="sm"
      onClick={() => {
        const price = setOffer(x.key)
        if (price === null) toast.warning(tt("offerRefused", { batch: x.batchNo }), { description: tt("offerRefusedText", { cost: money(x.unitCost) }) })
        else toast.success(tt("offer", { batch: x.batchNo, price: money(price) }), { description: tt("offerText") })
      }}
    >
      <Icon name="ticket-discount" size={16} />
      {t("actions.discount")}
    </Button>
  )
}
