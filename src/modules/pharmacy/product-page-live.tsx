"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { isTabEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { ApiError, getPharmacyLookups, getPharmacyProduct, listPharmacyProductBatches, type ApiPharmacyLookups, type ApiPharmacyProductBatch, type ApiPharmacyProductPage, type ApiPharmacyProductSupplier } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { PHARMACY_HREF, PRODUCTS_HREF, batchesBySupplierHref } from "./href"
import { Card, Chip, DaysChip, IconTile, KvRows, Latin, MiniStat, NUM, PnlCell, TD, Table, expiryTone, num, usePharmacyText } from "./parts"
import { daysUntil, expiryBucket } from "./rules"

/* The dialogs, loaded when one is opened. */
const ReceiveBatchLive = dynamic(() => import("./receive-batch-live").then((m) => m.ReceiveBatchLive), { ssr: false })
const EditPharmacyProductLive = dynamic(() => import("./edit-product-live").then((m) => m.EditPharmacyProductLive), { ssr: false })

type View = "all" | "open"
/** Null while the product loads: a card then shows its heading over grey bars. */
type Loaded = { p: ApiPharmacyProductPage | null }

function useSide() {
  const { ar } = usePharmacyText()
  return (v: { name_en: string; name_ar: string } | null) => (v ? (ar ? v.name_ar : v.name_en) : "—")
}

function Bars({ n, className = "h-10" }: { n: number; className?: string }) {
  return (
    <div aria-hidden className="flex flex-col gap-2">
      {Array.from({ length: n }, (_, i) => (
        <Skeleton key={i} className={className} />
      ))}
    </div>
  )
}

/** One product. `rev` goes up with every answer. A read that fails after the first one keeps what is on the screen. */
function useProduct(id: string) {
  const [got, setGot] = React.useState<{ p: ApiPharmacyProductPage; rev: number } | null>(null)
  const [problem, setProblem] = React.useState<"notFound" | "error" | null>(null)
  const [tick, setTick] = React.useState(0)
  const setP = React.useCallback((p: ApiPharmacyProductPage) => setGot((old) => ({ p, rev: (old?.rev ?? 0) + 1 })), [])
  React.useEffect(() => {
    const c = new AbortController()
    getPharmacyProduct(id, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setP(res.data)
        setProblem(null)
      },
      (e: unknown) => {
        if (!c.signal.aborted) setProblem(e instanceof ApiError && e.code === "not_found" ? "notFound" : "error")
      }
    )
    return () => c.abort()
  }, [id, tick, setP])
  return {
    p: got?.p ?? null,
    rev: got?.rev ?? 0,
    setP,
    problem: problem === "error" && got ? null : problem,
    refresh: () => setTick((n) => n + 1),
    retry: () => {
      setProblem(null)
      setTick((n) => n + 1)
    },
  }
}

function HeadCard({ p }: Loaded) {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.productPage")
  const { money, ar } = usePharmacyText()
  const side = useSide()
  if (!p) {
    return (
      <Card>
        <div aria-hidden className="flex items-start gap-4">
          <Skeleton className="size-12 shrink-0 rounded-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-6 w-2/3 max-w-80" />
            <Skeleton className="h-3 w-1/2 max-w-60" />
            <Skeleton className="h-5 w-3/4 max-w-96" />
          </div>
        </div>
        <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4">
          {(["inStock", "avgCost", "sellPrice", "avgSold"] as const).map((k) => (
            <MiniStat key={k} label={tp(k)} value={<Skeleton className="h-6 w-16" />} caption={<Skeleton className="h-3 w-20" />} />
          ))}
        </div>
        <Bars n={4} className="h-9" />
      </Card>
    )
  }
  const cat = t(`category.${p.category}`)
  const sub = ar ? p.sub_ar : p.sub_en
  const rx = p.rx ? tp("rxOnly") : tp("otc")
  const vat = p.vat_class === "zero" ? 0 : 15
  const storage = p.cold_chain ? tp("fridge") : tp("room")
  const { point, qty, supplier } = p.reorder
  return (
    <Card>
      <div className="flex items-start gap-4">
        <IconTile icon="pill" className="size-12" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h2 className="text-xl font-semibold text-foreground">{side(p)}</h2>
          <p className="text-xs text-muted-foreground">{sub ? tp("meta", { cat, sub, rx, vat, storage }) : tp("metaNoSub", { cat, rx, vat, storage })}</p>
          <div className="flex flex-wrap gap-1.5">
            <Chip className="rounded-sm">{`SKU ${p.sku}`}</Chip>
            {p.sfda_code && <Chip className="rounded-sm">{`SFDA ${p.sfda_code}`}</Chip>}
            {p.gtin && <Chip className="rounded-sm">{`GTIN ${p.gtin}`}</Chip>}
          </div>
        </div>
      </div>
      <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-4">
        <MiniStat label={tp("inStock")} value={num(p.in_stock)} caption={tp("openBatches", { n: p.batches.total.open })} />
        <MiniStat label={tp("avgCost")} value={p.avg_cost !== null ? money(p.avg_cost) : "—"} caption={tp("weighted")} />
        <MiniStat label={tp("sellPrice")} value={p.price !== null ? money(p.price) : "—"} caption={p.sfda_max_price !== null ? tp("sfdaMax", { amount: money(p.sfda_max_price) }) : tp("noMax")} />
        <MiniStat label={tp("avgSold")} value={p.batches.total.pnl.avg_sold !== null ? money(p.batches.total.pnl.avg_sold) : "—"} caption={tp("allSold", { n: num(p.batches.total.pnl.sold) })} />
      </div>
      <KvRows
        rows={[
          [tp("reorder"), point !== null && qty !== null ? tp("reorderVal", { point: num(point), qty: num(qty), supplier: side(supplier).split(" ").slice(0, 2).join(" ") }) : "—"],
          [tp("storage"), tp(`storageVal.${p.cold_chain ? "fridge" : "room"}`)],
          [tp("dispensing"), p.rx ? tp("dispRxNoMax") : tp("dispOtc")],
          [tp("sold30"), p.sold_30 > 0 ? tp("sold30Val", { n: num(p.sold_30), perDay: (p.sold_30 / 30).toFixed(1), days: num(Math.round((p.in_stock * 30) / p.sold_30)) }) : tp("sold30None")],
        ]}
      />
    </Card>
  )
}

/** The batches the counter would take now, in its order (the server sends at most 20). */
function SellNext({ p }: Loaded) {
  const tp = useTranslations("pharmacy.productPage")
  const { pack, packMonth } = usePharmacyText()
  const side = useSide()
  const first = p?.next[0]
  if (!p || !first) {
    return (
      <Card title={tp("next.title")} description={tp("next.text")}>
        {p ? <p className="text-sm text-muted-foreground">{tp("next.none")}</p> : <Bars n={5} />}
      </Card>
    )
  }
  const bucket = expiryBucket({ expiry: first.expires_on }, p.today)
  const share = first.received_qty ? Math.min(1, first.qty / first.received_qty) : 0
  return (
    <Card title={tp("next.title")} description={tp("next.text")}>
      <div className="flex items-center gap-2">
        <Latin className="min-w-0 flex-1 text-xl font-semibold text-foreground">{first.batch_no}</Latin>
        <StatusBadge tone={expiryTone(bucket)}>{tp("next.sellFirst")}</StatusBadge>
      </div>
      <p className="text-xs text-muted-foreground">{tp("next.line", { supplier: side(first.supplier), date: pack(first.expires_on), n: daysUntil(first.expires_on, p.today) })}</p>
      <div className="flex flex-col gap-2">
        <div className="flex items-center text-xs">
          <span className="min-w-0 flex-1 text-muted-foreground">{tp("next.left")}</span>
          <span className="font-semibold text-foreground tabular-nums">
            <bdi>{`${num(first.qty)} / ${num(first.received_qty)}`}</bdi>
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={Math.max(first.received_qty, first.qty)} aria-valuenow={first.qty} aria-label={tp("next.left")}>
          <div className={cn("h-full rounded-full", bucket === "later" ? "bg-success" : "bg-warning")} style={{ width: `${Math.round(share * 100)}%` }} />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Chip tone="info">{tp("next.soonest")}</Chip>
        {first.oldest && <Chip tone="info">{tp("next.oldest")}</Chip>}
      </div>
      {p.next.length > 1 && (
        <ol className="flex flex-col overflow-hidden rounded-lg border">
          {p.next.slice(1).map((x, i) => (
            <li key={x.id} className="flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground tabular-nums">{i + 2}</span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <Latin className="self-start text-sm font-medium text-foreground">{x.batch_no}</Latin>
                <span className="text-xs text-muted-foreground">{tp(i + 2 === p.batches.total.open ? "next.last" : "next.then", { month: packMonth(x.expires_on), left: num(x.qty) })}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

function Batches({ p, rev }: Loaded & { rev: number }) {
  const tp = useTranslations("pharmacy.productPage")
  const [view, setView] = React.useState<View>("all")
  return (
    <Card
      title={tp("batches.title")}
      description={p ? tp("batches.text", { n: p.batches.total.count, open: num(p.batches.total.open) }) : <span aria-hidden className="inline-block h-3 w-56 animate-pulse rounded-sm bg-muted align-middle motion-reduce:animate-none" />}
      action={
        <Segmented<View>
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
      {p ? <BatchRows key={`${rev}-${view}`} p={p} view={view} /> : <Bars n={5} className="h-14" />}
    </Card>
  )
}

/** The rows of one view. The open batches come first in the page's own answer, so switching to them asks for nothing; Show more asks for the next 20. */
function BatchRows({ p, view }: { p: ApiPharmacyProductPage; view: View }) {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.productPage")
  const tl = useTranslations("pharmacy.productPage.live")
  const showing = useTranslations("pharmacy.products")
  const { n2, pack, day, money, pct, signed } = usePharmacyText()
  const side = useSide()
  const [more, setMore] = React.useState<ApiPharmacyProductBatch[]>([])
  const [asking, setAsking] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const ctl = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => ctl.current?.abort(), [])

  const total = p.batches.total
  const all = view === "open" ? total.open : total.count
  const rows = [...(view === "open" ? p.batches.rows.filter((x) => x.place !== null) : p.batches.rows), ...more]
  const showMore = () => {
    if (asking) return
    const c = new AbortController()
    ctl.current = c
    setAsking(true)
    setFailed(false)
    listPharmacyProductBatches(p.id, { view, offset: rows.length }, c.signal).then(
      ({ data }) => {
        if (c.signal.aborted) return
        const have = new Set(rows.map((x) => x.id))
        setMore((old) => [...old, ...data.rows.filter((x) => !have.has(x.id))])
        setAsking(false)
      },
      () => {
        if (c.signal.aborted) return
        setAsking(false)
        setFailed(true)
      }
    )
  }
  const amount = (n: number | null) => (n !== null ? n2(n) : "—")
  const note = (x: { margin: number | null }) => (x.margin !== null ? tp("batches.margin", { pct: pct(x.margin) }) : undefined)
  const state = (x: ApiPharmacyProductBatch) => {
    if (!x.closed) return x.received_at ? tp("batches.received", { date: day(x.received_at) }) : ""
    if (x.closed.kind === "written_off") return tp("batches.closedWo", { n: num(x.closed.qty) })
    if (x.closed.kind === "returned") return tp("batches.closedReturned", { n: num(x.closed.qty) })
    return x.closed.kind === "sold_out" ? tp("batches.closedOut") : t("batches.closedTag")
  }

  return (
    <>
      <Table
        head={[tp("batches.col.n"), tp("batches.col.batch"), tp("batches.col.supplier"), tp("batches.col.expires"), tp("batches.col.left"), tp("batches.col.cost"), tp("batches.col.price"), tp("batches.col.avgSold"), tp("batches.col.sold"), tp("batches.col.pnl")]}
        cols={["w-[4%]", "w-[13%]", "w-[15%]", "w-[11%]", "w-[11%] num", "w-[7%] num", "w-[8%] num", "w-[8%] num", "w-[6%] num", "w-[11%] num"]}
        foot={
          <tr>
            <td className={TD}>Σ</td>
            <td className={TD}>{tp("batches.total")}</td>
            <td className={TD}>{tp("batches.suppliers", { n: total.suppliers })}</td>
            <td className={TD} />
            <td className={cn(TD, NUM)}>
              <bdi>{`${num(total.left)} / ${num(total.received)}`}</bdi>
            </td>
            <td className={cn(TD, NUM)}>{amount(total.cost)}</td>
            <td className={cn(TD, NUM)}>—</td>
            <td className={cn(TD, NUM)}>{amount(total.pnl.avg_sold)}</td>
            <td className={cn(TD, NUM)}>{num(total.pnl.sold)}</td>
            <td className={TD}>
              <PnlCell value={total.pnl.profit} note={note(total.pnl)} />
            </td>
          </tr>
        }
      >
        {rows.map((x) => (
          <tr key={x.id}>
            <td className={TD}>{x.place ?? "—"}</td>
            <td className={TD}>
              <div className="flex flex-col gap-0.5">
                <Latin className="self-start text-sm text-foreground">{x.batch_no}</Latin>
                <span className="text-xs text-muted-foreground">{state(x)}</span>
              </div>
            </td>
            <td className={TD}>
              <div className="flex flex-col gap-0.5">
                <span className="text-sm text-foreground">{side(x.supplier)}</span>
                {x.invoice_no && <Latin className="self-start text-xs text-muted-foreground">{tp("batches.inv", { no: x.invoice_no })}</Latin>}
              </div>
            </td>
            <td className={TD}>
              <div className="flex flex-col items-start gap-1">
                <span className="tabular-nums">{pack(x.expires_on)}</span>
                {(!x.closed || x.expires_on < p.today) && <DaysChip expiry={x.expires_on} today={p.today} />}
              </div>
            </td>
            <td className={cn(TD, NUM)}>
              <bdi>{`${num(x.qty)} / ${num(x.received_qty)}`}</bdi>
            </td>
            <td className={cn(TD, NUM)}>{amount(x.cost)}</td>
            <td className={cn(TD, NUM)}>{amount(x.price)}</td>
            <td className={cn(TD, NUM)}>{amount(x.avg_sold)}</td>
            <td className={cn(TD, NUM)}>{num(x.sold)}</td>
            <td className={TD}>
              <PnlCell value={x.profit} note={note(x)} />
            </td>
          </tr>
        ))}
      </Table>
      {rows.length > 0 && (
        <ul className="flex flex-col overflow-hidden rounded-lg border xl:hidden">
          {rows.map((x) => (
            <li key={x.id} className="flex items-start gap-3 border-b px-3.5 py-3 last:border-b-0">
              <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="text-sm font-medium text-foreground">{tp("batches.mobileHead", { batch: x.batch_no, supplier: side(x.supplier) })}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{tp("batches.mobileLine", { date: pack(x.expires_on), left: num(x.qty), received: num(x.received_qty) })}</span>
                <span className="flex flex-wrap gap-1.5">
                  <Chip className="rounded-sm">{tp("batches.costChip", { cost: amount(x.cost) })}</Chip>
                  {x.avg_sold !== null && <Chip className="rounded-sm">{tp("batches.avgChip", { avg: n2(x.avg_sold) })}</Chip>}
                </span>
              </div>
              <PnlCell value={x.profit} note={note(x)} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3 xl:hidden">
        <span className="min-w-0 flex-1 text-xs text-foreground">{tp("batches.mobileTotal", { n: num(total.pnl.sold), amount: total.pnl.avg_sold !== null ? money(total.pnl.avg_sold) : "—" })}</span>
        <span className={cn("text-sm font-semibold tabular-nums", total.pnl.profit < 0 ? "text-destructive" : "text-success")}>
          <bdi>{signed(total.pnl.profit)}</bdi>
        </span>
      </div>
      {rows.length < all && (
        <div className="flex flex-col items-center gap-2">
          <Button variant="outline" onClick={showMore} disabled={asking}>
            {t("actions.showMore")}
          </Button>
          {failed && (
            <p role="alert" className="text-xs text-destructive">
              {tl("moreFailed")}
            </p>
          )}
          <p className="text-xs text-muted-foreground tabular-nums">{showing("showing", { shown: num(rows.length), total: num(all) })}</p>
        </div>
      )}
    </>
  )
}

/** Profit & loss of every batch of the product, from its first day. */
function Profit({ p }: Loaded) {
  const tp = useTranslations("pharmacy.productPage")
  const { money, pct } = usePharmacyText()
  const x = p?.pnl
  return (
    <Card title={tp("pnl.title")} description={tp("pnl.text")}>
      {!x ? (
        <Bars n={2} className="h-20" />
      ) : (
        <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-3">
          <MiniStat label={tp("pnl.revenue")} value={money(x.revenue)} caption={tp("pnl.packs", { n: num(x.sold) })} />
          <MiniStat label={tp("pnl.cost")} value={money(x.cost)} caption={tp("pnl.byCost")} />
          <MiniStat
            label={tp("pnl.written")}
            value={money(x.write_offs)}
            caption={x.first_write_off !== null ? <Latin>{tp("pnl.writtenCap", { batch: x.first_write_off, n: num(x.write_off_qty) })}</Latin> : tp("pnl.writtenNone")}
            tone={x.first_write_off !== null ? "destructive" : undefined}
          />
          <MiniStat label={tp("pnl.profit")} value={money(x.profit)} caption={tp("pnl.margin", { pct: x.margin === null ? "—" : pct(x.margin) })} tone={x.profit < 0 ? "destructive" : "success"} />
        </div>
      )}
    </Card>
  )
}

function Suppliers({ p }: Loaded) {
  const tp = useTranslations("pharmacy.productPage")
  const later = useTranslations("common.availability")("notAvailable")
  const { money } = usePharmacyText()
  const side = useSide()
  const live = isTabEnabled("pharmacy", "batches")
  const line = (s: ApiPharmacyProductSupplier) => {
    const cost = s.cost !== null ? money(s.cost) : "—"
    if (s.open > 0) return tp("sup.open", { n: s.open, cost, days: s.lead_days ?? "—" })
    return s.written_off > 0 ? tp("sup.closed", { n: s.closed, cost, wo: num(s.written_off) }) : tp("sup.closedNoWo", { n: s.closed, cost })
  }
  return (
    <Card title={tp("sup.title")} description={tp("sup.text")}>
      {!p ? (
        <Bars n={3} className="h-14" />
      ) : p.suppliers.length === 0 ? null : (
        <ul className="flex flex-col overflow-hidden rounded-lg border">
          {p.suppliers.map((s) => {
            const body = (
              <>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{side(s)}</span>
                  <span className="text-xs text-muted-foreground">{line(s)}</span>
                </div>
                {s.is_main && <StatusBadge tone="info">{tp("sup.main")}</StatusBadge>}
                {!s.is_main && s.loss && <StatusBadge tone="destructive">{tp("sup.loss")}</StatusBadge>}
                <Icon name="arrow-right-1" size={18} className="shrink-0 text-muted-foreground" />
              </>
            )
            return (
              <li key={s.id} className="border-b last:border-b-0">
                {live ? (
                  <Link href={batchesBySupplierHref(String(s.id))} aria-label={tp("sup.view", { supplier: side(s) })} className="flex items-center gap-3 px-3.5 py-3 outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    {body}
                  </Link>
                ) : (
                  // Batches and expiry does not run here yet (or is switched off): the row opens nothing and says so.
                  <div title={later} className="flex cursor-not-allowed items-center gap-3 px-3.5 py-3">
                    {body}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.productPage")
  return (
    <>
      <PageTitle title={tp("back")} crumbs={[{ label: t("title"), href: home() }, { label: t("tabs.products"), href: PRODUCTS_HREF }]} back={PRODUCTS_HREF} />
      <PageContainer>
        <div className="rounded-xl border bg-card">{children}</div>
      </PageContainer>
    </>
  )
}

/** A branch can have the counter off: there the module opens on Products. */
const home = () => (isTabEnabled("pharmacy", "counter") ? PHARMACY_HREF : PRODUCTS_HREF)

function NotFound() {
  const tp = useTranslations("pharmacy.productPage")
  return (
    <Shell>
      <EmptyState
        icon="pill"
        title={tp("notFound")}
        description={tp("notFoundText")}
        className="py-16"
        actions={
          <Button variant="outline" asChild>
            <Link href={PRODUCTS_HREF}>{tp("back")}</Link>
          </Button>
        }
      />
    </Shell>
  )
}

function ProductLive({ id }: { id: string }) {
  const t = useTranslations("pharmacy")
  const tp = useTranslations("pharmacy.productPage")
  const tl = useTranslations("pharmacy.products.live")
  const { ar } = usePharmacyText()
  const { p, rev, setP, problem, refresh, retry } = useProduct(id)
  const [dlg, setDlg] = React.useState<"receive" | "edit" | null>(null)
  // Branches and suppliers, asked for when the first dialog opens.
  const [look, setLook] = React.useState<ApiPharmacyLookups | null>(null)
  const [opening, setOpening] = React.useState(false)

  if (problem === "notFound") return <NotFound />
  if (problem === "error") {
    return (
      <Shell>
        <EmptyState
          icon="danger"
          title={tp("live.errorTitle")}
          description={tl("errorText")}
          className="py-16"
          actions={
            <Button variant="outline" onClick={retry}>
              {tl("retry")}
            </Button>
          }
        />
      </Shell>
    )
  }

  const open = (which: "receive" | "edit") => {
    if (look) return setDlg(which)
    setOpening(true)
    getPharmacyLookups().then(
      (res) => {
        setOpening(false)
        setLook(res.data)
        setDlg(which)
      },
      () => {
        setOpening(false)
        toast.error(tl("errorText"), { retry: () => open(which) })
      }
    )
  }
  const close = (o: boolean) => !o && setDlg(null)

  return (
    <>
      <PageTitle title={p ? (ar ? p.short_ar : p.short_en) : tp("back")} crumbs={[{ label: t("title"), href: home() }, { label: t("tabs.products"), href: PRODUCTS_HREF }]} back={PRODUCTS_HREF} mobileTitle />
      <PageContainer>
        <PageHeader
          actions={
            <>
              {can("pharmacy", "edit") && (
                <Button variant="outline" onClick={() => open("edit")} disabled={!p || opening}>
                  <Icon name="edit-2" size={16} />
                  {t("actions.editProduct")}
                </Button>
              )}
              {can("pharmacy", "create") && (
                <Button onClick={() => open("receive")} disabled={!p || opening}>
                  <Icon name="box-add" size={16} />
                  {t("actions.receive")}
                </Button>
              )}
            </>
          }
        />
        <div aria-busy={!p} className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <HeadCard p={p} />
          <SellNext p={p} />
        </div>
        <Batches p={p} rev={rev} />
        <div className="grid auto-rows-fr gap-4 md:gap-6 xl:grid-cols-2">
          <Profit p={p} />
          <Suppliers p={p} />
        </div>
      </PageContainer>
      {p && look && dlg === "receive" && <ReceiveBatchLive lookups={look} productId={p.id} onSaved={refresh} onOpenChange={close} />}
      {p && look && dlg === "edit" && <EditPharmacyProductLive p={p} lookups={look} onSaved={setP} onStale={refresh} onOpenChange={close} />}
    </>
  )
}

function ById() {
  const id = useSearchParams().get("id") ?? ""
  return /^\d{1,15}$/.test(id) ? <ProductLive key={id} id={id} /> : <NotFound />
}

/** Pharmacy > Products > one product on the API (`?id=12`). Anything that is not an id is a product that does not exist. */
export function PharmacyProductPageLive() {
  return (
    <React.Suspense fallback={null}>
      <ById />
    </React.Suspense>
  )
}
