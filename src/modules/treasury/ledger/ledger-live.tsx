"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import {
  getTreasuryLedger,
  getTreasuryLedgerChart,
  retryTreasuryLedger,
  type ApiTreasuryLedgerChart,
  type ApiTreasuryLedgerFilter,
  type ApiTreasuryLedgerMeta,
  type ApiTreasuryLedgerQuery,
  type ApiTreasuryLedgerRow,
  type ApiTreasuryLedgerSource,
} from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { treasuryCan } from "../frame"
import { riyadhToday, riyals, TreasuryFrameLive, treasuryHome, useTreasuryLookups } from "../live-parts"
import { Card, MobileList, MobileRow, Note, num, Table, TD } from "../parts"
import { amount2, balanceText, periodText } from "./format"
import { useLedgerLiveText } from "./live-text"

/** The dialogs load when one is opened first. */
const ExportLive = dynamic(() => import("./ledger-dialogs-live").then((m) => m.ExportLive), { ssr: false })
const NewEntryLive = dynamic(() => import("./ledger-dialogs-live").then((m) => m.NewEntryLive), { ssr: false })
const EntryLive = dynamic(() => import("./ledger-dialogs-live").then((m) => m.EntryLive), { ssr: false })
const VerifyLive = dynamic(() => import("./ledger-dialogs-live").then((m) => m.VerifyLive), { ssr: false })
const ClosePeriodLive = dynamic(() => import("./ledger-dialogs-live").then((m) => m.ClosePeriodLive), { ssr: false })

type Dlg = { kind: "export" } | { kind: "new" } | { kind: "entry"; id: number; no: string } | { kind: "verify" } | { kind: "close" } | null
/** Accounts whose debits are money in and whose credits are money out. */
const MONEY_ACCOUNTS = ["1101", "1102", "1111", "1112"]
const money = (halalas: number) => amount2(riyals(halalas))
const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/* ------------------------------------------------------------------ data */

type View = { rows: ApiTreasuryLedgerRow[]; meta: ApiTreasuryLedgerMeta; query: ApiTreasuryLedgerQuery }
type Phase = "loading" | "ready" | "error"

/** The first rows of an account in a month (a search waits 250 ms after the last key), then "Show more" adds the next ones. A newer request cancels the older one. */
function useLedger(account: string | null, period: string | null, filter: ApiTreasuryLedgerFilter, search: string) {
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
    const query = { account, period, filter, search }
    const timer = window.setTimeout(
      () => {
        setPhase((p) => (p === "ready" ? p : "loading"))
        getTreasuryLedger(query, null, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView({ rows: res.data, meta: res.meta, query })
            setMore(false)
            setMoreFailed(false)
            setPhase("ready")
          },
          () => {
            if (!c.signal.aborted) setPhase("error")
          }
        )
      },
      search ? 250 : 0
    )
    return () => {
      window.clearTimeout(timer)
      ctl.current?.abort()
      c.abort()
    }
  }, [account, period, filter, search, tick])

  const showMore = () => {
    if (!view || more || view.meta.next === null) return
    const c = new AbortController()
    ctl.current = c
    setMore(true)
    setMoreFailed(false)
    getTreasuryLedger({ ...view.query, account: view.meta.account, period: view.meta.period }, view.meta.next, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => (v ? { ...v, rows: [...v.rows, ...res.data.filter((r) => !v.rows.some((x) => x.id === r.id))], meta: res.meta } : v))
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

function useChart() {
  const [chart, setChart] = React.useState<ApiTreasuryLedgerChart | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getTreasuryLedgerChart(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setChart(res.data)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [tick])
  return { chart, chartFailed: failed && !chart, reloadChart: () => setTick((n) => n + 1) }
}

/* ------------------------------------------------------------------ page */

/**
 * Treasury > Ledger on the real API: an account in a month, its four figures, the entries with the running balance, what waits for approval and what
 * could not post. Without an account or a month in the address the server picks the main treasury and the last full month.
 */
export function LedgerTabLive() {
  const params = useSearchParams()
  const { chart, chartFailed, reloadChart } = useChart()
  const { t, locale, ar, dates, caption, day, desc, accountLine, accountTitle } = useLedgerLiveText(chart)
  const tl = useTranslations("treasury.live")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const [wantedAccount, setAccount] = React.useState(() => params.get("account"))
  const [wantedPeriod, setPeriod] = React.useState(() => params.get("period"))
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<ApiTreasuryLedgerFilter>("all")
  const [dlg, setDlg] = React.useState<Dlg>(null)
  const [retrying, setRetrying] = React.useState(false)
  const { lookups, reloadLookups } = useTreasuryLookups()
  const { view, phase, more, moreFailed, showMore, reload } = useLedger(wantedAccount, wantedPeriod, filter, q.trim())
  usePageTitle({ title: tp("ledger"), mobileTitle: true, crumbs: [{ label: tn("treasury"), href: treasuryHome() }] })

  const meta = view?.meta ?? null
  const figures = meta?.figures ?? null
  const months = meta?.months ?? []
  const pending = meta?.pending
  const waiting = meta?.needs_posting ?? 0
  /** What is picked, or what the server showed when the address named an account or a month it does not have. */
  const account = (chart?.accounts.some((a) => a.code === wantedAccount) ? wantedAccount : meta?.account) ?? ""
  const period = (months.some((m) => m.month === wantedPeriod) ? wantedPeriod : meta?.period) ?? riyadhToday().slice(0, 7)

  // Keep the URL in step (/treasury/ledger?account=1101&period=2026-11) without a navigation.
  React.useEffect(() => {
    if (!account || !meta) return
    const next = `?account=${account}&period=${period}`
    if (window.location.search !== next) window.history.replaceState(window.history.state, "", next)
  }, [account, period, meta])

  const reloadAll = () => {
    reload()
    reloadLookups()
    if (!chart) reloadChart()
  }
  const pick = (code: string) => {
    setAccount(code)
    setFilter("all")
  }

  /** The rows on screen: they follow the answer, not the pick that is still loading. */
  const shownMonth = meta?.period ?? period
  const at = months.findIndex((m) => m.month === shownMonth)
  const from = periodText(shownMonth, locale).from
  const p = { from, month: periodText(shownMonth, locale).month, openingDate: dayBefore(from), prevMonth: dates.g.monthName(dayBefore(from)) }
  const openingBadgeSub = months[at - 1]?.status === "open" ? t("openingOpen", { month: p.prevMonth }) : t("openingClosed", { month: p.prevMonth })
  const showOpening = view !== null && view.query.filter === "all" && !view.query.search
  const open = months.find((m) => m.month === period)?.status === "open"

  const isMoney = MONEY_ACCOUNTS.includes(meta?.account ?? "")
  const count = figures?.cash_count ?? null
  const diff = !figures || count === null ? 0 : figures.closing - count
  const closingCap = count === null ? t("kpi.carried") : diff === 0 ? t("kpi.matches") : diff < 0 ? t("kpi.short", { amount: money(-diff) }) : t("kpi.over", { amount: money(diff) })
  const side = (n: number) => (n >= 0 ? t("side.dr") : t("side.cr"))

  const sourceBadge = (s: ApiTreasuryLedgerSource) => <StatusBadge tone="neutral">{t(`source.${s}`)}</StatusBadge>
  const amountCell = (n: number) => (n ? money(n) : "—")
  const balance = (n: number) => (
    <span dir={ar ? "rtl" : undefined} className="whitespace-nowrap tabular-nums">
      {balanceText(riyals(n), ar)}
    </span>
  )

  const active = (chart?.accounts ?? []).filter((a) => a.active)
  const chips = active.filter((a) => a.chip).map((a) => a.code)
  const accountOptions = active.map((a) => ({ value: a.code, label: accountLine(a.code) }))
  const monthMenu = months.map((x) => ({
    key: x.month,
    icon: (x.status === "closed" ? "lock" : "calendar") as "lock" | "calendar",
    label: x.status === "closed" ? t("periodClosed", { month: periodText(x.month, locale).month }) : t("periodOpen", { month: periodText(x.month, locale).month }),
    onSelect: () => setPeriod(x.month),
  }))

  const retry = () => {
    if (retrying) return
    setRetrying(true)
    retryTreasuryLedger().then(
      ({ data }) => {
        setRetrying(false)
        const n = data.posted + data.queued
        if (n) toast.success(t("toast.retried", { n }))
        else toast.info(t("toast.retriedNone"))
        reloadAll()
      },
      () => {
        setRetrying(false)
        toast.error(t("live.retryFailed"), { description: tl("errorText"), retry })
      }
    )
  }
  const close = (o: boolean) => !o && setDlg(null)

  return (
    <TreasuryFrameLive
      tabs={lookups?.tabs}
      actions={
        <>
          <ActionMenu
            title={t("actions.moreTitle")}
            trigger={
              <Button data-flow="tr-lg-more" variant="outline" size="icon" aria-label={t("actions.more")}>
                <Icon name="more" size={18} />
              </Button>
            }
            groups={[
              [
                { key: "verify", icon: "shield-tick", label: t("actions.verify"), onSelect: () => setDlg({ kind: "verify" }) },
                open && holdsPermission("treasury.ledger.approve") && { key: "close", icon: "lock", label: t("actions.close", { month: periodText(period, locale).month }), onSelect: () => setDlg({ kind: "close" }) },
              ],
              [waiting > 0 && treasuryCan("edit") && { key: "retry", icon: "refresh", label: t("actions.retry", { n: waiting }), onSelect: retry }],
            ]}
          />
          {treasuryCan("export") && (
            <Button data-flow="tr-lg-export" variant="outline" onClick={() => setDlg({ kind: "export" })} disabled={!chart || !meta}>
              <Icon name="export" size={18} />
              {t("actions.export")}
            </Button>
          )}
          {treasuryCan("create") && (
            <Button data-flow="tr-lg-new" onClick={() => setDlg({ kind: "new" })} disabled={!chart}>
              <Icon name="add" size={18} />
              {t("actions.newEntry")}
            </Button>
          )}
        </>
      }
    >
      {/* Account chips + search, and the period */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div data-flow="tr-lg-accounts" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
          <Segmented
            size="sm"
            value={chips.includes(account) ? account : ""}
            onValueChange={pick}
            aria-label={t("chipsLabel")}
            className="w-max"
            options={chips.map((c) => ({
              value: c,
              label: accountLine(c, true),
            }))}
          />
        </div>
        <span className="hidden flex-1 md:block" />
        <div className="flex gap-2">
          <Combobox
            options={accountOptions}
            value={!account || chips.includes(account) ? undefined : account}
            onChange={pick}
            placeholder={t("findAccount")}
            searchPlaceholder={t("findAccountSearch")}
            emptyText={t("noAccount")}
            className="h-9 min-w-0 flex-1 md:w-52 md:flex-none"
            aria-label={t("findAccount")}
          />
          <ActionMenu
            title={t("periodTitle")}
            description={t("periodSub")}
            groups={[monthMenu]}
            trigger={
              <Button data-flow="tr-lg-period" variant="outline" className="shrink-0">
                <Icon name="calendar" size={18} />
                {t("period", { month: periodText(period, locale).month })}
              </Button>
            }
          />
        </div>
      </div>

      {/* KPIs: the whole period */}
      {(figures || phase !== "error") && (
      <div data-flow="tr-lg-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
        {!figures ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[166px] w-full rounded-xl" />)
        ) : (
        <>
        <StatCard
          icon="calendar"
          label={t("kpi.opening")}
          value={money(Math.abs(figures.opening))}
          delta={side(figures.opening)}
          deltaTone="success"
          caption={t("kpi.openingCap", { date: dates.dayMonth(p.openingDate) })}
        />
        <StatCard
          icon="money-recive"
          label={t("kpi.debit")}
          value={money(figures.debit)}
          delta={t("kpi.entries", { n: figures.debits })}
          deltaTone="neutral"
          caption={isMoney ? t("kpi.moneyIn") : t("kpi.debitsCap")}
        />
        <StatCard
          icon="money-send"
          label={t("kpi.credit")}
          value={money(figures.credit)}
          delta={t("kpi.entries", { n: figures.credits })}
          deltaTone="neutral"
          caption={isMoney ? t("kpi.moneyOut") : t("kpi.creditsCap")}
        />
        <StatCard
          icon="wallet-check"
          label={t("kpi.closing")}
          value={money(Math.abs(figures.closing))}
          delta={side(figures.closing)}
          deltaTone={diff === 0 ? "success" : "warning"}
          caption={closingCap}
        />
        </>
        )}
      </div>
      )}

      {/* Entries waiting for approval, and documents whose entry couldn't post */}
      {pending && pending.count > 0 && (
        <div data-flow="tr-lg-pending">
        <Note tone="warning" icon="clipboard-text">
          <span className="flex flex-col gap-2">
            <span className="font-medium">{t("pending.title", { n: pending.count })}</span>
            {pending.rows.map((e) => (
              <span key={e.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate" dir={ar ? "rtl" : undefined}>
                  {t("pending.row", {
                    id: e.no,
                    desc: desc(e),
                    amount: money(e.amount),
                  })}
                </span>
                <Button size="sm" variant="outline" onClick={() => setDlg({ kind: "entry", id: e.id, no: e.no })}>
                  {t("pending.review")}
                </Button>
              </span>
            ))}
          </span>
        </Note>
        </div>
      )}
      {waiting > 0 && (
        <Note tone="destructive">
          <span className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1">
              <span className="font-medium">{t("queue.title", { n: waiting })}</span> · {t("queue.text")}
            </span>
            {treasuryCan("edit") && (
              <Button size="sm" variant="outline" onClick={retry} loading={retrying}>
                {t("queue.retry")}
              </Button>
            )}
          </span>
        </Note>
      )}

      <Card title={t("title", { account: account ? accountTitle(account) : "—" })} description={<span dir={ar ? "rtl" : undefined}>{t("sub", { span: periodText(period, locale).hSpan })}</span>}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input
            type="search"
            value={q}
            maxLength={40}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
            startIcon={<Icon name="search-normal-1" size={16} />}
            className="xl:w-64"
          />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented
              size="sm"
              value={filter}
              onValueChange={setFilter}
              aria-label={t("filterLabel")}
              className="*:h-6 max-xl:min-w-max"
              options={[
                { value: "all" as ApiTreasuryLedgerFilter, label: t("filter.all") },
                {
                  value: "debit" as ApiTreasuryLedgerFilter,
                  label: t("filter.debit", { n: figures?.debits ?? 0 }),
                },
                {
                  value: "credit" as ApiTreasuryLedgerFilter,
                  label: t("filter.credit", { n: figures?.credits ?? 0 }),
                },
                {
                  value: "manual" as ApiTreasuryLedgerFilter,
                  label: t("filter.manual", { n: figures?.manual ?? 0 }),
                },
              ]}
            />
          </div>
        </div>
        {phase === "error" || chartFailed ? (
          <EmptyState
            icon="document-text"
            title={t("live.errorTitle")}
            description={tl("errorText")}
            className="py-12"
            actions={
              <Button variant="outline" onClick={reloadAll}>
                {tl("retry")}
              </Button>
            }
          />
        ) : !view || !figures || phase === "loading" ? (
          <div role="status" aria-busy className="flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : !showOpening && view.rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("noMatch")}</p>
        ) : (
          <>
            <Table
              head={[
                t("col.date"),
                t("col.desc"),
                t("col.debit"),
                t("col.credit"),
                t("col.balance"),
                t("col.source"),
                <span key="a" className="sr-only">
                  {t("col.action")}
                </span>,
              ]}
              cols={["w-[16%]", undefined, "w-[9%]", "w-[9%]", "w-[11%]", "w-[17%]", "w-[88px]"]}
            >
              {showOpening && (
                <tr>
                  <td className={TD}>
                    <DateCell {...day(p.from)} />
                  </td>
                  <td className={TD}>
                    <TwoLines main={t("opening")} sub={t("openingSub", { month: p.prevMonth })} />
                  </td>
                  <td className={cn(TD, "text-muted-foreground")}>—</td>
                  <td className={cn(TD, "text-muted-foreground")}>—</td>
                  <td className={cn(TD, "text-foreground")}>{balance(figures.opening)}</td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col items-start gap-0.5">
                      <StatusBadge tone="neutral">{t("openingBadge")}</StatusBadge>
                      <span className="max-w-full truncate text-xs text-muted-foreground">{openingBadgeSub}</span>
                    </div>
                  </td>
                  <td className={TD} />
                </tr>
              )}
              {view.rows.map((r) => (
                <tr key={r.id}>
                  <td className={TD}>
                    <DateCell {...day(r.date)} />
                  </td>
                  <td className={TD}>
                    <TwoLines main={desc(r)} sub={<bdi dir="ltr">{`${r.no} · ${r.ref ?? t("source.manual")}`}</bdi>} />
                  </td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{amountCell(r.debit)}</td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{amountCell(r.credit)}</td>
                  <td className={cn(TD, "text-foreground")}>{balance(r.balance)}</td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col items-start gap-0.5">
                      {sourceBadge(r.source)}
                      <span className="max-w-full truncate text-xs text-muted-foreground">{caption(r)}</span>
                    </div>
                  </td>
                  <td className={cn(TD, "text-end")}>
                    <Button variant="outline" size="sm" onClick={() => setDlg({ kind: "entry", id: r.id, no: r.no })}>
                      {t("view")}
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <MobileList>
              {showOpening && (
                <MobileRow
                  icon="document-text"
                  title={t("opening")}
                  sub={`${dates.dayMonth(p.from)} · ${t("openingSub", { month: p.prevMonth })}`}
                  badge={
                    <span className="flex flex-wrap gap-1.5">
                      <StatusBadge tone="neutral">{t("openingBadge")}</StatusBadge>
                      <StatusBadge tone="neutral">{balance(figures.opening)}</StatusBadge>
                    </span>
                  }
                />
              )}
              {view.rows.map((r) => (
                <MobileRow
                  key={r.id}
                  icon="document-text"
                  title={desc(r)}
                  sub={
                    <span dir={ar ? "rtl" : undefined}>
                      {`${r.debit ? t("side.dr") : t("side.cr")} ${money(r.debit || r.credit)} · ${dates.dayMonth(r.date)} · `}
                      <bdi dir="ltr">{r.no}</bdi>
                    </span>
                  }
                  badge={
                    <span className="flex flex-wrap gap-1.5">
                      {sourceBadge(r.source)}
                      <StatusBadge tone="neutral">{balance(r.balance)}</StatusBadge>
                    </span>
                  }
                  onClick={() => setDlg({ kind: "entry", id: r.id, no: r.no })}
                  label={`${r.no} · ${t("view")}`}
                />
              ))}
            </MobileList>
            {figures.entries === 0 && <p className="text-center text-sm text-muted-foreground">{t("empty", { month: p.month })}</p>}
            {view.meta.total > 0 && (
              <footer className="flex items-center gap-3">
                <span className={cn("flex-1 text-xs text-muted-foreground xl:block", !moreFailed && "hidden")} aria-live="polite">
                  {moreFailed ? t("live.moreFailed") : t("showing", { shown: num(Math.min(view.rows.length + (showOpening ? 1 : 0), view.meta.total)), total: num(view.meta.total) })}
                </span>
                <Button variant="outline" size="sm" className="w-full max-w-full shrink xl:w-auto" onClick={showMore} disabled={view.meta.next === null} loading={more}>
                  {t("showMore")}
                </Button>
              </footer>
            )}
          </>
        )}
      </Card>
      {dlg?.kind === "export" && chart && meta && <ExportLive chart={chart} account={account} period={period} months={months} onOpenChange={close} />}
      {dlg?.kind === "new" && chart && <NewEntryLive chart={chart} onOpenChange={close} onSaved={reloadAll} />}
      {dlg?.kind === "entry" && <EntryLive id={dlg.id} no={dlg.no} chart={chart} onOpenChange={close} onChanged={reloadAll} />}
      {dlg?.kind === "verify" && <VerifyLive chart={chart} onOpenChange={close} />}
      {dlg?.kind === "close" && <ClosePeriodLive period={period} onOpenChange={close} onClosed={reloadAll} />}
    </TreasuryFrameLive>
  )
}

function DateCell({ main, other }: { main: string; other: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-sm text-foreground">{main}</span>
      <span className="truncate text-xs text-muted-foreground">{other}</span>
    </div>
  )
}
function TwoLines({ main, sub }: { main: React.ReactNode; sub: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-sm text-foreground">{main}</span>
      <span className="truncate text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}
