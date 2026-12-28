"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import {
  exportTreasuryRequests,
  listTreasuryRequests,
  type ApiTreasuryRequest,
  type ApiTreasuryRequestFilter,
  type ApiTreasuryRequestsMeta,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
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
import { Card, CodeLine, MobileList, MobileRow, num, Table, TD, useExported } from "./parts"

/** The dialogs load when one is opened first. */
const RequestLive = dynamic(() => import("./request-dialogs-live").then((m) => m.RequestLive), { ssr: false })

const FILTERS: ApiTreasuryRequestFilter[] = ["all", "discounts", "cancellations", "reprints", "done"]

/* ------------------------------------------------------------------ data */

type View = { rows: ApiTreasuryRequest[]; meta: ApiTreasuryRequestsMeta }
type Phase = "loading" | "ready" | "error"

/** Page 1 for a treasury, a filter and a search (the search waits 250 ms after the last key), then "Show more" adds the next page. A newer request cancels the older one. */
function useRequestList(treasury: number | null, filter: ApiTreasuryRequestFilter, q: string) {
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
        listTreasuryRequests({ treasury, filter, q }, 1, c.signal).then(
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
    listTreasuryRequests({ treasury, filter, q }, view.meta.page + 1, c.signal).then(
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

/** Discount requests, Receipt cancellations, Reprints today and Done today, of the picked treasury. */
function KpisLive({ tiles }: { tiles: ApiTreasuryRequestsMeta["tiles"] | null }) {
  const t = useTranslations("treasuryChecks.req.kpi")
  const tl = useTranslations("treasuryChecks.req.live")
  const { sar, firstOf, locale } = useLiveText()
  const grid = "grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6"
  if (!tiles)
    return (
      <div role="status" aria-busy className={grid}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[166px] w-full rounded-xl" />
        ))}
      </div>
    )
  const { discounts, cancellations, reprints, done } = tiles
  const names = new Intl.ListFormat(locale, { type: "conjunction" }).format(done.by.map(firstOf))
  return (
    <div data-flow="tr-rq-kpis" className={grid}>
      <StatCard
        icon="receipt-discount"
        label={t("discounts")}
        value={num(discounts.count)}
        delta={discounts.count ? sar(discounts.amount) : undefined}
        deltaTone="warning"
        caption={discounts.count ? t("oldest", { n: discounts.oldest_hours ?? 0 }) : undefined}
      />
      <StatCard
        icon="receipt-minus"
        label={t("cancellations")}
        value={num(cancellations.count)}
        delta={cancellations.count ? sar(cancellations.amount) : undefined}
        deltaTone="warning"
        caption={cancellations.count ? cancellations.reasons.map((reason) => tl("cancelReason", { reason })).join(" · ") : undefined}
      />
      <StatCard icon="printer" label={t("reprints")} value={num(reprints)} delta={t("underLimit")} deltaTone="neutral" caption={t("loggedNoApproval")} />
      <StatCard icon="tick-circle" label={t("done")} value={num(done.count)} delta={t("rejected", { n: done.rejected })} deltaTone="success" caption={done.by.length ? tl("byWho", { names }) : undefined} />
    </div>
  )
}

/* ------------------------------------------------------------------ rows */

/** Waits for a role above the person who reads: "With finance" or "With branch manager". */
const isForwarded = (r: ApiTreasuryRequest) => r.status === "waiting" && !r.can_review && (r.waits_for === "finance" || r.waits_for === "branch_manager")

const canReview = (r: ApiTreasuryRequest) => r.can_review && treasuryCan("approve")

/** Closed by the server without a decision: nobody decided it. */
export const isWithdrawn = (r: ApiTreasuryRequest) => r.status === "rejected" && r.decided_by === null

export function RequestBadge({ r }: { r: ApiTreasuryRequest }) {
  const t = useTranslations("treasuryChecks.req.status")
  const [tone, text]: [StatusTone, string] = isForwarded(r)
    ? ["info", r.waits_for === "finance" ? t("forwarded") : t("withManager")]
    : r.status === "waiting"
      ? ["warning", t("waiting")]
      : r.status === "rejected"
        ? ["destructive", t("rejected")]
        : r.status === "logged"
          ? ["neutral", t("logged")]
          : r.type === "cancel_receipt"
            ? ["neutral", t("cancelled")]
            : ["success", t("approved")]
  return <StatusBadge tone={tone}>{text}</StatusBadge>
}

/** The words of a row: what is asked, for which paper, the amount, why, and who it waits for or who decided. */
export function useRequestText() {
  const t = useTranslations("treasuryChecks.req")
  const tl = useTranslations("treasuryChecks.req.live")
  const { sar, minus, who, firstOf } = useLiveText()
  const dates = useDates()
  return {
    title: (r: ApiTreasuryRequest) =>
      r.type === "discount" ? (r.by_percent && r.percent !== null ? t("type.discountPct", { n: r.percent }) : t("type.discountFixed", { amount: sar(r.amount) })) : t(r.type === "reprint" ? "type.reprint" : "type.cancelReceipt"),
    paper: (r: ApiTreasuryRequest) => r.receipt?.no ?? r.invoice.no,
    /** A discount is off the patient's share of the invoice; a receipt is worth what was paid. */
    total: (r: ApiTreasuryRequest) => (r.type === "discount" ? r.invoice.share : r.amount),
    amount: (r: ApiTreasuryRequest) => (r.type === "reprint" ? null : r.type === "discount" ? minus(r.amount / 100) : sar(r.amount)),
    reason: (r: ApiTreasuryRequest) => (r.type === "discount" ? r.reason : r.type === "reprint" ? tl("reprintReason", { reason: r.reason }) : tl("cancelReasonFull", { reason: r.reason })),
    status: (r: ApiTreasuryRequest) => {
      const asked = r.asked_today ? clock(r.asked_at) : dates.dayMonth(r.asked_at)
      if (r.status === "logged") return t("logged", { first: firstOf(r.asked_by), time: asked, n: r.copy_no ?? 2 })
      if (r.status === "waiting") return t("statusBy", { who: isForwarded(r) && r.waits_for ? tl("role", { role: r.waits_for }) : who(r.asked_by), time: asked })
      // The items of a counter sale changed, so its discount was never decided (SAL-01).
      if (isWithdrawn(r)) return tl("withdrawn")
      return t("statusBy", { who: firstOf(r.decided_by), time: r.decided_at ? clock(r.decided_at) : asked })
    },
  }
}

const ICON = { discount: "receipt-discount", cancel_receipt: "receipt-minus", reprint: "printer" } as const

function Rows({ rows, onOpen }: { rows: ApiTreasuryRequest[]; onOpen: (r: ApiTreasuryRequest) => void }) {
  const t = useTranslations("treasuryChecks.req")
  const ta = useTranslations("treasury.actions")
  const { sar, named } = useLiveText()
  const text = useRequestText()
  const action = (r: ApiTreasuryRequest) => (canReview(r) ? ta("review") : ta("view"))
  return (
    <>
      <Table
        head={[t("col.request"), t("col.target"), t("col.amount"), t("col.reason"), t("col.status"), <span key="a" className="sr-only">{ta("review")}</span>]}
        cols={[undefined, "w-[19%]", "w-[9%]", "w-[18%]", "w-[15%]", "w-[96px]"]}
      >
        {rows.map((r) => (
          <tr key={r.id}>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{text.title(r)}</span>
                <span className="truncate text-xs text-muted-foreground">
                  <bdi dir="ltr">{r.no}</bdi>
                </span>
              </div>
            </td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">
                  <bdi>{named(r.patient)}</bdi>
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  <CodeLine code={text.paper(r)}>{sar(text.total(r))}</CodeLine>
                </span>
              </div>
            </td>
            <td className={cn(TD, "whitespace-nowrap text-muted-foreground tabular-nums")}>
              <bdi>{text.amount(r) ?? "—"}</bdi>
            </td>
            <td className={cn(TD, "truncate text-muted-foreground")}>
              <bdi>{text.reason(r)}</bdi>
            </td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col items-start gap-0.5">
                <RequestBadge r={r} />
                <span className="max-w-full truncate text-xs text-muted-foreground">{text.status(r)}</span>
              </div>
            </td>
            <td className={cn(TD, "text-end")}>
              <Button data-flow={canReview(r) && r.type === "discount" ? "tr-rq-review" : undefined} variant="outline" size="sm" onClick={() => onOpen(r)}>
                {action(r)}
              </Button>
            </td>
          </tr>
        ))}
      </Table>
      <div data-flow="tr-rq-mlist">
        <MobileList>
          {rows.map((r) => {
            const amount = text.amount(r)
            return (
              <MobileRow
                key={r.id}
                icon={ICON[r.type]}
                title={text.title(r)}
                sub={<bdi>{amount === null ? named(r.patient) : `${named(r.patient)} · ${amount}`}</bdi>}
                badge={<RequestBadge r={r} />}
                onClick={() => onOpen(r)}
                label={`${r.no} · ${action(r)}`}
              />
            )
          })}
        </MobileList>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Treasury > Requests on the real API: every request that waits and the ones decided today, their tiles and Export. Review shows only to a person who may
 * decide that request; everybody else reads it with View. The requests are asked on the invoice page.
 */
export function RequestsTabLive() {
  const t = useTranslations("treasuryChecks.req")
  const tv = useTranslations("treasuryChecks.req.live")
  const ta = useTranslations("treasury.actions")
  const tl = useTranslations("treasury.live")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const { locale } = useLiveText()
  const exported = useExported()
  const wanted = useSearchParams().get("filter")
  const [filter, setFilter] = React.useState<ApiTreasuryRequestFilter>(() => FILTERS.find((f) => f === wanted) ?? "all")
  const { lookups, reloadLookups } = useTreasuryLookups()
  const [treasury, setTreasury] = useLivePicker(lookups)
  const [q, setQ] = React.useState("")
  const [shown, setShown] = React.useState<ApiTreasuryRequest | null>(null)
  const [exporting, setExporting] = React.useState(false)
  usePageTitle({ title: tp("requests"), mobileTitle: true, crumbs: [{ label: tn("treasury"), href: treasuryHome() }] })
  const term = q.trim()
  const { view, phase, more, moreFailed, showMore, reload } = useRequestList(treasury, filter, term)
  const meta = view?.meta ?? null

  const reloadAll = () => {
    reload()
    reloadLookups()
  }

  const exportCsv = () => {
    if (exporting) return
    setExporting(true)
    exportTreasuryRequests({ treasury, filter, q: term }, locale).then(
      (file) => {
        setExporting(false)
        saveBlob(file, `treasury-requests-${riyadhToday()}.csv`)
        exported()
      },
      () => {
        setExporting(false)
        toast.error(tl("exportFailed"), { description: tl("errorText"), retry: exportCsv })
      }
    )
  }

  const { waiting = 0, discounts = 0, cancellations = 0 } = meta?.counts ?? {}
  const label: Record<ApiTreasuryRequestFilter, string> = {
    all: waiting ? t("filter.all", { n: waiting }) : t("filter.allNone"),
    discounts: discounts ? t("filter.discounts", { n: discounts }) : t("filter.discountsNone"),
    cancellations: cancellations ? t("filter.cancellations", { n: cancellations }) : t("filter.cancellationsNone"),
    reprints: t("filter.reprints"),
    done: t("filter.done"),
  }
  return (
    <TreasuryFrameLive
      tabs={lookups?.tabs}
      actions={
        treasuryCan("export") && (
          <Button variant="outline" onClick={exportCsv} loading={exporting}>
            {!exporting && <Icon name="export" size={18} />}
            {ta("export")}
          </Button>
        )
      }
    >
      <ToolbarLive treasuries={lookups?.treasuries ?? []} value={treasury} onChange={setTreasury} />
      {(meta || phase !== "error") && <KpisLive tiles={meta?.tiles ?? null} />}
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div data-flow="tr-rq-filters" className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter.label")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: label[f] }))} />
          </div>
        </div>
        {phase === "error" ? (
          <EmptyState
            icon="receipt-discount"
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
                {moreFailed ? tv("moreFailed") : t("showing", { shown: num(view.rows.length), total: num(view.meta.total) })}
              </span>
              <Button variant="outline" size="sm" className="w-full max-w-full shrink xl:w-auto" onClick={showMore} disabled={view.meta.page >= view.meta.last_page} loading={more}>
                {ta("showMore")}
              </Button>
            </footer>
          </>
        )}
      </Card>
      {shown && <RequestLive key={shown.id} row={shown} onOpenChange={(o) => !o && setShown(null)} onDecided={reloadAll} />}
    </TreasuryFrameLive>
  )
}
