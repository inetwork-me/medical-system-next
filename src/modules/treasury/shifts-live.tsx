"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { exportTreasuryShifts, getTreasuryLookups, listTreasuryShifts, TREASURY_FILTERS, type ApiTreasuryFilter, type ApiTreasuryLookups, type ApiTreasuryOpenedShift, type ApiTreasuryShiftRow, type ApiTreasuryShiftsMeta } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { FloatReceipt } from "./float-receipt"
import { treasuryCan } from "./frame"
import { clock, placeOf, riyadhToday, riyals, ToolbarLive, TreasuryFrameLive, treasuryHome, useLiveText } from "./live-parts"
import { Card, DiffBadge, MobileList, MobileRow, num, ShiftStatusBadge, Table, TD, useExported } from "./parts"

/** The dialog loads when it is opened first. */
const OpenShiftLive = dynamic(() => import("./open-shift-live").then((m) => m.OpenShiftLive), { ssr: false })

const isOpen = (s: ApiTreasuryShiftRow) => s.status === "open" || s.status === "returned"
const BADGE = { open: "open", handed_over: "handedOver", returned: "returned", accepted: "accepted" } as const

/* ------------------------------------------------------------------ data */

type View = { rows: ApiTreasuryShiftRow[]; meta: ApiTreasuryShiftsMeta }
type Phase = "loading" | "ready" | "error"

/** Page 1 for a treasury, a filter and a search (the search waits 250 ms after the last key), then "Show more" adds the next page. A newer request cancels the older one. */
function useShiftList(treasury: number | null, filter: ApiTreasuryFilter, q: string) {
  const [view, setView] = React.useState<View | null>(null)
  const [phase, setPhase] = React.useState<Phase>("loading")
  const [more, setMore] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    const timer = window.setTimeout(
      () => {
        setPhase((p) => (p === "ready" ? p : "loading"))
        listTreasuryShifts({ treasury, filter, q }, 1, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView({ rows: res.data, meta: res.meta })
            setMore(false)
            setMoreFailed(false)
            setPhase("ready")
          },
          () => {
            if (!c.signal.aborted) setPhase("error")
          }
        )
      },
      q ? 250 : 0
    )
    return () => {
      window.clearTimeout(timer)
      ctl.current?.abort()
      c.abort()
    }
  }, [treasury, filter, q, tick])

  const showMore = () => {
    if (!view || more || view.meta.page >= view.meta.last_page) return
    const c = new AbortController()
    ctl.current = c
    setMore(true)
    setMoreFailed(false)
    listTreasuryShifts({ treasury, filter, q }, view.meta.page + 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => ({ rows: [...(v?.rows ?? []), ...res.data.filter((r) => !v?.rows.some((x) => x.id === r.id))], meta: res.meta }))
        setMore(false)
      },
      () => {
        if (c.signal.aborted) return
        setMore(false)
        setMoreFailed(true)
      }
    )
  }

  return { view, phase, more, moreFailed, showMore, reload: () => setTick((n) => n + 1) }
}

/* ------------------------------------------------------------------ tiles */

function KpisLive({ tiles }: { tiles: ApiTreasuryShiftsMeta["tiles"] | null }) {
  const t = useTranslations("treasury.shifts")
  const tr = useTranslations("treasury")
  const { signed, named, place } = useLiveText()
  const grid = "grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6"
  if (!tiles)
    return (
      <div role="status" aria-busy className={grid}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[166px] w-full rounded-xl" />
        ))}
      </div>
    )
  const { open, closed, review, difference: d } = tiles
  const any = d.short > 0 || d.over > 0
  return (
    <div className={grid}>
      <StatCard icon="strongbox" tile="success" label={t("kOpen")} value={num(open.count)} delta={t("kLive")} deltaTone="success" caption={open.places.map((p) => (p.kind === "main" ? tr("mainShort") : named(p))).join(" · ")} />
      <StatCard icon="clock" tile="accent" label={t("kClosed")} value={num(closed.count)} delta={t("kAccepted", { n: closed.accepted })} deltaTone="neutral" caption={closed.review ? t("kToReview", { n: closed.review }) : undefined} />
      <StatCard
        icon="empty-wallet-time"
        tile="warning"
        label={t("kReview")}
        value={num(review.count)}
        delta={review.oldest_hours === null ? undefined : t("kOldest", { n: review.oldest_hours })}
        deltaTone="warning"
        caption={review.places.map(place).join(" · ")}
      />
      <StatCard
        icon="money-send"
        tile={d.net < 0 ? "destructive" : "accent"}
        label={t("kOverShort")}
        value={signed(riyals(d.net))}
        delta={d.short ? t("kShort", { amount: num(riyals(d.short), 2) }) : any ? undefined : t("kNone")}
        deltaTone="destructive"
        caption={d.over_count ? t("kOverBy", { n: d.over_count, amount: num(riyals(d.over), 2) }) : any ? undefined : t("kAllMatch")}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ rows */

/** The two small lines of a row: when it was opened with its float, and what happened last. */
function useRowText() {
  const t = useTranslations("treasury.shifts")
  const tl = useTranslations("treasury.live")
  const { sar, time12, firstOf } = useLiveText()
  const dates = useDates()
  return {
    opened: (s: ApiTreasuryShiftRow) => {
      const time = clock(s.opened_at)
      return s.opened_day === "today" ? time : s.opened_day === "yesterday" ? t("yesterday", { time }) : tl("openedOn", { time, date: dates.dayMonth(s.opened_at) })
    },
    float: (s: ApiTreasuryShiftRow) => t(s.treasury.kind === "main" ? "opening" : "float", { amount: sar(s.opening) }),
    sub: (s: ApiTreasuryShiftRow) => {
      if (s.status === "handed_over") return s.handed_over_at ? t("handedAt", { time: clock(s.handed_over_at), g: "m" }) : ""
      if (s.status === "accepted") return s.accepted_at ? t("acceptedBy", { name: firstOf(s.accepted_by), time: clock(s.accepted_at) }) : ""
      if (s.status === "returned") return t("returned", { name: firstOf(s.cashier) })
      if (s.treasury.kind === "main") return s.treasury.deposit_time ? t("depositDue", { time: time12(s.treasury.deposit_time) }) : ""
      return s.last_sale_at ? t("lastSale", { time: clock(s.last_sale_at) }) : t("noSales")
    },
  }
}

/** Review, Open or View. The handover page is not on the API yet, so the button is off and says so. */
function RowAction({ s }: { s: ApiTreasuryShiftRow }) {
  const ta = useTranslations("treasury.actions")
  return (
    <Unavailable reason="notAvailable">
      <Button data-flow={isOpen(s) && s.treasury.kind !== "main" ? "tr-shift-open" : undefined} variant="outline" size="sm" disabled>
        {s.status === "handed_over" ? ta("review") : isOpen(s) ? ta("open") : ta("view")}
      </Button>
    </Unavailable>
  )
}

function Rows({ rows }: { rows: ApiTreasuryShiftRow[] }) {
  const t = useTranslations("treasury.shifts")
  const ta = useTranslations("treasury.actions")
  const { ar, who, place, sar } = useLiveText()
  const text = useRowText()
  const diff = (s: ApiTreasuryShiftRow) => (s.difference === null ? undefined : riyals(s.difference))
  return (
    <>
      <Table
        head={[t("shift"), t("opened"), t("expected"), t("counted"), t("difference"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]}
        cols={[undefined, "w-[14%]", "w-[11%]", "w-[11%]", "w-[12%]", "w-[17%]", "w-[112px]"]}
      >
        {rows.map((s) => {
          const code = <bdi dir="ltr">{s.no}</bdi>
          return (
            <tr key={s.id}>
              <td className={TD}>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm text-foreground">{who(s.cashier)}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {ar ? place(placeOf(s)) : code} · {ar ? code : place(placeOf(s))}
                  </span>
                </div>
              </td>
              <td className={TD}>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm text-foreground tabular-nums">{text.opened(s)}</span>
                  <span className="truncate text-xs text-muted-foreground">{text.float(s)}</span>
                </div>
              </td>
              <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{sar(s.expected)}</td>
              <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{s.counted === null ? "—" : sar(s.counted)}</td>
              <td className={TD}>{s.counted === null ? <span className="text-xs text-muted-foreground">{t("notCounted")}</span> : <DiffBadge diff={diff(s)} />}</td>
              <td className={TD}>
                <div className="flex min-w-0 flex-col items-start gap-0.5">
                  <ShiftStatusBadge status={BADGE[s.status]} />
                  <span className="max-w-full truncate text-xs text-muted-foreground">{text.sub(s)}</span>
                </div>
              </td>
              <td className={cn(TD, "text-end")}>
                <RowAction s={s} />
              </td>
            </tr>
          )
        })}
      </Table>
      <div data-flow="tr-shifts-mlist">
        <MobileList>
          {rows.map((s) => (
            <MobileRow
              key={s.id}
              icon="strongbox"
              tone={s.status === "handed_over" ? "warning" : "accent"}
              title={who(s.cashier)}
              sub={<bdi>{t("mobileSub", { no: s.no, treasury: place(placeOf(s)), amount: sar(s.expected) })}</bdi>}
              badge={
                <span className="flex flex-wrap gap-1.5">
                  <ShiftStatusBadge status={BADGE[s.status]} />
                  {s.counted === null ? <StatusBadge tone="neutral">{t("notCounted")}</StatusBadge> : <DiffBadge diff={diff(s)} />}
                </span>
              }
              end={<RowAction s={s} />}
            />
          ))}
        </MobileList>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Treasury > Shifts on the real API: the branch's shifts opened today or not accepted yet, their tiles, Open a shift and Export. `?filter=review` opens on
 * the handovers. Until the client's treasuries are imported, Open a shift is off and says so.
 */
export function ShiftsTabLive() {
  const t = useTranslations("treasury.shifts")
  const ta = useTranslations("treasury.actions")
  const tl = useTranslations("treasury.live")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const { locale } = useLiveText()
  const exported = useExported()
  const wanted = useSearchParams().get("filter")
  const [filter, setFilter] = React.useState<ApiTreasuryFilter>(() => TREASURY_FILTERS.find((f) => f === wanted) ?? "all")
  const [treasury, setTreasury] = React.useState<number | null>(null)
  const [q, setQ] = React.useState("")
  const [lookups, setLookups] = React.useState<ApiTreasuryLookups | null>(null)
  const [tick, setTick] = React.useState(0)
  const [opening, setOpening] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  const [receipt, setReceipt] = React.useState<ApiTreasuryOpenedShift | null>(null)
  usePageTitle({ title: tp("shifts"), mobileTitle: true, crumbs: [{ label: tn("treasury"), href: treasuryHome() }] })
  const term = q.trim()
  const { view, phase, more, moreFailed, showMore, reload } = useShiftList(treasury, filter, term)
  const meta = view?.meta ?? null

  React.useEffect(() => {
    const ctl = new AbortController()
    getTreasuryLookups(ctl.signal).then(
      (res) => {
        if (!ctl.signal.aborted) setLookups(res.data)
      },
      // The list says when the server can't be reached; without the lookups the picker offers All treasuries only.
      () => undefined
    )
    return () => ctl.abort()
  }, [tick])

  const reloadAll = () => {
    reload()
    setTick((n) => n + 1)
  }

  const exportCsv = () => {
    if (exporting) return
    setExporting(true)
    exportTreasuryShifts({ treasury, filter, q: term }, locale).then(
      (file) => {
        setExporting(false)
        saveBlob(file, `treasury-shifts-${riyadhToday()}.csv`)
        exported()
      },
      () => {
        setExporting(false)
        toast.error(tl("exportFailed"), { description: tl("errorText"), retry: exportCsv })
      }
    )
  }

  const n = (f: ApiTreasuryFilter) => meta?.counts[f] ?? 0
  const filters: { value: ApiTreasuryFilter; label: string }[] = [
    { value: "all", label: t("all") },
    { value: "open", label: t("openN", { n: n("open") }) },
    { value: "review", label: t("reviewN", { n: n("review") }) },
    { value: "accepted", label: t("accepted") },
  ]
  const notSetUp = lookups !== null && lookups.treasuries.length === 0
  const openButton = (
    <Button data-flow="tr-open-shift" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={() => setOpening(true)} disabled={notSetUp || !meta?.can_open}>
      <Icon name="add" size={18} />
      {ta("openShift")}
    </Button>
  )
  return (
    <TreasuryFrameLive
      shifts={lookups?.tabs.shifts}
      actions={
        <>
          {treasuryCan("export") && (
            <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={exportCsv} loading={exporting}>
              {!exporting && <Icon name="export" size={18} />}
              {ta("export")}
            </Button>
          )}
          {treasuryCan("create") && (notSetUp ? <Unavailable reason="notAvailable">{openButton}</Unavailable> : openButton)}
        </>
      }
    >
      <ToolbarLive treasuries={lookups?.treasuries ?? []} value={treasury} onChange={setTreasury} />
      {(meta || phase !== "error") && <KpisLive tiles={meta?.tiles ?? null} />}
      <div data-flow="tr-shifts">
        <Card title={t("title")} description={t("sub")}>
          <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
            <Input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
            <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
              <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter")} className="*:h-6 max-xl:min-w-max" options={filters} />
            </div>
          </div>
          {phase === "error" ? (
            <EmptyState
              icon="strongbox"
              title={tl("errorTitle")}
              description={tl("errorText")}
              className="py-12"
              actions={
                <Button variant="outline" onClick={reloadAll}>
                  {tl("retry")}
                </Button>
              }
            />
          ) : !view || phase === "loading" ? (
            <div role="status" aria-busy className="flex flex-col gap-2">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-lg" />
              ))}
            </div>
          ) : view.rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <>
              <Rows rows={view.rows} />
              <footer className="flex items-center gap-3">
                <span className={cn("flex-1 text-xs text-muted-foreground xl:block", !moreFailed && "hidden")} aria-live="polite">
                  {moreFailed ? tl("moreFailed") : t("showing", { shown: num(view.rows.length), total: num(view.meta.total) })}
                </span>
                <Button variant="outline" size="sm" className="w-full max-w-full shrink xl:w-auto" onClick={showMore} disabled={view.meta.page >= view.meta.last_page} loading={more}>
                  {!more && <Icon name="add" size={16} />}
                  {ta("showMore")}
                </Button>
              </footer>
            </>
          )}
        </Card>
      </div>
      {opening && (
        <OpenShiftLive
          treasury={treasury}
          onOpenChange={setOpening}
          onOpened={(shift, print) => {
            reloadAll()
            if (print) setReceipt(shift)
          }}
        />
      )}
      {receipt && <FloatReceipt key={receipt.id} shift={receipt} onDone={() => setReceipt(null)} />}
    </TreasuryFrameLive>
  )
}
