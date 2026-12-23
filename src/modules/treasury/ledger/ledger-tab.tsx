"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TreasuryFrame, treasuryCan } from "../frame"
import { Card, MobileList, MobileRow, Note, Table, TD } from "../parts"
import { ACCOUNTS, CASH_ACCOUNTS, CHIP_ACCOUNTS, accountOf } from "./accounts"
import { accountLine, accountTitle, amount2, balanceText, defaultPeriod, periodText } from "./format"
import { cashCount, personOf, retryQueue, useAccountLedger, useEntries, usePeriods, useQueue, type LedgerRow } from "./store"
import type { JournalEntry } from "./types"
import { ClosePeriodDialog, EntryDialog, ExportDialog, NewEntryDialog, VerifyDialog } from "./dialogs"

type Filter = "all" | "debit" | "credit" | "manual"
const FIRST = 5
type Dlg = { kind: "export" } | { kind: "new" } | { kind: "entry"; id: string } | { kind: "verify" } | { kind: "close" } | null

/** Bilingual text helpers for the ledger screen. */
export function useLedgerText() {
  const locale = useLocale()
  const ar = locale === "ar"
  const t = useTranslations("treasury.ledger")
  const dates = useDates()
  const name = (id: string) => personOf(id).name[ar ? "ar" : "en"]
  /** Source badge caption: "Auto · Abdullah Al-Qahtani", "Approved · …", "Confirmed · bank ref 88214", "Reverses JE-…". */
  const caption = (e: JournalEntry) => {
    if (e.reversedBy) return t("caption.reversedBy", { id: e.reversedBy })
    if (e.reversalOf) return t("caption.reverses", { id: e.reversalOf })
    if (e.caption) return e.caption[ar ? "ar" : "en"]
    if (e.approvedBy && (e.source.type === "voucher" || e.source.type === "manual")) return t("caption.approved", { name: name(e.approvedBy) })
    return t("caption.auto", { name: name(e.createdBy) })
  }
  /** "21 Jumada I 1448" (main calendar) with "1 Nov 2026" under it. */
  const day = (iso: string) => ({
    main: `${dates.dayMonth(iso)} ${dates.year(iso)}`,
    other: dates.otherDate(iso).replace(/ (AH|هـ)$/, ""),
  })
  return {
    t,
    locale,
    ar,
    dates,
    name,
    caption,
    day,
    l: (en: string, a: string) => (ar ? a : en),
  }
}

/**
 * Treasury · Ledger «دفتر الأستاذ» (v15.1, Figma file 5 › Treasury › Treasury · Ledger). Account chips (+ the account search)
 * and the period; four KPIs for the whole period; the ledger table in date then entry order with the running balance, its
 * source badge and View. The opening row has no action. Export / New journal entry / ⋯ (verify a printed copy, close the
 * month, post waiting entries) on the tab row.
 */
export function LedgerTab() {
  const params = useSearchParams()
  const { t, locale, ar, dates, caption, day } = useLedgerText()
  const [account, setAccount] = React.useState(() => (accountOf(params.get("account") ?? "") ? params.get("account")! : "1101"))
  const periods = usePeriods()
  const [period, setPeriod] = React.useState(() => {
    const p = params.get("period") ?? ""
    return periods.some((x) => x.month === p) ? p : defaultPeriod()
  })
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [extra, setExtra] = React.useState(0)
  const [dlg, setDlg] = React.useState<Dlg>(null)
  const ledger = useAccountLedger(account, period)
  const entries = useEntries()
  const queue = useQueue()
  const p = periodText(period, locale)
  const prev = periodText(periods[Math.max(0, periods.findIndex((x) => x.month === period) - 1)]?.month ?? "2026-10", locale)
  const prevPeriod = periods[periods.findIndex((x) => x.month === period) - 1]
  const current = periods.find((x) => x.month === period)
  const pending = entries.filter((e) => e.status === "pending")

  // Keep the URL in step (/treasury/ledger?account=1101&period=2026-11) without a navigation.
  React.useEffect(() => {
    const next = `?account=${account}&period=${period}`
    if (window.location.search !== next) window.history.replaceState(window.history.state, "", next)
  }, [account, period])
  const pick = (code: string) => (setAccount(code), setExtra(0), setFilter("all"))

  const query = q.trim().toLowerCase()
  const match = (r: LedgerRow) => !query || [r.entry.id, r.entry.source.id ?? "", r.entry.description.en, r.entry.description.ar].some((s) => s.toLowerCase().includes(query))
  const pass = (r: LedgerRow) => filter === "all" || (filter === "debit" && r.debit > 0) || (filter === "credit" && r.credit > 0) || (filter === "manual" && r.entry.source.type === "manual")
  const rows = ledger.rows.filter((r) => match(r) && pass(r))
  const showOpening = filter === "all" && !query
  const shown = Math.min(FIRST + extra, rows.length)
  const list = rows.slice(0, shown)
  const isCash = CASH_ACCOUNTS.includes(account)
  const isMoney = isCash || account === "1111" || account === "1112"

  // Closing: a cash account is compared with the last accepted cash count.
  const count = isCash ? cashCount(account, period) : null
  const diff = count == null ? 0 : Math.round((ledger.closing - count) * 100) / 100
  const closingCap = count == null ? t("kpi.carried") : diff === 0 ? t("kpi.matches") : diff < 0 ? t("kpi.short", { amount: amount2(-diff) }) : t("kpi.over", { amount: amount2(diff) })
  const side = (n: number) => (n >= 0 ? t("side.dr") : t("side.cr"))
  const openingDate = new Date(Date.parse(`${p.from}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

  const sourceBadge = (e: JournalEntry) => <StatusBadge tone="neutral">{t(`source.${e.source.type}`)}</StatusBadge>
  const amountCell = (n: number) => (n ? amount2(n) : "—")
  const balance = (n: number) => (
    <span dir={ar ? "rtl" : undefined} className="whitespace-nowrap tabular-nums">
      {balanceText(n, ar)}
    </span>
  )
  // The month the balance comes from is a Gregorian accounting period ("October" / «أكتوبر»), the allowed exception.
  const prevMonth = dates.g.monthName(prev.from)
  const openingText = {
    title: t("opening"),
    sub: t("openingSub", { month: prevMonth }),
  }
  const openingBadgeSub = prevPeriod?.status === "closed" || !prevPeriod ? t("openingClosed", { month: prevMonth }) : t("openingOpen", { month: prevMonth })

  const accountOptions = ACCOUNTS.filter((a) => a.isPosting && a.active).map((a) => ({ value: a.code, label: accountLine(a.code, locale) }))
  const monthMenu = periods.map((x) => ({
    key: x.month,
    icon: (x.status === "closed" ? "lock" : "calendar") as "lock" | "calendar",
    label: x.status === "closed" ? t("periodClosed", { month: periodText(x.month, locale).month }) : t("periodOpen", { month: periodText(x.month, locale).month }),
    onSelect: () => (setPeriod(x.month), setExtra(0)),
  }))

  const retry = () => {
    const n = retryQueue()
    if (n) toast.success(t("toast.retried", { n }))
    else toast.info(t("toast.retriedNone"))
  }

  return (
    <TreasuryFrame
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
                {
                  key: "verify",
                  flow: "tr-lg-verify",
                  icon: "shield-tick",
                  label: t("actions.verify"),
                  onSelect: () => setDlg({ kind: "verify" }),
                },
                treasuryCan("approve") &&
                  current?.status === "open" && {
                    key: "close",
                    flow: "tr-lg-close",
                    icon: "lock",
                    label: t("actions.close", { month: p.month }),
                    onSelect: () => setDlg({ kind: "close" }),
                  },
              ],
              [
                queue.length > 0 && {
                  key: "retry",
                  icon: "refresh",
                  label: t("actions.retry", { n: queue.length }),
                  onSelect: retry,
                },
              ],
            ]}
          />
          {treasuryCan("export") && (
            <Button data-flow="tr-lg-export" variant="outline" onClick={() => setDlg({ kind: "export" })}>
              <Icon name="export" size={18} />
              {t("actions.export")}
            </Button>
          )}
          {treasuryCan("create") && (
            <Button data-flow="tr-lg-new" onClick={() => setDlg({ kind: "new" })}>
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
            value={CHIP_ACCOUNTS.includes(account) ? account : ""}
            onValueChange={pick}
            aria-label={t("chipsLabel")}
            className="w-max"
            options={CHIP_ACCOUNTS.map((c) => ({
              value: c,
              label: accountLine(c, locale, true),
            }))}
          />
        </div>
        <span className="hidden flex-1 md:block" />
        <div className="flex gap-2">
          <Combobox
            options={accountOptions}
            value={CHIP_ACCOUNTS.includes(account) ? undefined : account}
            onChange={pick}
            placeholder={t("findAccount")}
            searchPlaceholder={t("findAccountSearch")}
            emptyText={t("noAccount")}
            className="h-9 min-w-0 flex-1 md:w-52 md:flex-none"
            aria-label={t("findAccount")}
            flow="tr-lg-find"
          />
          <ActionMenu
            title={t("periodTitle")}
            description={t("periodSub")}
            groups={[monthMenu]}
            trigger={
              <Button data-flow="tr-lg-period" variant="outline" className="shrink-0">
                <Icon name="calendar" size={18} />
                {t("period", { month: p.month })}
              </Button>
            }
          />
        </div>
      </div>

      {/* KPIs: the whole period */}
      <div data-flow="tr-lg-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
        <StatCard
          icon="calendar"
          label={t("kpi.opening")}
          value={amount2(Math.abs(ledger.opening))}
          delta={side(ledger.opening)}
          deltaTone="success"
          caption={t("kpi.openingCap", { date: dates.dayMonth(openingDate) })}
        />
        <StatCard
          icon="money-recive"
          label={t("kpi.debit")}
          value={amount2(ledger.debit)}
          delta={t("kpi.entries", { n: ledger.debits })}
          deltaTone="neutral"
          caption={isMoney ? t("kpi.moneyIn") : t("kpi.debitsCap")}
        />
        <StatCard
          icon="money-send"
          label={t("kpi.credit")}
          value={amount2(ledger.credit)}
          delta={t("kpi.entries", { n: ledger.credits })}
          deltaTone="neutral"
          caption={isMoney ? t("kpi.moneyOut") : t("kpi.creditsCap")}
        />
        <StatCard
          icon="wallet-check"
          label={t("kpi.closing")}
          value={amount2(Math.abs(ledger.closing))}
          delta={side(ledger.closing)}
          deltaTone={diff === 0 ? "success" : "warning"}
          caption={closingCap}
        />
      </div>

      {/* Entries waiting for approval, and documents whose entry couldn't post */}
      {pending.length > 0 && (
        <div data-flow="tr-lg-pending">
        <Note tone="warning" icon="clipboard-text">
          <span className="flex flex-col gap-2">
            <span className="font-medium">{t("pending.title", { n: pending.length })}</span>
            {pending.slice(0, 3).map((e) => (
              <span key={e.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate" dir={ar ? "rtl" : undefined}>
                  {t("pending.row", {
                    id: e.id,
                    desc: e.description[ar ? "ar" : "en"],
                    amount: amount2(e.lines.reduce((n, l) => n + l.debit, 0)),
                  })}
                </span>
                <Button data-flow="tr-lg-review" size="sm" variant="outline" onClick={() => setDlg({ kind: "entry", id: e.id })}>
                  {t("pending.review")}
                </Button>
              </span>
            ))}
          </span>
        </Note>
        </div>
      )}
      {queue.length > 0 && (
        <Note tone="destructive">
          <span className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1">
              <span className="font-medium">{t("queue.title", { n: queue.length })}</span> · {t("queue.text")}
            </span>
            <Button size="sm" variant="outline" onClick={retry}>
              {t("queue.retry")}
            </Button>
          </span>
        </Note>
      )}

      <Card title={t("title", { account: accountTitle(account, locale) })} description={<span dir={ar ? "rtl" : undefined}>{t("sub", { span: p.hSpan })}</span>}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input
            type="search"
            value={q}
            onChange={(e) => (setQ(e.target.value), setExtra(0))}
            placeholder={t("search")}
            aria-label={t("search")}
            startIcon={<Icon name="search-normal-1" size={16} />}
            className="xl:w-64"
          />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented
              size="sm"
              value={filter}
              onValueChange={(v) => (setFilter(v), setExtra(0))}
              aria-label={t("filterLabel")}
              className="*:h-6 max-xl:min-w-max"
              options={[
                { value: "all" as Filter, label: t("filter.all") },
                {
                  value: "debit" as Filter,
                  label: t("filter.debit", { n: ledger.debits }),
                },
                {
                  value: "credit" as Filter,
                  label: t("filter.credit", { n: ledger.credits }),
                },
                {
                  value: "manual" as Filter,
                  label: t("filter.manual", { n: ledger.manual }),
                },
              ]}
            />
          </div>
        </div>
        {!showOpening && rows.length === 0 ? (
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
                    <TwoLines main={openingText.title} sub={openingText.sub} />
                  </td>
                  <td className={cn(TD, "text-muted-foreground")}>—</td>
                  <td className={cn(TD, "text-muted-foreground")}>—</td>
                  <td className={cn(TD, "text-foreground")}>{balance(ledger.opening)}</td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col items-start gap-0.5">
                      <StatusBadge tone="neutral">{t("openingBadge")}</StatusBadge>
                      <span className="max-w-full truncate text-xs text-muted-foreground">{openingBadgeSub}</span>
                    </div>
                  </td>
                  <td className={TD} />
                </tr>
              )}
              {list.map((r) => (
                <tr key={r.entry.id}>
                  <td className={TD}>
                    <DateCell {...day(r.entry.date)} />
                  </td>
                  <td className={TD}>
                    <TwoLines main={r.entry.description[ar ? "ar" : "en"]} sub={<bdi dir="ltr">{`${r.entry.id} · ${r.entry.source.id ?? t("source.manual")}`}</bdi>} />
                  </td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{amountCell(r.debit)}</td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{amountCell(r.credit)}</td>
                  <td className={cn(TD, "text-foreground")}>{balance(r.balance)}</td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col items-start gap-0.5">
                      {sourceBadge(r.entry)}
                      <span className="max-w-full truncate text-xs text-muted-foreground">{caption(r.entry)}</span>
                    </div>
                  </td>
                  <td className={cn(TD, "text-end")}>
                    <Button data-flow="tr-lg-view" variant="outline" size="sm" onClick={() => setDlg({ kind: "entry", id: r.entry.id })}>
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
                  title={openingText.title}
                  sub={`${dates.dayMonth(p.from)} · ${t("openingSub", { month: prevMonth })}`}
                  badge={
                    <span className="flex flex-wrap gap-1.5">
                      <StatusBadge tone="neutral">{t("openingBadge")}</StatusBadge>
                      <StatusBadge tone="neutral">{balance(ledger.opening)}</StatusBadge>
                    </span>
                  }
                />
              )}
              {list.map((r) => (
                <MobileRow
                  key={r.entry.id}
                  icon="document-text"
                  title={r.entry.description[ar ? "ar" : "en"]}
                  sub={
                    <span dir={ar ? "rtl" : undefined}>
                      {`${r.debit ? t("side.dr") : t("side.cr")} ${amount2(r.debit || r.credit)} · ${dates.dayMonth(r.entry.date)} · `}
                      <bdi dir="ltr">{r.entry.id}</bdi>
                    </span>
                  }
                  badge={
                    <span className="flex flex-wrap gap-1.5">
                      {sourceBadge(r.entry)}
                      <StatusBadge tone="neutral">{balance(r.balance)}</StatusBadge>
                    </span>
                  }
                  onClick={() => setDlg({ kind: "entry", id: r.entry.id })}
                  label={`${r.entry.id} · ${t("view")}`}
                  flow="tr-lg-view"
                />
              ))}
            </MobileList>
            {ledger.rows.length === 0 && <p className="text-center text-sm text-muted-foreground">{t("empty", { month: p.month })}</p>}
            {rows.length > 0 && (
              <footer className="flex items-center gap-3">
                <span className="hidden flex-1 text-xs text-muted-foreground xl:block" aria-live="polite">
                  {t("showing", {
                    shown: Math.min(shown + (showOpening ? 1 : 0), rows.length),
                    total: rows.length,
                  })}
                </span>
                <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={() => setExtra((e) => e + 50)} disabled={shown >= rows.length}>
                  {t("showMore")}
                </Button>
              </footer>
            )}
          </>
        )}
      </Card>
      {dlg?.kind === "export" && <ExportDialog open account={account} period={period} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg?.kind === "new" && <NewEntryDialog open onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg?.kind === "entry" && <EntryDialog id={dlg.id} open onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg?.kind === "verify" && <VerifyDialog open onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg?.kind === "close" && <ClosePeriodDialog open period={period} onOpenChange={(o) => !o && setDlg(null)} />}
    </TreasuryFrame>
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
