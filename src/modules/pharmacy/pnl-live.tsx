"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError, exportPharmacyPnl, getPharmacyPnl, listPharmacyPnlBatches, listPharmacyPnlSuppliers, type ApiPharmacyPnl, type ApiPnlBatch, type ApiPnlPeriod, type ApiPnlSupplier, type ApiPnlTotal } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { can } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { usePaged } from "@/modules/stock/use-paged"
import { PharmacyFrame } from "./frame"
import { Cap, Card, KpiGrid, Latin, NUM, PnlCell, TD, Table, num, usePharmacyText } from "./parts"

const PnlWeeks = dynamic(() => import("./pnl-weeks"), { ssr: false, loading: () => <Skeleton className="min-h-[240px] flex-1" /> })

const PER_PAGE = 20
/** Batches the card shows until See all is pressed. */
const TOP = 7

/** The tiles, weeks and suppliers of a period. The figures of the period before stay on the screen until the new ones are here. */
function useFigures(period: ApiPnlPeriod) {
  const [data, setData] = React.useState<ApiPharmacyPnl | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getPharmacyPnl(period, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setFailed(false)
        setData(res.data)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [period, tick])
  return {
    data: failed ? null : data,
    failed,
    retry: () => {
      setFailed(false)
      setTick((n) => n + 1)
    },
  }
}

/** Pharmacy · Profit & loss on the API (PHA-05). The period sets the tiles and By batch; the weeks and the suppliers are always the last 30 days. */
export function PharmacyPnlLive() {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.pnl")
  const tb = useTranslations("pharmacy.batches.live")
  const tl = useTranslations("pharmacy.products.live")
  const tt = useTranslations("pharmacy.toast")
  const tw = useTranslations("physiotherapy.plans")
  const locale = useLocale()
  const { money, pct } = usePharmacyText()
  const [period, setPeriod] = React.useState<ApiPnlPeriod>("last30")
  // Null until the user picks one: the server then uses the branch of the session.
  const [branch, setBranch] = React.useState<number | "all" | null>(null)
  const [exporting, setExporting] = React.useState(false)
  const leaving = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => leaving.current?.abort(), [])
  const { data, failed, retry } = useFigures(period)

  // The branch on screen: the one picked, else the branch of the session when the user may see it, else every branch.
  const shown = branch ?? (data?.branches.some((x) => x.id === data.session_branch_id) ? data.session_branch_id : null) ?? "all"

  const download = () => {
    if (exporting || !data) return
    const asking = new AbortController()
    leaving.current = asking
    setExporting(true)
    const file = `${tp("file")}-${data.today}.csv`
    exportPharmacyPnl({ period, branch_id: shown }, locale, asking.signal).then(
      (blob) => {
        if (asking.signal.aborted) return
        setExporting(false)
        if (!blob) {
          toast.message(tw("exportLater"), { description: tw("exportLaterText") })
          return
        }
        saveBlob(blob, file)
        toast.success(tt("exported", { file }), { description: tl("exportedText") })
      },
      (e: unknown) => {
        if (asking.signal.aborted) return
        setExporting(false)
        if (e instanceof ApiError && e.code === "export_too_large") toast.warning(tb("exportTooLarge"), { description: tl("exportTooLargeText") })
        else toast.error(tb("exportFailed"), { retry: download })
      }
    )
  }

  const k = data?.tiles
  /** An amount of a tile: a grey bar until it is known, a dash when it could not be loaded. */
  const amount = (v: number | undefined) => (v !== undefined ? money(Math.round(v), { whole: true }) : failed ? "—" : <Skeleton className="h-7 w-24" />)
  const margin = (x: NonNullable<typeof k>) => {
    const points = x.points
    if (x.margin === null || points === null) return tp("kpi.profitNoPrev", { pct: x.margin === null ? "—" : pct(x.margin) })
    return points < 0 ? tp("kpi.profitDown", { pct: pct(x.margin), pts: -points }) : tp("kpi.profitCap", { pct: pct(x.margin), pts: points })
  }
  const suppliers = data?.suppliers
  const quiet = !!data && data.suppliers.rows.length === 0 && data.weeks.every((w) => w.profit === 0)
  const nothing = <p className="py-10 text-center text-sm text-muted-foreground">{tp("empty")}</p>
  const error = (
    <EmptyState
      icon="danger"
      title={tp("live.errorTitle")}
      description={tl("errorText")}
      className="py-10"
      actions={
        <Button variant="outline" onClick={retry}>
          {tl("retry")}
        </Button>
      }
    />
  )

  return (
    <PharmacyFrame
      tab="pnl"
      actions={
        <>
          {can("pharmacy", "export") && (
            <Button variant="outline" onClick={download} disabled={exporting || !data}>
              <Icon name="export" size={16} />
              {t("actions.export")}
            </Button>
          )}
          <Button variant="outline" onClick={() => window.print()}>
            <Icon name="printer" size={16} />
            {t("actions.print")}
          </Button>
        </>
      }
    >
      <div data-flow="ph-range" className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Segmented<ApiPnlPeriod>
          value={period}
          onValueChange={setPeriod}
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
        <StatCard icon="money-recive" tile="accent" label={tp("kpi.revenue")} value={amount(k?.revenue)} caption={k && tp("kpi.revenueCap", { n: num(k.sold) })} />
        <StatCard icon="receipt-2" tile="accent" label={tp("kpi.cost")} value={amount(k?.cost)} caption={tp("kpi.costCap")} />
        <StatCard icon="trash" tile="destructive" label={tp("kpi.wo")} value={amount(k?.write_offs)} caption={k && <Cap tone="destructive">{tp("kpi.woCap", { n: num(k.write_off_batches) })}</Cap>} />
        <StatCard icon="trend-up" tile="success" label={tp("kpi.profit")} value={amount(k?.profit)} caption={k && <Cap tone={(k.points ?? 0) < 0 || k.profit < 0 ? "destructive" : "success"}>{margin(k)}</Cap>} />
      </KpiGrid>

      <div className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_388px]">
        <Card title={tp("week.title")} description={tp("week.text")}>
          {failed ? error : quiet ? nothing : data ? <PnlWeeks weeks={data.weeks} /> : <Skeleton aria-hidden className="min-h-[240px] flex-1" />}
          {!failed && !quiet && (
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
          )}
        </Card>
        <Card flow="ph-pnl-sup" title={tp("sup.title")} description={tp("sup.text")}>
          {failed ? (
            error
          ) : !suppliers ? (
            <Rows n={4} />
          ) : suppliers.rows.length === 0 ? (
            nothing
          ) : (
            <Suppliers first={suppliers} />
          )}
          {suppliers && suppliers.rows.length > 0 && (
            <div className="mt-auto flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3">
              <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">{tp("sup.all")}</span>
              <PnlCell value={suppliers.profit} />
            </div>
          )}
        </Card>
      </div>

      <ByBatch period={period} branch={branch} shown={shown} branches={data?.branches} onBranch={setBranch} />
    </PharmacyFrame>
  )
}

function Rows({ n }: { n: number }) {
  return (
    <div aria-hidden className="flex flex-col gap-2">
      {Array.from({ length: n }, (_, i) => (
        <Skeleton key={i} className="h-14" />
      ))}
    </div>
  )
}

/**
 * The suppliers by profit: the first ones as drawn, then 20 at a time (D84). The one with the most write-offs stays last until the list reaches its place.
 * Further rows belong to the answer they follow: a new one starts from its own first rows.
 */
function Suppliers({ first }: { first: ApiPharmacyPnl["suppliers"] }) {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.pnl")
  const showing = useTranslations("pharmacy.products")
  const { money, pct, ar } = usePharmacyText()
  const [added, setAdded] = React.useState<{ to: typeof first; rows: ApiPnlSupplier[]; next: number | null; total: number } | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const ctl = React.useRef<AbortController | null>(null)
  React.useEffect(
    () => () => {
      ctl.current?.abort()
      setBusy(false)
      setMoreFailed(false)
    },
    [first]
  )

  const extra = added?.to === first ? added : null
  const next = extra ? extra.next : first.next
  const total = extra ? extra.total : first.total
  // In the order of profit first; what is left of the first answer is the one with the most write-offs.
  const rows = [...new Map([...first.rows.slice(0, first.next ?? first.rows.length), ...(extra?.rows ?? []), ...first.rows].map((s) => [s.id, s])).values()]

  const showMore = () => {
    if (busy || next === null) return
    const c = new AbortController()
    ctl.current = c
    setBusy(true)
    setMoreFailed(false)
    listPharmacyPnlSuppliers(next, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setAdded({ to: first, rows: [...(extra?.rows ?? []), ...res.data], next: res.meta.next, total: res.meta.total })
        setBusy(false)
      },
      () => {
        if (c.signal.aborted) return
        setBusy(false)
        setMoreFailed(true)
      }
    )
  }

  return (
    <>
      <ul tabIndex={extra ? 0 : undefined} className={cn("flex flex-col rounded-lg border", extra ? "max-h-[560px] overflow-y-auto" : "overflow-hidden")}>
        {rows.map((s) => {
          const share = s.margin === null ? "—" : pct(s.margin)
          return (
            <li key={s.id} data-flow={s.most_write_offs ? "ph-sup-most" : undefined} className="flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{ar ? s.name_ar : s.name_en}</span>
                <span className="text-xs text-muted-foreground">
                  {s.most_write_offs ? tp("sup.lineWo", { n: num(s.batches), pct: share, amount: money(s.write_offs, { whole: true }) }) : tp("sup.line", { n: num(s.batches), pct: share })}
                </span>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <PnlCell value={s.profit} />
                {s.most_write_offs && <span className="text-xs text-warning">{tp("sup.most")}</span>}
              </div>
            </li>
          )
        })}
      </ul>
      {next !== null && rows.length < total && (
        <div className="flex flex-col items-center gap-2">
          <Button variant="outline" onClick={showMore} disabled={busy}>
            {t("actions.showMore")}
          </Button>
          {moreFailed && (
            <p role="alert" className="text-xs text-destructive">
              {tp("live.moreSuppliersFailed")}
            </p>
          )}
          <p className="text-xs text-muted-foreground tabular-nums">{showing("showing", { shown: num(rows.length), total: num(total) })}</p>
        </div>
      )}
    </>
  )
}

/** By batch, with its own branch: the first seven, then every batch 20 at a time. The total row counts all of them. */
function ByBatch({
  period,
  branch,
  shown,
  branches,
  onBranch,
}: {
  period: ApiPnlPeriod
  /** What the user picked; null for the branch of the session. */
  branch: number | "all" | null
  /** The branch on screen. */
  shown: number | "all"
  branches: ApiPharmacyPnl["branches"] | undefined
  onBranch: (v: number | "all") => void
}) {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.pnl")
  const tb = useTranslations("pharmacy.batches.live")
  const tl = useTranslations("pharmacy.products.live")
  const showing = useTranslations("pharmacy.products")
  const { money, pct, n2, ar } = usePharmacyText()
  const [all, setAll] = React.useState(false)
  const [total, setTotal] = React.useState<ApiPnlTotal | null>(null)
  const load = React.useCallback(
    async (page: number, signal: AbortSignal) => {
      const res = await listPharmacyPnlBatches({ period, branch_id: branch }, (page - 1) * PER_PAGE, signal)
      if (res.meta.total && !signal.aborted) setTotal(res.meta.total)
      return { data: res.data, meta: { page, last_page: res.meta.more ? page + 1 : page, total: 0 } }
    },
    [period, branch]
  )
  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiPnlBatch, Awaited<ReturnType<typeof load>>>(load, 0)

  const side = (v: { name_en: string; name_ar: string } | null | undefined) => (v ? (ar ? v.name_ar : v.name_en) : "—")
  const short = (x: ApiPnlBatch) => (ar ? x.short_ar : x.short_en)
  const branchName = side(branches?.find((x) => x.id === shown))
  const list = all ? rows : rows.slice(0, TOP)
  const figure = (v: number | null) => (v === null ? "—" : n2(v))
  const totalLabel = total && (shown === "all" ? tp("batch.total", { n: num(total.count) }) : tp("batch.totalBranch", { branch: branchName, n: total.count }))
  const totalNote = total && total.margin !== null ? tp("batch.margin", { pct: pct(total.margin) }) : undefined

  return (
    <Card
      title={tp("batch.title")}
      description={tp("batch.text")}
      action={
        <div className="flex items-center gap-2">
          <Select value={String(shown)} onValueChange={(v) => onBranch(v === "all" ? "all" : Number(v))} disabled={!branches}>
            <SelectTrigger size="sm" className="w-40" aria-label={tp("allBranches")}>
              <Icon name="building-4" size={16} className="text-muted-foreground" />
              <SelectValue>{!branches ? "" : shown === "all" ? tp("allBranches") : tp("branchOpt", { branch: branchName })}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(branches?.length ?? 0) !== 1 && <SelectItem value="all">{tp("allBranches")}</SelectItem>}
              {branches?.map((x) => (
                <SelectItem key={x.id} value={String(x.id)}>
                  {tp("branchOpt", { branch: side(x) })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!all && phase === "ready" && total && total.count > TOP && (
            <Button variant="outline" size="sm" onClick={() => setAll(true)}>
              {tp("batch.seeAll", { n: num(total.count) })}
              <Icon name="arrow-right-1" size={16} />
            </Button>
          )}
        </div>
      }
    >
      {phase === "error" ? (
        <EmptyState
          icon="danger"
          title={tb("errorTitle")}
          description={tl("errorText")}
          className="py-10"
          actions={
            <Button variant="outline" onClick={reload}>
              {tl("retry")}
            </Button>
          }
        />
      ) : phase === "loading" || !total ? (
        <Rows n={TOP} />
      ) : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{tp("empty")}</p>
      ) : (
        <>
          <Table
            head={[tp("batch.col.product"), tp("batch.col.batch"), tp("batch.col.supplier"), tp("batch.col.sold"), tp("batch.col.avgSold"), tp("batch.col.cost"), tp("batch.col.wo"), tp("batch.col.pnl")]}
            cols={["w-[20%]", "w-[11%]", "w-[19%]", "w-[8%] num", "w-[9%] num", "w-[9%] num", "w-[12%] num", "w-[12%] num"]}
            foot={
              <tr>
                <td className={TD} colSpan={3}>
                  {totalLabel}
                </td>
                <td className={cn(TD, NUM)}>{num(total.sold)}</td>
                <td className={cn(TD, NUM)}>{figure(total.avg_sold)}</td>
                <td className={cn(TD, NUM)}>—</td>
                <td className={cn(TD, NUM)}>
                  <bdi>{money(total.write_offs)}</bdi>
                </td>
                <td className={TD}>
                  <PnlCell value={total.profit} note={totalNote} />
                </td>
              </tr>
            }
          >
            {list.map((x) => (
              <tr key={x.id}>
                <td className={TD}>{short(x)}</td>
                <td className={TD}>
                  <Latin>{x.batch_no}</Latin>
                </td>
                <td className={TD}>{side(x.supplier)}</td>
                <td className={cn(TD, NUM)}>{num(x.sold)}</td>
                <td className={cn(TD, NUM)}>{figure(x.avg_sold)}</td>
                <td className={cn(TD, NUM)}>{figure(x.unit_cost)}</td>
                <td className={cn(TD, NUM)}>{x.write_off_qty ? <bdi>{tp("batch.woVal", { n: num(x.write_off_qty), amount: money(x.write_offs) })}</bdi> : "—"}</td>
                <td className={TD}>
                  <BatchPnl x={x} />
                </td>
              </tr>
            ))}
          </Table>
          <ul className="flex flex-col overflow-hidden rounded-lg border xl:hidden">
            {list.map((x) => (
              <li key={x.id} className="flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{short(x)}</span>
                  <span className="text-xs text-muted-foreground">{tp("batch.mobileLine", { batch: x.batch_no, supplier: side(x.supplier), n: num(x.sold) })}</span>
                </div>
                <BatchPnl x={x} />
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3 xl:hidden">
            <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">{totalLabel}</span>
            <PnlCell value={total.profit} note={totalNote} />
          </div>
          {all && meta && (meta.page < meta.last_page || moreFailed) && (
            <div className="flex flex-col items-center gap-2">
              <Button variant="outline" onClick={showMore} disabled={more}>
                {t("actions.showMore")}
              </Button>
              {moreFailed && (
                <p role="alert" className="text-xs text-destructive">
                  {tb("moreFailed")}
                </p>
              )}
              <p className="text-xs text-muted-foreground tabular-nums">{showing("showing", { shown: num(rows.length), total: num(total.count) })}</p>
            </div>
          )}
        </>
      )}
    </Card>
  )
}

/** A batch's P&L: its margin under it, "Write-off" when it was written off and nothing sold. */
function BatchPnl({ x }: { x: ApiPnlBatch }) {
  const tp = useTranslations("pharmacy.pnl")
  const { pct } = usePharmacyText()
  return <PnlCell value={x.profit} note={x.sold > 0 ? (x.margin === null ? undefined : tp("batch.margin", { pct: pct(x.margin) })) : x.write_off_qty > 0 ? tp("batch.woTag") : undefined} />
}
