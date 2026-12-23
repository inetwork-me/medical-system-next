"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { Bar, BarChart, Cell, LabelList, XAxis } from "recharts"

import { cn } from "@/lib/utils"
import { saveBlob, xlsxBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { ChartContainer, type ChartConfig } from "@/components/ui/chart"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { BRANCHES, type BranchId } from "@/modules/stock/data"
import { PHARMACY_TODAY, PNL_BATCH_ROWS, PNL_SUPPLIERS, PNL_WEEKS, factKey } from "./data"
import { PharmacyFrame } from "./frame"
import { Cap, Card, KpiGrid, Latin, NUM, PnlCell, TD, Table, usePharmacyText } from "./parts"
import { batchPnl, daysUntil, inWindow, pnlBy, sumPnl, type Pnl } from "./rules"
import { useLedger, usePharmacyBatches, usePharmacyFigures, usePharmacyProducts, usePnl30 } from "./store"

/*
 * Pharmacy · Profit & loss (Figma "Pharmacy · Profit & loss"). What each control drives, so no card says more than it knows:
 *  - the period drives the 4 KPIs and the By batch rows and total (sale lines in that window); Profit by week and By supplier
 *    are always the last 30 days (their descriptions say so);
 *  - the branch drives the By batch card only (it sits on that card): its rows are the batches that branch holds, and its
 *    total row is then the weighted sum of exactly those rows.
 * The rest as designed: 4 KPIs (revenue · cost of sold at each
 * batch's own cost · write-offs · profit), Profit by week (one chart per card), By supplier (write-offs count against the
 * supplier) and By batch with the "All batches" total (weighted). Export (Excel) and Print.
 */

type Range = "month" | "last30" | "year"
/** "This month" and "This year" (design figures; the session's sales are added the same way as for the last 30 days). */
const RANGES: Record<Exclude<Range, "last30">, { revenue: number; cost: number; writeOffs: number; packs: number; writeOffBatches: number; pts: number }> = {
  month: { revenue: 9310, cost: 6240, writeOffs: 140, packs: 462, writeOffBatches: 1, pts: 0.9 },
  year: { revenue: 812400, cost: 538900, writeOffs: 21600, packs: 40180, writeOffBatches: 164, pts: 1.4 },
}
const CONFIG = { profit: { label: "Profit", color: "var(--chart-1)" } } satisfies ChartConfig

export function PharmacyPnl() {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.pnl")
  const tt = useTranslations("pharmacy.toast")
  const { money, pct, b, supplier, ar, n2, branch: branchName } = usePharmacyText()
  const p30 = usePnl30()
  const fig = usePharmacyFigures()
  const batches = usePharmacyBatches()
  const products = usePharmacyProducts()
  const { lines, writeOffs, session } = useLedger()
  const [range, setRange] = React.useState<Range>("last30")
  const [branch, setBranch] = React.useState<"all" | BranchId>("all")
  const [all, setAll] = React.useState(false)

  const k =
    range === "last30"
      ? { revenue: p30.revenue, cost: p30.cost, writeOffs: p30.writeOffs, packs: p30.packs, writeOffBatches: p30.writeOffBatches, pts: 2.1 }
      : (() => {
          const r = RANGES[range]
          return { ...r, revenue: r.revenue + p30.delta.revenue, cost: r.cost + p30.delta.cost, writeOffs: r.writeOffs + p30.delta.writeOffs, packs: r.packs + p30.delta.qty }
        })()
  const profit = k.revenue - k.cost - k.writeOffs
  const margin = k.revenue ? profit / k.revenue : 0
  // The period's window in days back from today: this month = since the 1st, this year = since 1 January.
  const windowDays = range === "last30" ? 30 : -daysUntil(range === "month" ? `${PHARMACY_TODAY.slice(0, 7)}-01` : `${PHARMACY_TODAY.slice(0, 4)}-01-01`, PHARMACY_TODAY)
  const winLines = inWindow(lines, PHARMACY_TODAY, windowDays)
  const winWriteOffs = inWindow(writeOffs, PHARMACY_TODAY, windowDays)

  // Week 5 (in progress) carries this session's profit.
  const weeks = PNL_WEEKS.map((v, i) => (i === PNL_WEEKS.length - 1 ? v + p30.delta.profit : v))
  const data = weeks.map((v, i) => ({ wk: i + 1, profit: Math.round(v), now: i === weeks.length - 1 }))

  // By supplier: the design's 30-day figures + what the session sold and wrote off from each supplier's batches.
  const supplierOf = (key: string) => batches.find((x) => x.key === key)?.supplierId
  const sessionBy = pnlBy(session.lines, p30.deltaWriteOffs, (x) => supplierOf(factKey(x.productId, x.batchNo)))
  const sup = PNL_SUPPLIERS.map((s) => {
    const d = sessionBy.get(s.supplierId)
    const revenue = s.revenue + (d?.revenue ?? 0)
    const profitS = s.profit + (d?.profit ?? 0)
    return { ...s, revenue, profit: profitS, writeOffs: s.writeOffs + (d?.writeOffs ?? 0), margin: revenue ? profitS / revenue : 0 }
  })
  const most = [...sup].sort((x, y) => y.writeOffs - x.writeOffs)[0]?.supplierId

  // By batch: the design's rows (top movers and losses); "See all" lists every batch with a sale or a write-off.
  const keyed = all
    ? [...new Set([...winLines, ...winWriteOffs].map((x) => factKey(x.productId, x.batchNo)))]
    : PNL_BATCH_ROWS.map(([pid, no]) => factKey(pid, no))
  const rows = keyed
    .map((key) => ({ key, batch: batches.find((x) => x.key === key), pnl: batchPnl(key, winLines, winWriteOffs) }))
    .filter((r) => branch === "all" || r.batch?.rows.some((x) => x.branch === branch))
  if (all) rows.sort((x, y) => y.pnl.profit - x.pnl.profit)
  // Total row: all batches (the KPIs' figures) or, for one branch, exactly the rows above it (weighted).
  const shown = sumPnl(rows.map((r) => r.pnl))
  const total =
    branch === "all"
      ? { label: tp("batch.total", { n: fig.batchesAll }), qty: k.packs, avg: k.packs ? k.revenue / k.packs : undefined, wo: k.writeOffs, profit, margin }
      : { label: tp("batch.totalBranch", { branch: branchName(branch), n: rows.length }), qty: shown.qty, avg: shown.avgSold, wo: shown.writeOffs, profit: shown.profit, margin: shown.margin }
  const name = (key: string) => {
    const p = products.find((x) => x.id === key.split(":")[0])
    return p ? b(p.short) : key
  }

  const exportRows = () => {
    const head = [tp("batch.col.product"), tp("batch.col.batch"), tp("batch.col.supplier"), tp("batch.col.sold"), tp("batch.col.avgSold"), tp("batch.col.cost"), tp("batch.col.wo"), tp("batch.col.pnl")]
    const body = rows.map((r) => [name(r.key), r.key.split(":")[1], supplier(r.batch?.supplierId), String(r.pnl.qty), r.pnl.avgSold?.toFixed(2) ?? "", r.batch?.unitCost.toFixed(2) ?? "", r.pnl.writeOffs.toFixed(2), r.pnl.profit.toFixed(2)])
    const file = `${tp("file")}-${PHARMACY_TODAY}.xlsx`
    saveBlob(xlsxBlob(head, body, { sheet: tp("batch.title"), rtl: ar }), file)
    toast.success(tt("exported", { file }), { description: tt("exportedText") })
  }

  return (
    <PharmacyFrame
      tab="pnl"
      actions={
        <>
          <Button data-flow="ph-pnl-export" variant="outline" onClick={exportRows}>
            <Icon name="export" size={16} />
            {t("actions.export")}
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Icon name="printer" size={16} />
            {t("actions.print")}
          </Button>
        </>
      }
    >
      <div data-flow="ph-range" className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Segmented<Range>
          value={range}
          onValueChange={setRange}
          aria-label={tp("rangeLabel")}
          className="sm:w-max [&>*]:whitespace-nowrap"
          options={[
            { value: "month", label: tp("range.month") },
            { value: "last30", label: tp("range.last30") },
            { value: "year", label: tp("range.year") },
          ]}
        />
      </div>

      <KpiGrid flow="ph-pnl-kpis">
        <StatCard icon="money-recive" tile="accent" label={tp("kpi.revenue")} value={money(Math.round(k.revenue), { whole: true })} caption={tp("kpi.revenueCap", { n: k.packs.toLocaleString("en-US") })} />
        <StatCard icon="receipt-2" tile="accent" label={tp("kpi.cost")} value={money(Math.round(k.cost), { whole: true })} caption={tp("kpi.costCap")} />
        <StatCard icon="trash" tile="destructive" label={tp("kpi.wo")} value={money(Math.round(k.writeOffs), { whole: true })} caption={<Cap tone="destructive">{tp("kpi.woCap", { n: k.writeOffBatches })}</Cap>} />
        <StatCard icon="trend-up" tile="success" label={tp("kpi.profit")} value={money(Math.round(profit), { whole: true })} caption={<Cap tone="success">{tp("kpi.profitCap", { pct: pct(margin), pts: k.pts })}</Cap>} />
      </KpiGrid>

      <div className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_388px]">
        <Card title={tp("week.title")} description={tp("week.text")}>
          <div role="img" aria-label={tp("week.aria", { list: data.map((d) => `${tp("week.wk", { n: d.wk })} ${d.profit.toLocaleString("en-US")}`).join(", ") })} className="relative min-h-[240px] flex-1">
            <ChartContainer config={CONFIG} className="absolute inset-0 aspect-auto h-full w-full">
              <BarChart data={data} margin={{ top: 24, right: 8, bottom: 0, left: 8 }} barCategoryGap="22%" accessibilityLayer>
                <XAxis
                  dataKey="wk"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  reversed={ar}
                  tickFormatter={(v: number) => (v === data.length ? tp("week.wkNow", { n: v }) : tp("week.wk", { n: v }))}
                />
                <Bar dataKey="profit" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {data.map((d) => (
                    <Cell key={d.wk} fill={d.now ? "var(--accent)" : "var(--color-profit)"} />
                  ))}
                  <LabelList dataKey="profit" position="top" className="fill-foreground text-xs font-semibold" formatter={(v: unknown) => Number(v).toLocaleString("en-US")} />
                </Bar>
              </BarChart>
            </ChartContainer>
          </div>
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-[3px] bg-chart-1" />
              {tp("week.legend")}
            </li>
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-[3px] bg-accent" />
              {tp("week.legendNow")}
            </li>
          </ul>
        </Card>
        <Card flow="ph-pnl-sup" title={tp("sup.title")} description={tp("sup.text")}>
          <ul className="flex flex-col overflow-hidden rounded-lg border">
            {sup.map((s) => (
              <li key={s.supplierId} data-flow={s.supplierId === most ? "ph-sup-most" : undefined} className="flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{supplier(s.supplierId)}</span>
                  <span className="text-xs text-muted-foreground">
                    {s.supplierId === most ? tp("sup.lineWo", { n: s.batches, pct: pct(s.margin), amount: money(s.writeOffs, { whole: true }) }) : tp("sup.line", { n: s.batches, pct: pct(s.margin) })}
                  </span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <PnlCell value={s.profit} />
                  {s.supplierId === most && <span className="text-xs text-warning">{tp("sup.most")}</span>}
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-auto flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3">
            <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">{tp("sup.all")}</span>
            <PnlCell value={sup.reduce((n, s) => n + s.profit, 0)} />
          </div>
        </Card>
      </div>

      <Card
        flow="ph-pnl-batches"
        title={tp("batch.title")}
        description={tp("batch.text")}
        action={
          <div className="flex items-center gap-2">
            <Select value={branch} onValueChange={(v) => setBranch(v as "all" | BranchId)}>
              <SelectTrigger data-flow="ph-pnl-branch" size="sm" className="w-40" aria-label={tp("allBranches")}>
                <Icon name="building-4" size={16} className="text-muted-foreground" />
                <SelectValue>{branch === "all" ? tp("allBranches") : tp("branchOpt", { branch: branchName(branch) })}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tp("allBranches")}</SelectItem>
                {BRANCHES.map((x) => (
                  <SelectItem key={x} value={x}>
                    {tp("branchOpt", { branch: branchName(x) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!all && (
              <Button data-flow="ph-pnl-all" variant="outline" size="sm" onClick={() => setAll(true)}>
                {tp("batch.seeAll", { n: fig.batchesAll })}
                <Icon name="arrow-right-1" size={16} />
              </Button>
            )}
          </div>
        }
      >
        <Table
          head={[tp("batch.col.product"), tp("batch.col.batch"), tp("batch.col.supplier"), tp("batch.col.sold"), tp("batch.col.avgSold"), tp("batch.col.cost"), tp("batch.col.wo"), tp("batch.col.pnl")]}
          cols={["w-[20%]", "w-[11%]", "w-[19%]", "w-[8%] num", "w-[9%] num", "w-[9%] num", "w-[12%] num", "w-[12%] num"]}
          foot={
            <tr>
              <td className={TD} colSpan={3}>
                {total.label}
              </td>
              <td className={cn(TD, NUM)}>{total.qty.toLocaleString("en-US")}</td>
              <td className={cn(TD, NUM)}>{total.avg !== undefined ? n2(total.avg) : "—"}</td>
              <td className={cn(TD, NUM)}>—</td>
              <td className={cn(TD, NUM)}>
                <bdi>{money(total.wo)}</bdi>
              </td>
              <td className={TD}>
                <PnlCell value={total.profit} note={tp("batch.margin", { pct: pct(total.margin) })} />
              </td>
            </tr>
          }
        >
          {rows.map((r) => (
            <tr key={r.key}>
              <td className={TD}>{name(r.key)}</td>
              <td className={TD}>
                <Latin>{r.key.split(":")[1]}</Latin>
              </td>
              <td className={TD}>{supplier(r.batch?.supplierId)}</td>
              <td className={cn(TD, NUM)}>{r.pnl.qty}</td>
              <td className={cn(TD, NUM)}>{r.pnl.avgSold !== undefined ? n2(r.pnl.avgSold) : "—"}</td>
              <td className={cn(TD, NUM)}>{r.batch ? n2(r.batch.unitCost) : "—"}</td>
              <td className={cn(TD, NUM)}>{r.pnl.writeOffQty ? <bdi>{tp("batch.woVal", { n: r.pnl.writeOffQty, amount: money(r.pnl.writeOffs) })}</bdi> : "—"}</td>
              <td className={TD}>
                <BatchPnl p={r.pnl} />
              </td>
            </tr>
          ))}
        </Table>
        <ul className="flex flex-col overflow-hidden rounded-lg border xl:hidden">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{name(r.key)}</span>
                <span className="text-xs text-muted-foreground">{tp("batch.mobileLine", { batch: r.key.split(":")[1], supplier: supplier(r.batch?.supplierId), n: r.pnl.qty })}</span>
              </div>
              <BatchPnl p={r.pnl} />
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3 xl:hidden">
          <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">{total.label}</span>
          <PnlCell value={total.profit} note={tp("batch.margin", { pct: pct(total.margin) })} />
        </div>
      </Card>
    </PharmacyFrame>
  )
}

/** A batch's P&L: margin under it, "Write-off" when nothing sold and it was written off, "—" when nothing happened. */
function BatchPnl({ p }: { p: Pnl }) {
  const tp = useTranslations("pharmacy.pnl")
  const { pct } = usePharmacyText()
  if (!p.qty && !p.writeOffs) return <span className="block text-end text-muted-foreground">—</span>
  return <PnlCell value={p.profit} note={p.qty ? tp("batch.margin", { pct: pct(p.margin) }) : tp("batch.woTag")} />
}

