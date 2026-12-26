"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import {
  exportTreasuryVouchers,
  listTreasuryVouchers,
  type ApiTreasuryVoucher,
  type ApiTreasuryVoucherFilter,
  type ApiTreasuryVouchersMeta,
  type ApiTreasuryVoucherStatus,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { treasuryCan } from "./frame"
import { clock, riyadhToday, ToolbarLive, TreasuryFrameLive, treasuryHome, useLivePicker, useLiveText, useTreasuryLookups } from "./live-parts"
import { Card, CellCode, MobileList, MobileRow, num, Table, TD, useExported } from "./parts"

/** The dialogs load when one is opened first. */
const NewVoucherLive = dynamic(() => import("./voucher-dialogs-live").then((m) => m.NewVoucherLive), { ssr: false })
const VoucherLive = dynamic(() => import("./voucher-dialogs-live").then((m) => m.VoucherLive), { ssr: false })

const FILTERS: ApiTreasuryVoucherFilter[] = ["all", "receipts", "payments", "to_approve", "rejected"]
const BADGE: Record<ApiTreasuryVoucherStatus, { key: "toApprove" | "paid" | "done" | "rejected"; tone: StatusTone }> = {
  to_approve: { key: "toApprove", tone: "warning" },
  paid: { key: "paid", tone: "success" },
  done: { key: "done", tone: "success" },
  rejected: { key: "rejected", tone: "destructive" },
}

function VoucherBadge({ status }: { status: ApiTreasuryVoucherStatus }) {
  const t = useTranslations("treasuryCash.vouchers.status")
  return <StatusBadge tone={BADGE[status].tone}>{t(BADGE[status].key)}</StatusBadge>
}

/* ------------------------------------------------------------------ data */

type View = { rows: ApiTreasuryVoucher[]; meta: ApiTreasuryVouchersMeta; searched: boolean }
type Phase = "loading" | "ready" | "error"

/** Page 1 for a treasury, a filter and a search (the search waits 250 ms after the last key), then "Show more" adds the next page. A newer request cancels the older one. */
function useVoucherList(treasury: number | null, filter: ApiTreasuryVoucherFilter, q: string) {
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
        listTreasuryVouchers({ treasury, filter, q }, 1, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView({ rows: res.data, meta: res.meta, searched: q !== "" })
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
    listTreasuryVouchers({ treasury, filter, q }, view.meta.page + 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => ({ rows: [...(v?.rows ?? []), ...res.data.filter((r) => !v?.rows.some((x) => x.id === r.id))], meta: res.meta, searched: q !== "" }))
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

/** Received today, Paid out today, To approve and Rejected this week, of the picked treasury. */
function KpisLive({ tiles }: { tiles: ApiTreasuryVouchersMeta["tiles"] | null }) {
  const t = useTranslations("treasuryCash.vouchers.kpi")
  const { sar } = useLiveText()
  const grid = "grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6"
  if (!tiles)
    return (
      <div role="status" aria-busy className={grid}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[166px] w-full rounded-xl" />
        ))}
      </div>
    )
  const { received, paid, to_approve: wait, rejected } = tiles
  return (
    <div className={grid}>
      <StatCard icon="money-recive" label={t("received")} value={sar(received.amount)} delta={t("receipts", { n: received.count })} deltaTone="success" caption={t("floats")} />
      <StatCard icon="money-send" label={t("paidOut")} value={sar(paid.amount)} delta={t("payments", { n: paid.count })} deltaTone="neutral" caption={t("petty")} />
      <StatCard
        icon="clipboard-tick"
        label={t("toApprove")}
        value={num(wait.count)}
        delta={wait.count ? sar(wait.amount) : undefined}
        deltaTone="warning"
        caption={wait.count ? t("oldest", { n: wait.oldest_hours ?? 0 }) : t("none")}
      />
      <StatCard icon="receipt-minus" label={t("rejected")} value={num(rejected.count)} delta={rejected.count ? sar(rejected.amount) : undefined} deltaTone="destructive" caption={rejected.last_reason ?? undefined} />
    </div>
  )
}

/* ------------------------------------------------------------------ rows */

/** The small lines of a row: type with its time, who the money is for, and what the status waits for or was decided with. */
function useVoucherText() {
  const t = useTranslations("treasuryCash.vouchers")
  const tl = useTranslations("treasuryCash.vouchers.live")
  const tm = useTranslations("treasury")
  const { sar, named, firstOf } = useLiveText()
  const dates = useDates()
  return {
    typeAt: (v: ApiTreasuryVoucher) => t("typeAt", { type: t(`type.${v.type}`), time: v.asked_today ? clock(v.asked_at) : dates.dayMonth(v.asked_at) }),
    place: (v: ApiTreasuryVoucher) => (v.treasury.kind === "main" ? tm("mainShort") : named(v.treasury)),
    status: (v: ApiTreasuryVoucher) => {
      if (v.waits_for) return v.waits_for.over === null ? tl("role", { role: v.waits_for.role }) : tl("roleOver", { role: v.waits_for.role, amount: sar(v.waits_for.over) })
      if (v.status === "rejected") return v.decision_note ?? ""
      if (v.type === "receipt") return t("noApproval")
      return v.decided_by ? t("approvedBy", { name: firstOf(v.decided_by) }) : ""
    },
  }
}

const canReview = (v: ApiTreasuryVoucher) => v.can_decide && treasuryCan("approve")

function Rows({ rows, onOpen }: { rows: ApiTreasuryVoucher[]; onOpen: (v: ApiTreasuryVoucher) => void }) {
  const t = useTranslations("treasuryCash.vouchers")
  const ta = useTranslations("treasury.actions")
  const { sar, who } = useLiveText()
  const text = useVoucherText()
  const action = (v: ApiTreasuryVoucher) => (canReview(v) ? ta("review") : ta("view"))
  return (
    <>
      <Table
        head={[t("col.voucher"), t("col.reason"), t("col.treasury"), t("col.amount"), t("col.askedBy"), t("col.status"), <span key="a" className="sr-only">{ta("open")}</span>]}
        cols={["w-[11%]", undefined, "w-[11%]", "w-[9%]", "w-[14%]", "w-[21%]", "w-[96px]"]}
      >
        {rows.map((v) => (
          <tr key={v.id}>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <CellCode className="text-sm text-foreground">{v.no}</CellCode>
                <span className="truncate text-xs text-muted-foreground">{text.typeAt(v)}</span>
              </div>
            </td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">
                  <bdi>{v.reason}</bdi>
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  <bdi>{v.party}</bdi>
                  {v.file_name && (
                    <>
                      {" · "}
                      <bdi>{v.file_name}</bdi>
                    </>
                  )}
                </span>
              </div>
            </td>
            <td className={cn(TD, "truncate text-muted-foreground")}>{text.place(v)}</td>
            <td className={cn(TD, "whitespace-nowrap text-muted-foreground tabular-nums")}>{sar(v.amount)}</td>
            <td className={cn(TD, "truncate text-muted-foreground")}>{who(v.asked_by)}</td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col items-start gap-0.5">
                <VoucherBadge status={v.status} />
                <span className="max-w-full truncate text-xs text-muted-foreground">{text.status(v)}</span>
              </div>
            </td>
            <td className={cn(TD, "text-end")}>
              <Button variant="outline" size="sm" onClick={() => onOpen(v)}>
                {action(v)}
              </Button>
            </td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {rows.map((v) => (
          <MobileRow
            key={v.id}
            icon="receipt-text"
            title={<bdi dir="ltr">{v.no}</bdi>}
            sub={`${v.reason} · ${sar(v.amount)}`}
            badge={<VoucherBadge status={v.status} />}
            onClick={() => onOpen(v)}
            label={`${v.no} · ${action(v)}`}
          />
        ))}
      </MobileList>
    </>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Treasury > Vouchers on the real API: this week's vouchers and every one that waits, their tiles, New voucher and Export. A search looks in all the
 * branch's vouchers. `?filter=toApprove` opens on the ones that wait. Until the client's treasuries are imported, New voucher is off and says so.
 */
export function VouchersTabLive() {
  const t = useTranslations("treasuryCash.vouchers")
  const tv = useTranslations("treasuryCash.vouchers.live")
  const tm = useTranslations("treasury")
  const ta = useTranslations("treasury.actions")
  const tl = useTranslations("treasury.live")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const { locale } = useLiveText()
  const exported = useExported()
  const wanted = useSearchParams().get("filter")
  const [filter, setFilter] = React.useState<ApiTreasuryVoucherFilter>(() => (wanted === "toApprove" ? "to_approve" : (FILTERS.find((f) => f === wanted) ?? "all")))
  const { lookups, reloadLookups } = useTreasuryLookups()
  const [treasury, setTreasury] = useLivePicker(lookups)
  const [q, setQ] = React.useState("")
  const [adding, setAdding] = React.useState(false)
  const [shown, setShown] = React.useState<ApiTreasuryVoucher | null>(null)
  const [exporting, setExporting] = React.useState(false)
  usePageTitle({ title: tp("vouchers"), mobileTitle: true, crumbs: [{ label: tn("treasury"), href: treasuryHome() }] })
  const term = q.trim()
  const { view, phase, more, moreFailed, showMore, reload } = useVoucherList(treasury, filter, term)
  const meta = view?.meta ?? null

  const reloadAll = () => {
    reload()
    reloadLookups()
  }

  const exportCsv = () => {
    if (exporting) return
    setExporting(true)
    exportTreasuryVouchers({ treasury, filter, q: term }, locale).then(
      (file) => {
        setExporting(false)
        saveBlob(file, `treasury-vouchers-${riyadhToday()}.csv`)
        exported()
      },
      () => {
        setExporting(false)
        toast.error(tl("exportFailed"), { description: tl("errorText"), retry: exportCsv })
      }
    )
  }

  const waiting = meta?.counts.to_approve ?? 0
  const label = (f: ApiTreasuryVoucherFilter) => (f === "to_approve" ? (waiting ? t("filter.toApprove", { n: waiting }) : t("filter.toApproveNone")) : t(`filter.${f}`))
  const notSetUp = lookups !== null && lookups.treasuries.length === 0
  const newButton = (
    <Button onClick={() => setAdding(true)} disabled={!lookups || !meta || notSetUp}>
      <Icon name="add" size={18} />
      {ta("newVoucher")}
    </Button>
  )
  return (
    <TreasuryFrameLive
      tabs={lookups?.tabs}
      actions={
        <>
          {treasuryCan("export") && (
            <Button variant="outline" onClick={exportCsv} loading={exporting}>
              {!exporting && <Icon name="export" size={18} />}
              {ta("export")}
            </Button>
          )}
          {treasuryCan("create") && (notSetUp ? <Unavailable reason="notAvailable">{newButton}</Unavailable> : newButton)}
        </>
      }
    >
      <ToolbarLive treasuries={lookups?.treasuries ?? []} value={treasury} onChange={setTreasury} />
      {(meta || phase !== "error") && <KpisLive tiles={meta?.tiles ?? null} />}
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filterLabel")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: label(f) }))} />
          </div>
        </div>
        {phase === "error" ? (
          <EmptyState
            icon="receipt-text"
            title={tv("errorTitle")}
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
            <Rows rows={view.rows} onOpen={setShown} />
            <footer className="flex items-center gap-3">
              <span className={cn("flex-1 text-xs text-muted-foreground xl:block", !moreFailed && "hidden")} aria-live="polite">
                {moreFailed ? tv("moreFailed") : view.searched ? tm("showing", { shown: num(view.rows.length), total: num(view.meta.total) }) : t("showing", { shown: num(view.rows.length), total: num(view.meta.total) })}
              </span>
              <Button variant="outline" size="sm" className="w-full max-w-full shrink xl:w-auto" onClick={showMore} disabled={view.meta.page >= view.meta.last_page} loading={more}>
                {ta("showMore")}
              </Button>
            </footer>
          </>
        )}
      </Card>
      {adding && lookups && meta && <NewVoucherLive lookups={lookups} approvers={meta.approvers} treasury={treasury} onOpenChange={setAdding} onSaved={reloadAll} />}
      {shown && <VoucherLive key={shown.id} row={shown} onOpenChange={(o) => !o && setShown(null)} onDecided={reloadAll} />}
    </TreasuryFrameLive>
  )
}
