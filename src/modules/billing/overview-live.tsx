"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { ApiError, getBillingCreditNote, getBillingOverview, type ApiAttentionItem, type ApiBillingOverview, type ApiCreditNote, type ApiOverviewContracts, type ApiOverviewPart, type ApiOverviewRenewal } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Icon, type IconName } from "@/components/ds/icon"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { mayReadContracts } from "./contracts-rules"
import { BillingFrame } from "./frame"
import { CONTRACTS_HREF, INVOICES_HREF } from "./href"
import { useMoney } from "./money"
import { Card } from "./overview-card"
import { InitialsTile, ltrRun } from "./parts"
import { draftableKinds } from "./templates-rules"

/* The figures paint first; the chart code and the dialogs load after them. */
const chartHolder = () => <Skeleton className="h-96 w-full rounded-xl" />
const MoneyInLive = dynamic(() => import("./overview-charts-live").then((m) => m.MoneyInLive), { ssr: false, loading: chartHolder })
const PayerMixLive = dynamic(() => import("./overview-charts-live").then((m) => m.PayerMixLive), { ssr: false, loading: chartHolder })
const ExportListDialog = dynamic(() => import("./export-live").then((m) => m.ExportListDialog), { ssr: false })
const ApproveRefundLive = dynamic(() => import("./refund-approval-live").then((m) => m.ApproveRefundLive), { ssr: false })

type Phase = "loading" | "ready" | "error"

/** One request for the page. After a decision, or on a retry, the figures on screen stay until the new ones arrive. */
function useOverview(allowed: boolean) {
  const [data, setData] = React.useState<ApiBillingOverview | null>(null)
  const [phase, setPhase] = React.useState<Phase>("loading")
  const [busy, setBusy] = React.useState(false)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    if (!allowed) return
    const c = new AbortController()
    getBillingOverview(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setData(res.data)
        setPhase("ready")
        setBusy(false)
      },
      () => {
        if (c.signal.aborted) return
        setPhase((p) => (p === "ready" ? p : "error"))
        setBusy(false)
      }
    )
    return () => c.abort()
  }, [allowed, tick])

  const reload = () => {
    setBusy(true)
    setPhase((p) => (p === "error" ? "loading" : p))
    setTick((n) => n + 1)
  }
  return { data, phase, busy, reload }
}

/** The language's side of a two-language text. */
function useSide() {
  const locale = useLocale()
  return (v: { en: string | null; ar: string | null }) => (locale === "ar" ? v.ar || v.en : v.en || v.ar) ?? ""
}

/** A part the server could not read: its own retry, the others stay. */
function PartFailed({ busy, onRetry, className }: { busy: boolean; onRetry: () => void; className?: string }) {
  const t = useTranslations("billing.overview.live")
  return (
    <div role="alert" className={cn("flex min-w-0 flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm text-muted-foreground md:p-5", className)}>
      <span className="min-w-0 flex-1">{t("partFailed")}</span>
      <Button size="sm" variant="outline" onClick={onRetry} disabled={busy}>
        {t("retry")}
      </Button>
    </div>
  )
}

/* ------------------------------------------------------------------ KPIs */

/** Phones: tighter cards (2 × 171 px) so "SAR 24,860" stays on one line, as drawn. */
const KPI = "max-md:gap-3 max-md:p-4 [&>div:nth-child(2)]:whitespace-nowrap max-md:[&>div:nth-child(2)]:text-xl"
const KPI_GRID = "grid grid-cols-2 gap-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none xl:gap-6"

/** Collected today, Unpaid by patients, Claims in review and Contracts to act on; the last three go with their tab and the session's permissions. */
function OverviewKpisLive({ o, failed }: { o: ApiBillingOverview; failed: (part: ApiOverviewPart) => React.ReactNode }) {
  const t = useTranslations("billing.overview.kpi")
  const sar = useMoney()
  const dates = useDates()
  const whole = (n: number) => sar(Math.round(n), { whole: true })
  const { money, claims, contracts } = o
  const pct = money?.vs_last_week_pct ?? null
  return (
    <div className={KPI_GRID}>
      {failed("money")}
      {money && (
        <StatCard
          className={KPI}
          icon="wallet-money"
          tile="accent"
          label={t("collected")}
          value={whole(money.collected_today)}
          // Nothing came in on that day last week: no percent to compare with.
          delta={pct === null ? undefined : <bdi>{ltrRun(`${pct >= 0 ? "+" : ""}${pct}%`)}</bdi>}
          deltaTone={pct !== null && pct < 0 ? "destructive" : "success"}
          caption={pct === null ? undefined : t("vsLastSunday", { day: dates.weekdayLong(o.today) })}
        />
      )}
      {money && isTabEnabled("billing", "invoices") && (
        <StatCard
          className={KPI}
          icon="receipt-2"
          tile="warning"
          label={t("unpaid")}
          value={whole(money.unpaid.amount)}
          delta={t("invoices", { n: money.unpaid.count })}
          deltaTone="warning"
          caption={t("over30", { n: money.unpaid.over_30 })}
        />
      )}
      {failed("claims")}
      {claims && (
        <StatCard
          className={KPI}
          icon="shield-tick"
          tile="info"
          label={t("review")}
          value={whole(claims.review.amount)}
          delta={t("claims", { n: claims.review.count })}
          deltaTone="info"
          // No answer in the last 90 days: never a made-up average.
          caption={claims.review.answer_days === null ? undefined : t("answerIn", { days: claims.review.answer_days })}
        />
      )}
      {contracts && (
        <StatCard
          className={KPI}
          icon="note-2"
          tile={contracts.for_you ? "destructive" : "warning"}
          label={t("contracts")}
          value={String(contracts.to_sign + contracts.ending)}
          delta={contracts.for_you ? t("forYou", { n: contracts.for_you }) : undefined}
          deltaTone="destructive"
          caption={t("toSignEnding", { sign: contracts.to_sign, ending: contracts.ending })}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ needs attention */

const TONE = {
  destructive: "bg-destructive-soft text-destructive",
  warning: "bg-warning-soft text-warning-soft-foreground",
  neutral: "bg-muted text-foreground",
  info: "bg-info-soft text-info-soft-foreground",
} as const

const LOOK: Record<ApiAttentionItem["kind"], { icon: IconName; tone: keyof typeof TONE }> = {
  refund: { icon: "money-send", tone: "warning" },
  rejected: { icon: "danger", tone: "destructive" },
  sign: { icon: "edit-2", tone: "warning" },
  ending: { icon: "timer-1", tone: "warning" },
  unpaid: { icon: "wallet-money", tone: "neutral" },
  them: { icon: "clock", tone: "info" },
}

/** Mid-sentence in English: "Bupa · pre-authorization missing · SAR 920". */
const lowerFirst = (s: string, locale: string) => (locale === "en" && /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s)
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** A button whose page or service is not there yet: on screen, off, and it says so. */
function OffButton({ reason, label, aria }: { reason: "notAvailable" | "thirdParty"; label: string; aria?: string }) {
  return (
    <Unavailable reason={reason} className="w-24 shrink-0">
      <Button size="sm" variant="outline" disabled aria-label={aria} className="w-full">
        {label}
      </Button>
    </Unavailable>
  )
}

/** The title and the text of one item, in the words of the design. */
function useItemText() {
  const t = useTranslations("billing.overview.attention")
  const tr = useTranslations("billing.refundApproval")
  const tk = useTranslations("billing.contract")
  const locale = useLocale()
  const side = useSide()
  const sar = useMoney()
  const dates = useDates()
  const whole = (n: number) => sar(Math.round(n), { whole: true })
  const date = (iso: string) => `${dates.dayMonth(iso)} ${dates.year(iso)}`
  // A partner contract is named by what the partner does, as in the rest of Billing.
  const contract = (i: Extract<ApiAttentionItem, { kind: "sign" | "them" }>) => {
    const role = side(i.party.role)
    if (i.contract === "partner" && role) return tk("kindTitleDetail", { detail: capitalize(role) })
    return tk(`kindTitle.${i.contract === "staff" && i.locum ? "locum" : i.contract}`)
  }
  return (i: ApiAttentionItem): { title: string; text: string } => {
    switch (i.kind) {
      case "refund":
        return {
          title: t("refund", { name: side(i.patient) }),
          text: t("refundText", {
            amount: sar(i.amount),
            to: i.method === null ? "" : i.method === "card" ? tr("backTo.card", { brand: "card" }) : tr(`backTo.${i.method}`),
            name: i.asked_by ?? "—",
            g: "male",
          }),
        }
      case "rejected":
        return { title: t("rejected", { name: side(i.patient) }), text: t("rejectedText", { insurer: side(i.insurer), reason: i.reason ? lowerFirst(side(i.reason), locale) : "—", amount: sar(i.amount, { whole: true }) }) }
      case "sign":
        return { title: t("sign", { name: side(i.party.name) }), text: i.party_signed_on ? t("signText", { kind: contract(i), date: dates.dayMonth(i.party_signed_on) }) : t("signTextNone", { kind: contract(i) }) }
      case "ending":
        return { title: t("ending", { insurer: side(i.insurer), n: i.days_left }), text: t("endingText", { date: date(i.end) }) }
      case "unpaid":
        return { title: t("unpaid", { n: i.count }), text: t("unpaidText", { amount: whole(i.amount), k: i.over_30 }) }
      case "them":
        // The day a contract was sent and the reminder are not stored yet, so the line names the contract only.
        return { title: t("them", { name: side(i.party.name), g: i.contract === "staff" ? "male" : "female" }), text: contract(i) }
    }
  }
}

const itemKey = (i: ApiAttentionItem) => (i.kind === "unpaid" ? "unpaid" : i.kind === "ending" ? `ending-${i.id}` : `${i.kind}-${i.no}`)

/** Needs attention: only what the signed-in role can act on, decided by the server; at most 20 items, the count is of all of them. */
function NeedsAttentionLive({ attention, opening, onReview }: { attention: NonNullable<ApiBillingOverview["attention"]>; opening: string | null; onReview: (no: string) => void }) {
  const t = useTranslations("billing.overview.attention")
  const textOf = useItemText()
  const action = (i: ApiAttentionItem) => {
    switch (i.kind) {
      case "refund":
        return (
          <Button size="sm" variant="outline" disabled={opening !== null} onClick={() => onReview(i.no)}>
            {t("review")}
          </Button>
        )
      case "rejected":
        return <OffButton reason="thirdParty" label={t("fix")} />
      case "sign":
        return <OffButton reason="thirdParty" label={t("signBtn")} />
      case "ending":
        return <OffButton reason="notAvailable" label={t("renew")} />
      case "unpaid":
        return (
          <Button size="sm" variant="outline" asChild>
            <Link href={INVOICES_HREF}>{t("view")}</Link>
          </Button>
        )
      case "them":
        return <OffButton reason="notAvailable" label={t("open")} />
    }
  }
  return (
    <section aria-labelledby="bill-attention" className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5 xl:h-full">
      <header className="flex flex-col gap-1">
        <h2 id="bill-attention" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("text", { n: attention.total })}</p>
      </header>
      {attention.items.length === 0 ? (
        <EmptyState icon="tick-circle" title={t("empty")} description={t("emptyText")} className="py-8" />
      ) : (
        <ul className="flex flex-col">
          {attention.items.map((i) => {
            const { title, text } = textOf(i)
            return (
              <li key={itemKey(i)} className="flex items-center gap-2.5 border-b py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                <span aria-hidden className={cn("inline-flex size-9 shrink-0 items-center justify-center self-start rounded-[10px]", TONE[LOOK[i.kind].tone])}>
                  <Icon name={LOOK[i.kind].icon} size={20} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{title}</span>
                  <span className="text-xs text-muted-foreground">{text}</span>
                </div>
                {action(i)}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ contracts */

/** Where the contracts stand: split bar, then the four counts (ended ones left out). */
function ContractsStatusLive({ c }: { c: ApiOverviewContracts }) {
  const t = useTranslations("billing.overview.glance")
  const parts = [
    { key: "active", n: c.active, color: "bg-success", label: t("active") },
    { key: "toSign", n: c.to_sign, color: "bg-warning", label: t("toSign") },
    { key: "ending", n: c.ending, color: "bg-destructive", label: t("ending", { days: c.ending_days }) },
    { key: "drafts", n: c.drafts, color: "bg-muted-foreground", label: t("drafts") },
  ]
  return (
    <Card
      id="bill-contracts"
      title={t("title")}
      text={t("text", { n: c.total })}
      action={
        <Button variant="outline" size="sm" asChild className="shrink-0">
          <Link href={CONTRACTS_HREF}>{t("all")}</Link>
        </Button>
      }
    >
      <div className={cn("flex h-2 gap-0.5 overflow-hidden rounded-full", c.total === 0 && "bg-muted")} role="img" aria-label={parts.map((p) => `${p.label} ${p.n}`).join(" · ")}>
        {parts
          .filter((p) => p.n > 0)
          .map((p) => (
            <span key={p.key} className={cn("h-full", p.color)} style={{ flexGrow: p.n }} />
          ))}
      </div>
      <ul className="flex flex-col">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2 border-b py-2.5 text-sm text-foreground first:pt-0 last:border-b-0 last:pb-0">
            <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px]", p.color)} />
            <span className="min-w-0 flex-1">{p.label}</span>
            <span className="tabular-nums">{p.n}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

const RENEWALS_SHOWN = 3

/** The next contracts to end. Renew shows inside the ending window for a role that drafts that type; New contract is not on the API yet, so it is off. */
function RenewalsLive({ c }: { c: ApiOverviewContracts }) {
  const t = useTranslations("billing.overview.glance")
  const side = useSide()
  const dates = useDates()
  const mine = draftableKinds(holdsPermission)
  const row = (r: ApiOverviewRenewal) => {
    const soon = r.days_left <= c.ending_days
    const name = side(r.party.name)
    return (
      <li key={r.no} className="flex items-start gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
        <InitialsTile initials={r.party.initials} />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="text-sm text-foreground">{name}</span>
          <span className="text-xs text-muted-foreground">{t("ends", { type: side(r.party.role), date: `${dates.dayMonth(r.end)} ${dates.year(r.end)}` })}</span>
          <StatusBadge tone={soon ? "destructive" : "neutral"} className="mt-0.5">
            {soon ? t("days", { n: r.days_left }) : t("months", { n: Math.round(r.days_left / 30.44) })}
          </StatusBadge>
        </div>
        {soon && mine.includes(r.kind) && <OffButton reason="notAvailable" label={t("renew")} aria={t("renewLabel", { name })} />}
      </li>
    )
  }
  return (
    <Card id="bill-renewals" title={t("renewals")} text={t("renewalsText", { n: RENEWALS_SHOWN })}>
      {c.renewals.length === 0 ? <p className="text-sm text-muted-foreground">{t("none")}</p> : <ul className="flex flex-col">{c.renewals.map(row)}</ul>}
    </Card>
  )
}

/* ------------------------------------------------------------------ page */

function LoadingOverview({ contracts }: { contracts: boolean }) {
  const kpis = 2 + (holdsPermission("billing.claims.view") && isTabEnabled("billing", "claims") ? 1 : 0) + (contracts ? 1 : 0)
  return (
    <div aria-busy="true" className="flex flex-col gap-4 xl:gap-6">
      <div className={KPI_GRID}>
        {Array.from({ length: kpis }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-6">
        <Skeleton className="h-96 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
      <div className={cn("grid gap-4 xl:gap-6", contracts && "xl:grid-cols-3")}>
        {Array.from({ length: contracts ? 3 : 1 }, (_, i) => (
          <Skeleton key={i} className="h-80 rounded-xl" />
        ))}
      </div>
    </div>
  )
}

/** Billing · Overview on the API (BIL-13): one request for the whole page. Export starts on the summary; New contract waits for its page. */
export function OverviewTabLive() {
  const t = useTranslations("billing")
  const tl = useTranslations("billing.overview.live")
  const tn = useTranslations("shell.nav")
  usePageTitle({ title: t("title"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })
  const allowed = holdsPermission("billing.overview.view") && holdsPermission("billing.invoices.view")
  const contractsOn = isTabEnabled("billing", "contracts")
  const mayContracts = contractsOn && mayReadContracts(holdsPermission)
  const { data, phase, busy, reload } = useOverview(allowed)
  const [exporting, setExporting] = React.useState(false)
  const [opening, setOpening] = React.useState<string | null>(null)
  const [reviewing, setReviewing] = React.useState<ApiCreditNote | null>(null)

  const review = (no: string) => {
    if (opening !== null) return
    setOpening(no)
    getBillingCreditNote(no).then(
      (res) => {
        setOpening(null)
        setReviewing(res.data)
      },
      (e: unknown) => {
        setOpening(null)
        if (e instanceof ApiError && e.status === 404) {
          toast.warning(tl("refundGone"))
          reload()
          return
        }
        toast.error(tl("refundFailed"), { description: tl("errorText"), retry: () => review(no) })
      }
    )
  }

  const failed = (part: ApiOverviewPart) => (data?.failed.includes(part) ? <PartFailed key={`failed-${part}`} busy={busy} onRetry={reload} /> : null)
  const contractsPart = data !== null && (data.contracts !== null || data.failed.includes("contracts"))

  return (
    <BillingFrame
      tab="overview"
      denied={!allowed}
      invoicesCount={data?.money?.unpaid_month}
      claimsCount={data?.claims?.to_fix}
      contractsCount={data?.contracts?.to_sign}
      actions={
        <>
          {holdsPermission("billing.invoices.export") && (
            <Button variant="outline" onClick={() => setExporting(true)}>
              <Icon name="export" size={18} />
              {t("actions.export")}
            </Button>
          )}
          {contractsOn && draftableKinds(holdsPermission).length > 0 && (
            <Unavailable reason="notAvailable" className="max-md:flex-1">
              <Button disabled className="max-md:w-full">
                <Icon name="add" size={18} />
                {t("actions.newContract")}
              </Button>
            </Unavailable>
          )}
        </>
      }
    >
      {phase === "error" ? (
        <div role="alert" className="rounded-xl border bg-card">
          <EmptyState
            icon="danger"
            title={tl("errorTitle")}
            description={tl("errorText")}
            className="py-16"
            actions={
              <Button variant="outline" onClick={reload}>
                {tl("retry")}
              </Button>
            }
          />
        </div>
      ) : data === null ? (
        <LoadingOverview contracts={mayContracts} />
      ) : (
        <>
          <OverviewKpisLive o={data} failed={failed} />
          {/* The grid of the design: Money in + Needs attention, then Who paid · Contracts · Renewals. One column below desktop, Needs attention first. */}
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-6">
            <div className="order-2 min-w-0 xl:order-1">
              {data.money && <MoneyInLive money={data.money} today={data.today} />}
              {failed("money")}
            </div>
            <div className="order-1 min-w-0 xl:order-2">
              {data.attention && <NeedsAttentionLive attention={data.attention} opening={opening} onReview={review} />}
              {failed("attention")}
            </div>
          </div>
          <div className={cn("grid gap-4 xl:items-start xl:gap-6", contractsPart && "xl:grid-cols-3")}>
            <div className="min-w-0">
              {data.money && <PayerMixLive month={data.money.month} />}
              {failed("money")}
            </div>
            {data.contracts && (
              <>
                <div className="min-w-0">
                  <ContractsStatusLive c={data.contracts} />
                </div>
                <div className="min-w-0">
                  <RenewalsLive c={data.contracts} />
                </div>
              </>
            )}
            {failed("contracts")}
          </div>
        </>
      )}
      {exporting && <ExportListDialog what="summary" onOpenChange={setExporting} />}
      {reviewing && <ApproveRefundLive cn={reviewing} onOpenChange={(open) => !open && setReviewing(null)} onDecided={reload} onStale={reload} />}
    </BillingFrame>
  )
}
