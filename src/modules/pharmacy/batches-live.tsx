"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import {
  ApiError,
  exportPharmacyBatches,
  getPharmacyLookups,
  listExpiredPharmacyBatches,
  listPharmacyBatches,
  offerPharmacyBatch,
  type ApiPharmacyBatchFilters,
  type ApiPharmacyBatchRow,
  type ApiPharmacyBatchSaved,
  type ApiPharmacyBatchShort,
  type ApiPharmacyBatchSummary,
  type ApiPharmacyBatchView,
  type ApiPharmacyLookups,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { isTabEnabled } from "@/lib/modules"
import { can, holdsPermission } from "@/lib/permissions"
import { useRequestKey } from "@/lib/request-key"
import { Link } from "@/i18n/navigation"
import { ButtonGroup } from "@/components/ds/button-group"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { usePaged } from "@/modules/stock/use-paged"
import type { CloseKind } from "./close-batches-live"
import { PharmacyFrame } from "./frame"
import { productHref } from "./href"
import { Cap, Card, DaysChip, KpiGrid, Latin, NUM, PnlCell, TD, Table, XL, num, usePharmacyText } from "./parts"
import { daysUntil, expiryBucket } from "./rules"

/** The two dialogs, loaded when their button is pressed. */
const ReceiveBatchLive = dynamic(() => import("./receive-batch-live").then((m) => m.ReceiveBatchLive), { ssr: false })
const CloseBatchesLive = dynamic(() => import("./close-batches-live").then((m) => m.CloseBatchesLive), { ssr: false })

const PER_PAGE = 20
const SKELETON_ROWS = 7

export function PharmacyBatchesLive() {
  return (
    <React.Suspense fallback={null}>
      <BatchesScreen />
    </React.Suspense>
  )
}

/** Branches and suppliers of the filters and of Receive batch, asked for once per visit to the page. */
function useLookups() {
  const [data, setData] = React.useState<ApiPharmacyLookups | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getPharmacyLookups(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setData(res.data)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [tick])
  return { data, failed, reload: () => setTick((n) => n + 1) }
}

/**
 * Pharmacy · Batches & expiry on the API: opens on the branch of the session, 20 rows at a time in selling order; the tiles, the chip counts and "Expired ·
 * act now" follow the branch and the supplier. P&L counts everything the batch sold and lost so far.
 */
function BatchesScreen() {
  const t = useTranslations("pharmacy")
  const tb = useTranslations("pharmacy.batches")
  const tl = useTranslations("pharmacy.products.live")
  const tp = useTranslations("pharmacy.products")
  const tt = useTranslations("pharmacy.toast")
  const locale = useLocale()
  const { money, pack, day, pct, ar } = usePharmacyText()
  const lookups = useLookups()
  const link = useSearchParams()
  const asked = link.get("supplier") ?? ""
  const linked = /^\d{1,18}$/.test(asked) ? asked : null

  const [view, setView] = React.useState<ApiPharmacyBatchView>(linked ? "all" : "in90")
  // Null until the user picks one: the server then uses the branch of the session. The Suppliers page counts every branch, so its link asks for all.
  const [branch, setBranch] = React.useState<number | "all" | null>(link.get("branch") === "all" ? "all" : null)
  const [sup, setSup] = React.useState(linked ?? "all")
  const [summary, setSummary] = React.useState<ApiPharmacyBatchSummary | null>(null)
  const [receive, setReceive] = React.useState(false)
  // The batch received last on this page is marked "Just received".
  const [fresh, setFresh] = React.useState<number | null>(null)
  const [confirm, setConfirm] = React.useState<{ batches: ApiPharmacyBatchShort[]; kind: CloseKind } | null>(null)
  const [picking, setPicking] = React.useState(false)
  const [offering, setOffering] = React.useState<number | null>(null)
  const [exporting, setExporting] = React.useState(false)
  // Goes up after a save: the list and its figures are asked for again.
  const [version, setVersion] = React.useState(0)
  const offerKey = useRequestKey()

  const filters = React.useMemo<ApiPharmacyBatchFilters>(() => ({ branch_id: branch, supplier_id: sup === "all" ? null : Number(sup) }), [branch, sup])
  const figuresFor = `${branch}:${sup}:${version}`
  const haveFigures = React.useRef("")
  const load = React.useCallback(
    async (page: number, signal: AbortSignal) => {
      const res = await listPharmacyBatches({ ...filters, view, offset: (page - 1) * PER_PAGE, summary: page === 1 && haveFigures.current !== figuresFor }, signal)
      if (res.meta.summary && !signal.aborted) {
        haveFigures.current = figuresFor
        setSummary(res.meta.summary)
      }
      return { data: res.data, meta: { page, last_page: res.meta.more ? page + 1 : page, total: res.meta.total, today: res.meta.today, session: res.meta.session_branch_id } }
    },
    [filters, view, figuresFor]
  )
  const { rows, meta, phase, more, moreFailed, showMore, reload } = usePaged<ApiPharmacyBatchRow, Awaited<ReturnType<typeof load>>>(load, 0)

  const look = lookups.data
  const today = meta?.today ?? look?.today ?? ""
  const session = look?.session_branch_id ?? meta?.session ?? null
  const side = (v: { name_en: string; name_ar: string }) => (ar ? v.name_ar : v.name_en)
  const short = (x: ApiPharmacyBatchShort) => (ar ? x.short_ar : x.short_en)
  const supplier = (x: ApiPharmacyBatchShort) => (x.supplier ? side(x.supplier) : "—")
  const refresh = () => setVersion((n) => n + 1)

  // The branch on screen: the one picked, else the branch of the session when the user may see it, else every branch.
  const own = look?.branches.some((x) => x.id === session) ? session : null
  // Who sees one branch has no "All branches" to choose.
  const only = look?.branches.length === 1 ? look.branches[0]?.id : undefined
  const shown = only ?? branch ?? own ?? "all"
  const branchName = shown === "all" ? tb("allBranches") : tb("branchOpt", { branch: side(look?.branches.find((x) => x.id === shown) ?? { name_en: "", name_ar: "" }) })
  const manyBranches = shown === "all" && (look?.branches.length ?? 0) > 1

  // The own-branch form of the permission covers the branch of the session only.
  const editsAll = holdsPermission("pharmacy.edit")
  const canAct = can("pharmacy", "edit")
  const dispenses = holdsPermission("pharmacy.controlled.dispense")
  const canActAt = (id: number) => canAct && (editsAll || id === session)
  const canActAll = canAct && (editsAll || (shown !== "all" && shown === session))

  const closeAll = (kind: CloseKind) => {
    if (picking) return
    setPicking(true)
    listExpiredPharmacyBatches(filters).then(
      ({ data }) => {
        setPicking(false)
        if (data.length > 0) return setConfirm({ batches: data, kind })
        // Only controlled drugs are left: a pharmacist closes them one at a time, each with its line in the register.
        if (summary?.expired.some((x) => x.controlled)) return void toast.warning(tb("controlledOne"))
        toast.warning(tb("changed"))
        refresh()
      },
      () => {
        setPicking(false)
        toast.error(tb("live.errorTitle"), { description: tl("errorText"), retry: () => closeAll(kind) })
      }
    )
  }

  const discount = (x: ApiPharmacyBatchRow) => {
    if (offering !== null) return
    setOffering(x.id)
    offerPharmacyBatch(x.id, offerKey({ id: x.id })).then(
      ({ data }) => {
        setOffering(null)
        toast.success(tt("offer", { batch: data.batch_no, price: money(data.price) }), { description: tt("offerText") })
        refresh()
      },
      (e: unknown) => {
        setOffering(null)
        if (e instanceof ApiError && e.reason === "offer_below_cost") return void toast.warning(tt("offerRefused", { batch: x.batch_no }), { description: tt("offerRefusedText", { cost: money(x.cost ?? 0) }) })
        if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
          toast.warning(tb("changed"))
          return refresh()
        }
        toast.error(tt("offerRefused", { batch: x.batch_no }), { description: tl("saveFailed"), retry: () => discount(x) })
      }
    )
  }

  const received = (b: ApiPharmacyBatchSaved) => {
    setFresh(b.id)
    if (daysUntil(b.expires_on, today) > 90) setView("all")
    refresh()
  }

  const download = () => {
    if (exporting || !today) return
    setExporting(true)
    const file = `pharmacy-batches-${today}.csv`
    exportPharmacyBatches({ ...filters, view }, locale).then(
      (blob) => {
        setExporting(false)
        saveBlob(blob, file)
        toast.success(tt("exported", { file }), { description: tl("exportedText") })
      },
      (e: unknown) => {
        setExporting(false)
        if (e instanceof ApiError && e.code === "export_too_large") toast.warning(tb("live.exportTooLarge"), { description: tl("exportTooLargeText") })
        else toast.error(tb("live.exportFailed"), { retry: download })
      }
    )
  }

  /** What a batch needs now. Between 31 and 90 days: on offer, low at another branch, next at the counter, else a discount. */
  const action = (x: ApiPharmacyBatchRow) => {
    if (!canActAt(x.branch.id)) return null
    if (x.closed) return <StatusBadge tone="neutral">{tb("closedTag")}</StatusBadge>
    const bucket = expiryBucket({ expiry: x.expires_on }, today)
    if (bucket === "later") return null
    if (bucket === "expired" || bucket === "in30") {
      const off = bucket === "expired"
      // A controlled drug leaves through its register: a pharmacist only.
      return (
        <div className="flex flex-col items-start gap-0.5">
          <Button data-flow={off ? "ph-write-off" : "ph-return"} variant="outline" size="sm" disabled={x.controlled && !dispenses} onClick={() => setConfirm({ batches: [x], kind: off ? "expired" : "returned" })}>
            {off && <Icon name="trash" size={16} />}
            {off ? t("actions.writeOff") : t("actions.returnToSupplier")}
          </Button>
        </div>
      )
    }
    if (x.on_offer) return <StatusBadge tone="info">{tb("onOffer", { price: money(x.price ?? 0) })}</StatusBadge>
    // Stock is sent from the branch of the session only.
    if (x.low_elsewhere && x.branch.id === session && isTabEnabled("stock", "transfers") && can("stock", "create")) {
      return (
        <Button variant="outline" size="sm" asChild>
          <Link href={`/stock/transfers?product=${x.product_id}&batch=${x.id}`}>
            <Icon name="arrow-swap-horizontal" size={16} />
            {t("actions.transfer")}
          </Link>
        </Button>
      )
    }
    if (x.sell_first) return <StatusBadge tone="warning">{tb("sellFirst")}</StatusBadge>
    return (
      <Button variant="outline" size="sm" disabled={offering !== null} aria-busy={offering === x.id} onClick={() => discount(x)}>
        <Icon name="ticket-discount" size={16} />
        {t("actions.discount")}
      </Button>
    )
  }

  const failed = phase === "error" || lookups.failed
  const ready = !failed && phase === "ready" && look !== null
  const retry = () => {
    if (lookups.failed) lookups.reload()
    if (phase === "error") reload()
  }
  const tiles = summary?.tiles
  /** A figure of a tile: a grey bar until it is known, a dash when it could not be loaded. */
  const figure = (v: (x: ApiPharmacyBatchSummary["tiles"]) => React.ReactNode) => (tiles ? v(tiles) : phase === "error" ? "—" : <Skeleton className="h-7 w-24" />)
  const count = (k: ApiPharmacyBatchView) => tb(`chips.${k}`, { n: summary ? num(summary.counts[k]) : "—" })
  const receivedLine = (x: ApiPharmacyBatchRow) =>
    x.received_at && (
      <span className="text-xs text-muted-foreground">
        {manyBranches ? tb("receivedIn", { date: day(x.received_at), branch: side(x.branch) }) : tb("received", { date: day(x.received_at) })}
      </span>
    )

  return (
    <PharmacyFrame
      tab="batches"
      actions={
        <>
          {can("pharmacy", "export") && (
            <Button variant="outline" className="max-xl:hidden" onClick={download} disabled={exporting || !today}>
              <Icon name="export" size={16} />
              {t("actions.export")}
            </Button>
          )}
          {can("pharmacy", "create") && (
            <Button onClick={() => setReceive(true)} disabled={!look}>
              <Icon name="box-add" size={16} />
              {t("actions.receive")}
            </Button>
          )}
        </>
      }
    >
      <KpiGrid>
        <StatCard
          icon="danger"
          tile="destructive"
          label={tb("kpi.expired")}
          value={figure((x) => tb("kpi.batchesVal", { n: num(x.expired.batches) }))}
          caption={tiles && <Cap tone="destructive">{tb("kpi.expiredCap", { amount: money(tiles.expired.cost) })}</Cap>}
        />
        <StatCard icon="warning-2" tile="warning" label={tb("kpi.in30")} value={figure((x) => tb("kpi.batchesVal", { n: num(x.in30) }))} caption={<Cap tone="warning">{tb("kpi.in30Cap")}</Cap>} />
        <StatCard icon="timer-1" tile="warning" label={tb("kpi.in90")} value={figure((x) => tb("kpi.batchesVal", { n: num(x.in90) }))} caption={<Cap tone="warning">{tb("kpi.in90Cap")}</Cap>} />
        <StatCard
          icon="trash"
          tile="destructive"
          label={tb("kpi.wo")}
          value={figure((x) => money(Math.round(x.write_offs.cost), { whole: true }))}
          caption={
            tiles && (
              <Cap tone="destructive">
                {tb("kpi.woCap", { n: num(tiles.write_offs.batches), pct: tiles.write_offs.share === null ? "—" : pct(tiles.write_offs.share) })}
              </Cap>
            )
          }
        />
      </KpiGrid>

      <Card flow="ph-batches-list" title={tb("title")} description={tb("text")}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div data-flow="ph-view" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 xl:flex-1">
            <Segmented<ApiPharmacyBatchView>
              value={view}
              onValueChange={setView}
              aria-label={tb("chipsLabel")}
              className="w-max [&>*]:whitespace-nowrap"
              options={[
                { value: "all", label: count("all") },
                { value: "in90", label: count("in90") },
                { value: "expired", label: count("expired") },
                { value: "closed", label: count("closed") },
              ]}
            />
          </div>
          <div className="flex gap-2">
            <Select value={String(shown)} onValueChange={(v) => setBranch(v === "all" ? "all" : Number(v))} disabled={!look}>
              <SelectTrigger className="w-full sm:w-44" aria-label={tb("allBranches")}>
                <Icon name="building-4" size={16} className="text-muted-foreground" />
                <SelectValue>{look ? branchName : ""}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(look?.branches.length ?? 0) !== 1 && <SelectItem value="all">{tb("allBranches")}</SelectItem>}
                {look?.branches.map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {tb("branchOpt", { branch: side(x) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sup} onValueChange={setSup} disabled={!look}>
              <SelectTrigger className="w-full sm:w-48" aria-label={tb("allSuppliers")}>
                <SelectValue>{sup === "all" ? tb("allSuppliers") : side(look?.suppliers.find((s) => String(s.id) === sup) ?? { name_en: "—", name_ar: "—" })}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tb("allSuppliers")}</SelectItem>
                {look?.suppliers.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    {side(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {failed ? (
          <EmptyState
            icon="danger"
            title={tb("live.errorTitle")}
            description={tl("errorText")}
            className="py-10"
            actions={
              <Button variant="outline" onClick={retry}>
                {tl("retry")}
              </Button>
            }
          />
        ) : !ready ? (
          <div aria-hidden className="flex flex-col gap-2">
            <Skeleton className="hidden h-10 md:block" />
            {Array.from({ length: SKELETON_ROWS }, (_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon="box" title={tb("emptyTitle")} description={tb("empty")} className="py-10" />
        ) : (
          <>
            <Table
              head={[
                tb("col.n"),
                tb("col.product"),
                tb("col.batch"),
                tb("col.supplier"),
                tb("col.expires"),
                tb("col.left"),
                tb("col.cost"),
                tb("col.pnl"),
                tb("col.action"),
              ]}
              from="md"
              cols={["w-[4%] xl", "w-[15%]", "w-[15%] xl", "w-[14%] xl", "w-[11%]", "w-[5%] num", "w-[6%] num xl", "w-[9%] num xl", "w-[15%]"]}
            >
              {rows.map((x, i) => (
                <tr key={x.id} data-flow={x.id === fresh ? "ph-new-batch" : undefined} className={cn(x.id === fresh && "bg-accent/50")}>
                  <td className={cn(TD, XL)}>{num(i + 1)}</td>
                  <td className={TD}>
                    <div className="flex flex-col gap-0.5">
                      <Link href={productHref(String(x.product_id))} className="text-sm text-foreground hover:underline">
                        {side(x)}
                      </Link>
                      <span className="text-xs text-muted-foreground xl:hidden">
                        <Latin>{x.batch_no}</Latin> · {supplier(x)}
                      </span>
                    </div>
                  </td>
                  <td className={cn(TD, XL)}>
                    <div className="flex flex-col items-start gap-0.5">
                      <Latin className="self-start text-sm text-foreground">{x.batch_no}</Latin>
                      {x.id === fresh ? <StatusBadge tone="info">{tb("justReceived")}</StatusBadge> : receivedLine(x)}
                    </div>
                  </td>
                  <td className={cn(TD, XL)}>{supplier(x)}</td>
                  <td className={TD}>
                    <div className="flex flex-col items-start gap-1">
                      <span className="tabular-nums">{pack(x.expires_on)}</span>
                      {!x.closed && <DaysChip expiry={x.expires_on} today={today} />}
                    </div>
                  </td>
                  <td className={cn(TD, NUM)}>{num(x.qty)}</td>
                  <td className={cn(TD, NUM, XL)}>{x.cost !== null ? x.cost.toFixed(2) : "—"}</td>
                  <td className={cn(TD, XL)}>{x.profit !== null ? <PnlCell value={x.profit} /> : <span className="block text-end text-muted-foreground">—</span>}</td>
                  <td className={TD}>{action(x)}</td>
                </tr>
              ))}
            </Table>
            <ul className="flex flex-col overflow-hidden rounded-lg border md:hidden">
              {rows.map((x) => {
                const bucket = expiryBucket({ expiry: x.expires_on }, today)
                return (
                  <li key={x.id} data-flow={x.id === fresh ? "ph-new-batch" : undefined} className={cn("flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0", x.id === fresh && "bg-accent/50")}>
                    <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                      <span className="text-sm font-medium text-foreground">{side(x)}</span>
                      {x.id === fresh && <StatusBadge tone="info">{tb("justReceived")}</StatusBadge>}
                      <span className="text-xs text-muted-foreground">{tb("mobileLine", { batch: x.batch_no, supplier: supplier(x), left: num(x.qty) })}</span>
                      <StatusBadge tone={x.closed ? "neutral" : bucket === "later" ? "success" : bucket === "in90" ? "warning" : "destructive"}>
                        {x.closed ? pack(x.expires_on) : `${pack(x.expires_on)} · ${bucket === "expired" ? t("expiry.expired") : t("expiry.inDays", { n: daysUntil(x.expires_on, today) })}`}
                      </StatusBadge>
                    </div>
                    {action(x)}
                  </li>
                )
              })}
            </ul>
            {meta && (meta.page < meta.last_page || rows.length > PER_PAGE || moreFailed) && (
              <div className="flex flex-col items-center gap-2">
                {meta.page < meta.last_page && (
                  <Button variant="outline" onClick={showMore} disabled={more}>
                    {t("actions.showMore")}
                  </Button>
                )}
                {moreFailed && (
                  <p role="alert" className="text-xs text-destructive">
                    {tb("live.moreFailed")}
                  </p>
                )}
                <p className="text-xs text-muted-foreground tabular-nums">{tp("showing", { shown: num(rows.length), total: num(meta.total) })}</p>
              </div>
            )}
          </>
        )}
      </Card>

      <div className="grid auto-rows-fr gap-4 md:grid-cols-2 md:gap-6">
        <Card title={tb("act.title")} description={tb("act.text")}>
          {!summary ? (
            phase === "error" ? (
              <p className="text-sm text-muted-foreground">{tl("errorText")}</p>
            ) : (
              <div aria-hidden className="flex flex-col gap-2">
                {Array.from({ length: 3 }, (_, i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            )
          ) : summary.expired.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tb("act.none")}</p>
          ) : (
            <>
              <ul className="flex flex-col overflow-hidden rounded-lg border">
                {summary.expired.map((x) => (
                  <li key={x.id} className="flex items-start gap-3 border-b px-3.5 py-3 last:border-b-0">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium text-foreground">
                        {short(x)} · <Latin>{x.batch_no}</Latin>
                      </span>
                      <span className="text-xs text-muted-foreground">{tb("act.line", { supplier: supplier(x), date: pack(x.expires_on), n: num(x.qty) })}</span>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className="text-sm font-semibold text-destructive tabular-nums">
                        <bdi>{x.cost !== null ? money(x.qty * x.cost) : "—"}</bdi>
                      </span>
                      <span className="text-xs text-muted-foreground">{tb("act.atCost")}</span>
                    </div>
                  </li>
                ))}
              </ul>
              {summary.counts.expired > summary.expired.length && (
                <p className="text-center text-xs text-muted-foreground tabular-nums">{tp("showing", { shown: num(summary.expired.length), total: num(summary.counts.expired) })}</p>
              )}
              {canActAll && (
                <ButtonGroup className="mt-auto *:flex-1">
                  <Button variant="outline" onClick={() => closeAll("returned")} disabled={picking}>
                    {t("actions.returnToSupplier")}
                  </Button>
                  <Button variant="destructive" onClick={() => closeAll("expired")} disabled={picking}>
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
      {receive && look && <ReceiveBatchLive lookups={look} onSaved={received} onOpenChange={(o) => !o && setReceive(false)} />}
      {confirm && <CloseBatchesLive batches={confirm.batches} kind={confirm.kind} onDone={refresh} onOpenChange={(o) => !o && setConfirm(null)} />}
    </PharmacyFrame>
  )
}
