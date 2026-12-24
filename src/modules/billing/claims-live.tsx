"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { getBillingClaimsSummary, listBillingClaims, type ApiClaimFilter, type ApiClaimRow, type ApiClaimsSummary } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { claimAction, claimDetail, claimFilterOf, mayReadInvoice } from "./claims-rules"
import { ExportListDialog } from "./export-live"
import { BillingFrame } from "./frame"
import { invoiceHref } from "./href"
import { usePublishListView } from "./list-view"
import { useMoney } from "./money"
import { ClaimStatusBadge, InitialsAvatar, Latin, ltrRun } from "./parts"

const FILTERS: ApiClaimFilter[] = ["all", "toFix", "ready", "review", "paid"]
const FILTERS_COMPACT: ApiClaimFilter[] = ["all", "toFix", "ready"]

const timeOf = (iso: string) => iso.slice(11, 16)
const named = (o: { name_en: string | null; name_ar: string | null }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar) ?? ""
const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase()

/** The claim number opens its invoice for who may read invoices, at a branch where the Invoices tab is on. */
const mayOpenInvoice = () => isTabEnabled("billing", "invoices") && mayReadInvoice(holdsPermission)

/* ------------------------------------------------------------------ summary */

function Tile({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "destructive" | "success" }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-[10px] bg-muted p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold text-foreground tabular-nums">{value}</span>
      <span className={cn("text-xs", tone === "destructive" ? "text-destructive" : tone === "success" ? "text-success" : "text-muted-foreground")}>{sub}</span>
    </div>
  )
}

/** The four figures of the branch. NPHIES is not connected, and the title names it, so the header says so (D49, D173). */
function SummaryLive({ data, failed, onRetry }: { data: ApiClaimsSummary | null; failed: boolean; onRetry: () => void }) {
  const t = useTranslations("billing.claims")
  const tl = useTranslations("billing.claims.live")
  const tc = useTranslations("common.availability")
  const dates = useDates()
  const money = useMoney()
  const whole = (n: number) => money(n, { whole: true })
  return (
    <section aria-labelledby="bill-claims-summary" data-flow="bl-claims-summary" className="@container/cs flex flex-col gap-4 rounded-xl border bg-card p-4 @3xl/cs:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="bill-claims-summary" className="text-lg font-semibold text-foreground">
          {t("summary")}
        </h2>
        {data && (
          <p className="text-xs text-muted-foreground">{t("summaryText", { month: dates.g.monthLong(`${data.month}-01`).replace(/\s*\d{4}$/, ""), time: timeOf(data.updated_at) })}</p>
        )}
        <p className="text-xs text-muted-foreground">{tc("thirdParty")}</p>
      </header>
      {data ? (
        <div className="grid grid-cols-2 gap-3 @4xl/cs:grid-cols-4">
          <Tile label={t("tile.ready")} value={String(data.ready.count)} sub={whole(data.ready.amount)} />
          {/* No answer yet in the last 90 days: the amount alone, never a made-up average. */}
          <Tile
            label={t("tile.review")}
            value={String(data.review.count)}
            sub={data.review.answer_days === null ? whole(data.review.amount) : t("tile.reviewText", { amount: whole(data.review.amount), days: data.review.answer_days })}
          />
          <Tile label={t("tile.rejected")} value={String(data.rejected.count)} sub={t("tile.rejectedText", { pct: data.rejected.pct === null ? "—" : ltrRun(`${data.rejected.pct}%`) })} tone="destructive" />
          <Tile label={t("tile.paid")} value={whole(data.paid.amount)} sub={t("tile.paidText", { n: data.paid.insurers })} tone="success" />
        </div>
      ) : failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[10px] bg-muted p-3 text-sm text-muted-foreground">
          <span className="flex-1">{tl("summaryFailed")}</span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {tl("retry")}
          </Button>
        </div>
      ) : (
        <div role="status" aria-busy className="grid grid-cols-2 gap-3 @4xl/cs:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[84px] w-full rounded-[10px]" />
          ))}
        </div>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ list */

type View = { rows: ApiClaimRow[]; total: number; page: number; lastPage: number }
type Phase = "loading" | "ready" | "error"

/**
 * Page 1 for a filter and a search (the search waits 250 ms after the last key), then "Show more" appends the next page. A newer request cancels the older
 * one, so a slow answer never overwrites a fresh one.
 */
function useClaimList(filter: ApiClaimFilter, term: string) {
  const [view, setView] = React.useState<View>({ rows: [], total: 0, page: 0, lastPage: 0 })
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
        listBillingClaims({ filter, q: term, page: 1 }, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView({ rows: res.data, total: res.meta.total, page: res.meta.page, lastPage: res.meta.last_page })
            setMore(false)
            setMoreFailed(false)
            setPhase("ready")
          },
          () => {
            if (!c.signal.aborted) setPhase("error")
          }
        )
      },
      term ? 250 : 0
    )
    return () => {
      window.clearTimeout(timer)
      ctl.current?.abort()
      c.abort()
    }
  }, [filter, term, tick])

  const showMore = () => {
    if (more || view.page >= view.lastPage) return
    const c = new AbortController()
    ctl.current = c
    setMore(true)
    setMoreFailed(false)
    listBillingClaims({ filter, q: term, page: view.page + 1 }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => ({ rows: [...v.rows, ...res.data.filter((r) => !v.rows.some((x) => x.id === r.id))], total: res.meta.total, page: res.meta.page, lastPage: res.meta.last_page }))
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

/** The status detail under the badge: reason, sent / paid date, approved amount, held back. */
function useDetail() {
  const t = useTranslations("billing.claims.line")
  const locale = useLocale()
  const dates = useDates()
  const money = useMoney()
  return (c: ApiClaimRow) => {
    const d = claimDetail(c)
    if (!d) return ""
    const insurer = locale === "ar" ? c.insurer.short_ar : c.insurer.short_en
    switch (d.kind) {
      case "reason":
        return (locale === "ar" ? c.reason?.ar || c.reason?.en : c.reason?.en) ?? ""
      case "part":
        return t("part", { amount: money(c.approved_amount ?? 0, { whole: true }) })
      case "needsPreauth":
        return t("needsPreauth", { insurer })
      case "asked":
        return t("asked", { insurer, time: timeOf(d.at) })
      default:
        return t(d.kind, { date: dates.dayMonth(d.at) })
    }
  }
}

/** Under the badge. What an insurer did comes through NPHIES, so it says on hover that the service is not connected (D49). */
function Detail({ c, text }: { c: ApiClaimRow; text: string }) {
  const tc = useTranslations("common.availability")
  if (!text) return null
  return (
    <span className="text-xs text-muted-foreground" title={c.status === "needsPreauth" && !c.preauth_requested_at ? undefined : tc("thirdParty")}>
      {text}
    </span>
  )
}

/** Fix & resend and Ask for approval need NPHIES: visible to who may use them, switched off and labelled (D173). */
function RowAction({ c, compact }: { c: ApiClaimRow; compact?: boolean }) {
  const t = useTranslations("billing.claims")
  const action = claimAction(c, { edit: holdsPermission("billing.claims.edit"), openInvoice: mayOpenInvoice(), compact: !!compact })
  if (action === "fix")
    return (
      <Unavailable reason="thirdParty" align={compact ? "start" : "center"} className={compact ? "items-start" : undefined}>
        <Button data-flow="bl-claim-fix" size="sm" disabled>
          {t("fix")}
        </Button>
      </Unavailable>
    )
  if (action === "ask")
    return (
      <Unavailable reason="thirdParty">
        <Button size="sm" variant="outline" disabled>
          {t("ask")}
        </Button>
      </Unavailable>
    )
  if (action === "view" && c.invoice_no)
    return (
      <Button size="sm" variant="outline" asChild>
        <Link href={invoiceHref(c.invoice_no)}>{t("view")}</Link>
      </Button>
    )
  return null
}

function ClaimsTable({ rows }: { rows: ApiClaimRow[] }) {
  const t = useTranslations("billing.claims")
  const locale = useLocale()
  const money = useMoney()
  const dates = useDates()
  const detail = useDetail()
  const open = mayOpenInvoice()
  const th = "h-10 px-1.5 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/cl:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[160px]" />
          <col />
          <col className="w-[162px]" />
          <col className="w-[116px]" />
          <col className="w-[212px]" />
          <col className="w-[164px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.claim")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.insurer")}</th>
            <th className={th}>{t("col.amount")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const name = named(c.patient, locale)
            const no = (
              <>
                <Latin className="text-foreground">{c.no}</Latin>
                <span className="text-muted-foreground">{dates.dayMonth(c.created_at)}</span>
              </>
            )
            return (
              <tr key={c.id} className={cn("border-t", c.status === "rejected" && "bg-destructive-soft")}>
                <td className={td}>
                  {open && c.invoice_no ? (
                    <Link href={invoiceHref(c.invoice_no)} className="flex flex-col gap-0.5 rounded-sm text-xs outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      {no}
                    </Link>
                  ) : (
                    <span className="flex flex-col gap-0.5 text-xs">{no}</span>
                  )}
                </td>
                <td className={td}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <InitialsAvatar initials={initialsOf(name)} />
                    <span className="truncate text-sm text-foreground">{name}</span>
                  </div>
                </td>
                <td className={cn(td, "truncate text-muted-foreground")}>{named(c.insurer, locale)}</td>
                <td className={cn(td, "whitespace-nowrap tabular-nums")}>{money(c.amount)}</td>
                <td className={td}>
                  <div className="flex flex-col items-start gap-[3px]">
                    <ClaimStatusBadge status={c.status} />
                    <Detail c={c} text={detail(c)} />
                  </div>
                </td>
                <td className={cn(td, "text-end")}>
                  <RowAction c={c} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function ClaimCards({ rows }: { rows: ApiClaimRow[] }) {
  const t = useTranslations("billing.claims")
  const locale = useLocale()
  const money = useMoney()
  const detail = useDetail()
  const open = mayOpenInvoice()
  return (
    <ul className="flex flex-col @4xl/cl:hidden">
      {rows.map((c) => {
        const name = named(c.patient, locale)
        return (
          <li key={c.id} className="flex items-start gap-2.5 border-b py-3 last:border-b-0">
            <InitialsAvatar initials={initialsOf(name)} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-sm text-foreground">{name}</span>
              <span className="text-xs text-muted-foreground">{t("sub", { no: ltrRun(c.no), insurer: named(c.insurer, locale), amount: money(c.amount) })}</span>
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <ClaimStatusBadge status={c.status} />
                <Detail c={c} text={detail(c)} />
              </span>
              {c.status === "rejected" && (
                <div className="pt-1">
                  <RowAction c={c} compact />
                </div>
              )}
            </div>
            {open && c.invoice_no && (
              <Button variant="ghost" size="icon-sm" asChild>
                <Link href={invoiceHref(c.invoice_no)} aria-label={t("open", { no: c.no })}>
                  <Icon name="arrow-right-1" size={24} />
                </Link>
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * The claims of the session branch, rejected and held back first, 25 a step. `?q=` (Invoice > Open claims) and `?filter=` prefill the list and are read
 * again when the address changes.
 */
function ClaimsListLive({ summary }: { summary: ApiClaimsSummary | null }) {
  const t = useTranslations("billing.claims")
  const tl = useTranslations("billing.claims.live")
  const params = useSearchParams()
  const link = `${params.get("filter") ?? ""}|${params.get("q") ?? ""}`
  const [query, setQuery] = React.useState(() => params.get("q") ?? "")
  const [filter, setFilter] = React.useState<ApiClaimFilter>(() => claimFilterOf(params.get("filter")))
  const [seen, setSeen] = React.useState(link)
  if (seen !== link) {
    setSeen(link)
    setQuery(params.get("q") ?? "")
    setFilter(claimFilterOf(params.get("filter")))
  }
  const term = query.trim()
  const { view, phase, more, moreFailed, showMore, reload } = useClaimList(filter, term)
  usePublishListView("claims", { filter, query: term })

  const count = (f: ApiClaimFilter) => (!summary ? "–" : f === "toFix" ? summary.to_fix : f === "ready" ? summary.ready.count : f === "review" ? summary.review.count : 0)
  const label = (f: ApiClaimFilter) => t(`filter.${f}`, { n: count(f) })
  const left = Math.max(0, view.total - view.rows.length)

  return (
    <section aria-labelledby="bill-claims" className="@container/cl flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/cl:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="bill-claims" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
      </header>

      <div data-flow="bl-claim-filters" className="flex flex-col gap-2 @4xl/cl:flex-row @4xl/cl:items-center">
        <Input
          type="search"
          value={query}
          maxLength={100}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/cl:w-70"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="hidden @4xl/cl:ms-auto @4xl/cl:flex *:h-6"
          options={FILTERS.map((f) => ({ value: f, label: label(f) }))}
        />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 @4xl/cl:hidden"
          options={FILTERS_COMPACT.map((f) => ({ value: f, label: label(f) }))}
        />
      </div>

      {phase === "loading" ? (
        <div role="status" aria-busy className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : phase === "error" ? (
        <EmptyState
          icon="shield-tick"
          title={tl("errorTitle")}
          description={tl("errorText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={reload}>
              {tl("retry")}
            </Button>
          }
        />
      ) : view.rows.length === 0 ? (
        <EmptyState
          icon="shield-tick"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            <Button
              variant="outline"
              onClick={() => {
                setQuery("")
                setFilter("all")
              }}
            >
              {t("clear")}
            </Button>
          }
        />
      ) : (
        <>
          <ClaimsTable rows={view.rows} />
          <ClaimCards rows={view.rows} />
          <footer className="flex flex-wrap items-center gap-3">
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {moreFailed ? tl("moreFailed") : tl("showing", { shown: view.rows.length, total: view.total })}
            </span>
            {left > 0 && (
              <Button variant="outline" size="sm" onClick={showMore} disabled={more}>
                {tl("showMore")}
              </Button>
            )}
          </footer>
        </>
      )}
    </section>
  )
}

/**
 * Billing > Claims on the real API, for who holds `billing.claims.view`; anyone else sees the no-access state and no request is sent. Two requests: the
 * figures (tiles, filter counts, the tab's count, Send) and the list. Send claims shows to who holds `billing.claims.submit`, switched off until NPHIES is
 * connected (D173).
 */
export function ClaimsTabLive() {
  const t = useTranslations("billing")
  const tn = useTranslations("shell.nav")
  const allowed = holdsPermission("billing.claims.view")
  const [summary, setSummary] = React.useState<ApiClaimsSummary | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [exporting, setExporting] = React.useState(false)
  usePageTitle({ title: t("claimsTitle"), mobileTitle: true, crumbs: [{ label: tn("billing"), href: "/billing" }] })

  React.useEffect(() => {
    if (!allowed) return
    const ctl = new AbortController()
    getBillingClaimsSummary(ctl.signal).then(
      (res) => {
        if (!ctl.signal.aborted) setSummary(res.data)
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [allowed, attempt])

  return (
    <BillingFrame
      tab="claims"
      claimsCount={summary?.to_fix}
      denied={!allowed}
      actions={
        allowed ? (
          <>
            {holdsPermission("billing.claims.export") && (
              <Button variant="outline" onClick={() => setExporting(true)}>
                <Icon name="export" size={18} />
                {t("actions.export")}
              </Button>
            )}
            {holdsPermission("billing.claims.submit") && (
              <Unavailable reason="thirdParty" className="max-md:flex-1">
                <Button data-flow="bl-send-claims" disabled className="max-md:w-full">
                  <Icon name="send-2" size={18} />
                  {t("actions.sendClaims", { n: summary?.ready.count ?? 0 })}
                </Button>
              </Unavailable>
            )}
          </>
        ) : undefined
      }
    >
      {allowed && (
        <>
          <SummaryLive
            data={summary}
            failed={failed}
            onRetry={() => {
              setFailed(false)
              setAttempt((n) => n + 1)
            }}
          />
          <ClaimsListLive summary={summary} />
        </>
      )}
      {exporting && <ExportListDialog what="claims" onOpenChange={setExporting} />}
    </BillingFrame>
  )
}
