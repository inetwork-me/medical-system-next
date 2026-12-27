"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import {
  exportTreasuryInvoices,
  getTreasuryOverview,
  listTreasuryInvoices,
  listTreasuryVouchers,
  type ApiTreasuryApprover,
  type ApiTreasuryDrawer,
  type ApiTreasuryInvoice,
  type ApiTreasuryInvoiceFilter,
  type ApiTreasuryInvoiceList,
  type ApiTreasuryInvoiceState,
  type ApiTreasuryOverview,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Link } from "@/i18n/navigation"
import { Unavailable } from "@/components/auth/parts"
import { Icon, type IconName } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { useSessionUser } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { DEPOSITS_HREF, REQUESTS_HREF, SHIFTS_HREF, treasuryCan, VOUCHERS_HREF } from "./frame"
import { clock, riyadhToday, riyals, ToolbarLive, TreasuryFrameLive, useLivePicker, useLiveText, useTreasuryLookups } from "./live-parts"
import { Card, MobileList, MobileRow, num, Table, TD, useExported } from "./parts"

/** The dialog loads when it is opened first. */
const NewVoucherLive = dynamic(() => import("./voucher-dialogs-live").then((m) => m.NewVoucherLive), { ssr: false })

const GRID = "grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6"
const amountOf = (halalas: number) => num(riyals(Math.abs(halalas)))

type Phase = "loading" | "ready" | "error"

/* ------------------------------------------------------------------ data */

/** The tiles, the treasuries and the methods of the picked treasury. A newer request cancels the older one. */
function useFigures(treasury: number | null) {
  const [data, setData] = React.useState<ApiTreasuryOverview | null>(null)
  const [phase, setPhase] = React.useState<Phase>("loading")
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getTreasuryOverview(treasury, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setData(res.data)
        setPhase("ready")
      },
      () => {
        if (!c.signal.aborted) setPhase("error")
      }
    )
    return () => c.abort()
  }, [treasury, tick])
  return {
    data,
    phase,
    reload: () => {
      setPhase((p) => (p === "error" ? "loading" : p))
      setTick((n) => n + 1)
    },
  }
}

/** Today's invoices of a treasury, a filter and a search (the search waits 250 ms after the last key). */
function useInvoices(on: boolean, treasury: number | null, filter: ApiTreasuryInvoiceFilter, q: string) {
  const [view, setView] = React.useState<ApiTreasuryInvoiceList | null>(null)
  const [phase, setPhase] = React.useState<Phase>("loading")
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (!on) return
    const c = new AbortController()
    const timer = window.setTimeout(
      () => {
        setPhase((p) => (p === "ready" ? p : "loading"))
        listTreasuryInvoices({ treasury, filter, q }, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView(res)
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
      c.abort()
    }
  }, [on, treasury, filter, q, tick])
  return { view, phase, reload: () => setTick((n) => n + 1) }
}

/* ------------------------------------------------------------------ tiles */

/** Today against the same weekday of last week, in words; nothing when nothing was collected then. */
function useChange(change: number | null) {
  const t = useTranslations("treasury.live.overview")
  const dates = useDates()
  if (change === null) return null
  const today = riyadhToday()
  const n = Math.abs(change)
  const down = change < 0
  return {
    down,
    delta: t(down ? "downBy" : "upBy", { n }),
    caption: t("vsLast", { day: dates.weekdayShort(today) }),
    line: t(down ? "down" : "up", { n, day: dates.weekdayLong(today) }),
  }
}

function MoneyRow({ data }: { data: ApiTreasuryOverview }) {
  const t = useTranslations("treasury.kpi")
  const { sar } = useLiveText()
  const change = useChange(data.collected.change)
  const { cash, collected, paid_out: out, discounts: disc } = data
  return (
    <div className={GRID}>
      {cash && <StatCard icon="strongbox" tile="accent" label={t("cash")} value={sar(cash.amount)} delta={t("cashOpen", { n: cash.open })} deltaTone="neutral" caption={t("cashSub")} />}
      <StatCard icon="money-recive" tile="success" label={t("collected")} value={sar(collected.amount)} delta={change?.delta} deltaTone={change?.down ? "warning" : "success"} caption={change?.caption} />
      {out && <StatCard icon="money-send" tile="accent" label={t("paidOut")} value={sar(out.amount)} delta={t("vouchersN", { n: out.count })} deltaTone="neutral" caption={t("pettyCash")} />}
      {disc && (
        <StatCard icon="receipt-discount" tile="warning" label={t("discounts")} value={sar(disc.amount)} delta={t("invoicesN", { n: disc.invoices })} deltaTone="warning" caption={t("waitingN", { n: disc.waiting })} />
      )}
    </div>
  )
}

/** "Counter 2" / "Main". */
function useShort() {
  const t = useTranslations("treasury")
  const { named } = useLiveText()
  return (x: Pick<ApiTreasuryDrawer, "kind" | "name_en" | "name_ar">) => (x.kind === "main" ? t("mainShort") : named(x))
}

/** "Waiting for you" as four tiles (desktop). */
function WaitingTiles({ data }: { data: ApiTreasuryOverview }) {
  const t = useTranslations("treasury.kpi")
  const { sar, named, time12 } = useLiveText()
  const short = useShort()
  const { handovers: h, requests: r, vouchers: v, deposit } = data
  const due = deposit?.due ?? null
  return (
    <div className={GRID}>
      {h && (
        <StatCard
          icon="empty-wallet-time"
          tile="warning"
          label={t("handovers")}
          value={num(h.count)}
          delta={h.treasury ? (h.difference < 0 ? t("short", { amount: amountOf(h.difference) }) : h.difference > 0 ? t("over", { amount: amountOf(h.difference) }) : t("allMatch")) : undefined}
          deltaTone={h.difference < 0 ? "warning" : "neutral"}
          caption={h.treasury ? short(h.treasury) : undefined}
        />
      )}
      {r && <StatCard icon="receipt-minus" tile="accent" label={t("requests")} value={num(r.waiting)} delta={t("discountsN", { n: r.discounts })} deltaTone="info" caption={t("cancellationsN", { n: r.cancellations })} />}
      {v && (
        <StatCard icon="clipboard-tick" tile="accent" label={t("vouchers")} value={num(v.count)} delta={v.count ? sar(v.amount) : undefined} deltaTone="neutral" caption={v.count ? t("oldest", { n: v.oldest_hours ?? 0 }) : undefined} />
      )}
      {deposit && (
        <StatCard
          icon="bank"
          tile="accent"
          label={t("deposit")}
          value={sar(due?.amount ?? 0)}
          delta={due ? t("by", { time: time12(clock(due.due_at)) }) : deposit.recorded ? t("recorded") : t("noDeposit")}
          deltaTone={due ? "warning" : deposit.recorded ? "success" : "neutral"}
          caption={due?.bank ? named(due.bank) : undefined}
        />
      )}
    </div>
  )
}

type WaitItem = { key: string; icon: IconName; title: string; sub: string; badge: React.ReactNode; href: string }
/** "Waiting for you" as one list card (tablet and mobile). */
function WaitingList({ data }: { data: ApiTreasuryOverview }) {
  const t = useTranslations("treasury.waiting")
  const tk = useTranslations("treasury.kpi")
  const { sar, named, time12 } = useLiveText()
  const short = useShort()
  const { handovers: h, requests: r, vouchers: v, deposit } = data
  const items: WaitItem[] = []
  const count = (n: number, tone: StatusTone = "neutral") => <StatusBadge tone={tone}>{num(n)}</StatusBadge>
  if (h)
    items.push({
      key: "handovers",
      icon: "strongbox",
      title: tk("handovers"),
      sub: h.treasury
        ? h.difference < 0
          ? t("handoversSub", { name: short(h.treasury), amount: amountOf(h.difference) })
          : h.difference > 0
            ? `${short(h.treasury)} · ${tk("over", { amount: amountOf(h.difference) })}`
            : tk("allMatch")
        : t("handoversNone"),
      badge: count(h.count, h.count ? "warning" : "neutral"),
      href: `${SHIFTS_HREF}?filter=review`,
    })
  if (r)
    items.push({
      key: "requests",
      icon: "receipt-text",
      title: tk("requests"),
      sub: t("requestsSub", { d: tk("discountsN", { n: r.discounts }), c: tk("cancellationsN", { n: r.cancellations }) }),
      badge: count(r.waiting, "info"),
      href: REQUESTS_HREF,
    })
  if (v)
    items.push({
      key: "vouchers",
      icon: "receipt-text",
      title: tk("vouchers"),
      sub: v.count ? t("vouchersSub", { amount: sar(v.amount), n: v.oldest_hours ?? 0 }) : t("handoversNone"),
      badge: count(v.count),
      href: `${VOUCHERS_HREF}?filter=toApprove`,
    })
  if (deposit) {
    const due = deposit.due
    items.push({
      key: "deposit",
      icon: "strongbox",
      title: tk("deposit"),
      sub: due ? (due.bank ? t("depositSub", { amount: sar(due.amount), bank: named(due.bank) }) : sar(due.amount)) : tk("noDeposit"),
      badge: due ? <StatusBadge tone="warning">{tk("by", { time: time12(clock(due.due_at)) })}</StatusBadge> : deposit.recorded ? <StatusBadge tone="success">{tk("recorded")}</StatusBadge> : null,
      href: DEPOSITS_HREF,
    })
  }
  if (items.length === 0) return null
  return (
    <Card title={t("title")} description={t("sub")}>
      <ul className="flex flex-col">
        {items.map((it) => (
          <MobileRow key={it.key} icon={it.icon} title={it.title} sub={it.sub} badge={it.badge} href={it.href} label={it.title} />
        ))}
      </ul>
      {r && (
        <Button variant="outline" className="w-full" asChild>
          <Link href={REQUESTS_HREF}>{t("openRequests")}</Link>
        </Button>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ treasuries + methods */

/** The words of a treasury's row: who holds it, what its shift does and the small line under the status. */
function useDrawerText() {
  const t = useTranslations("treasury.drawers")
  const ts = useTranslations("treasury.shiftStatus")
  const { sar, who, time12 } = useLiveText()
  return (x: ApiTreasuryDrawer) => {
    const s = x.shift
    if (!s) return { who: t("noShift"), tone: "neutral" as StatusTone, status: t("closedState"), sub: "", mobileSub: t("noShift"), mobileBadge: t("closedState") }
    const name = who(s.cashier)
    const open = s.status === "open" || s.status === "returned"
    const diff = s.difference ?? 0
    const closed = t("closed", { name, time: s.handed_over_at ? clock(s.handed_over_at) : "" })
    const status = open ? ts("open") : s.status === "handed_over" ? ts("handedOver") : ts("accepted")
    return {
      who: x.kind === "main" ? t("treasurer", { name }) : open ? t("since", { name, time: clock(s.opened_at) }) : closed,
      tone: (open ? "success" : s.status === "handed_over" ? "warning" : "neutral") as StatusTone,
      status,
      sub: open
        ? x.deposit_due_at
          ? t("depositDue", { time: time12(clock(x.deposit_due_at)).replace(":00", "") })
          : s.last_sale_at
            ? t("last", { time: clock(s.last_sale_at) })
            : ""
        : diff < 0
          ? t("short", { amount: amountOf(diff) })
          : diff > 0
            ? t("over", { amount: amountOf(diff) })
            : "",
      mobileSub: open ? t("rowSub", { name, amount: sar(x.expected) }) : closed,
      mobileBadge: s.status === "handed_over" && diff < 0 ? t("toReviewShort", { amount: amountOf(diff) }) : status,
    }
  }
}

function Drawers({ rows, total }: { rows: ApiTreasuryDrawer[]; total: number }) {
  const t = useTranslations("treasury.drawers")
  const { b, money, named } = useLiveText()
  const branch = b(useSessionUser().branch)
  const text = useDrawerText()
  return (
    <Card title={t("title")} description={t("sub", { branch })} className="h-full">
      <Table head={[t("treasury"), t("expected"), t("status")]} cols={[undefined, "w-[24%]", "w-[26%]"]}>
        {rows.map((r) => {
          const x = text(r)
          return (
            <tr key={r.id}>
              <td className={TD}>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm text-foreground">{named(r)}</span>
                  <span className="truncate text-xs text-muted-foreground">{x.who}</span>
                </div>
              </td>
              <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{money(riyals(r.expected), { whole: riyals(r.expected) >= 1000 })}</td>
              <td className={TD}>
                <div className="flex min-w-0 flex-col items-start gap-0.5">
                  <StatusBadge tone={x.tone}>{x.status}</StatusBadge>
                  {x.sub && <span className="truncate text-xs text-muted-foreground">{x.sub}</span>}
                </div>
              </td>
            </tr>
          )
        })}
      </Table>
      <MobileList>
        {rows.map((r) => {
          const x = text(r)
          return <MobileRow key={r.id} icon="strongbox" title={named(r)} sub={x.mobileSub} badge={<StatusBadge tone={x.tone}>{x.mobileBadge}</StatusBadge>} href={SHIFTS_HREF} label={named(r)} />
        })}
      </MobileList>
      <footer className="mt-auto flex items-center gap-3">
        <span className="hidden flex-1 text-xs text-muted-foreground xl:block">{t("count", { n: total, branch })}</span>
        <Button variant="outline" size="sm" className="w-full xl:w-auto" asChild>
          <Link href={SHIFTS_HREF}>{t("openShifts")}</Link>
        </Button>
      </footer>
    </Card>
  )
}

const BAR = { cash: "bg-primary", mada: "bg-info", cards: "bg-warning", transfer: "bg-success" } as const
function Methods({ collected }: { collected: ApiTreasuryOverview["collected"] }) {
  const t = useTranslations("treasury.methods")
  const { b, sar } = useLiveText()
  const branch = b(useSessionUser().branch)
  const change = useChange(collected.change)
  const rows = (["cash", "mada", "cards", "transfer"] as const).map((k) => ({ k, ...collected.methods[k] }))
  // Money given back can take a method below zero: the bars share what came in.
  const came = rows.reduce((n, r) => n + Math.max(0, r.amount), 0)
  return (
    <Card title={t("title")} description={t("sub", { branch })} className="h-full">
      <div className="flex flex-col gap-3">
        <span className="text-2xl font-semibold tabular-nums text-foreground">
          <bdi>{sar(collected.amount)}</bdi>
        </span>
        {change && <span className={cn("text-xs", change.down ? "text-warning" : "text-success")}>{change.line}</span>}
      </div>
      <ul className="flex flex-col gap-4">
        {rows.map((r) => (
          <li key={r.k} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-foreground">{t(r.k)}</span>
              <span className="tabular-nums text-foreground">{sar(r.amount)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
              <div className={cn("h-full rounded-full", BAR[r.k])} style={{ width: `${came ? (Math.max(0, r.amount) / came) * 100 : 0}%` }} />
            </div>
            <span className="text-xs text-muted-foreground">{t(`${r.k}Sub`, { n: num(r.count) })}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function FiguresLoading() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-4 xl:gap-6">
      {[0, 1].map((row) => (
        <div key={row} className={GRID}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[166px] w-full rounded-xl" />
          ))}
        </div>
      ))}
      <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
        <Skeleton className="h-96 w-full rounded-xl" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ today's invoices */

const STATE: Record<ApiTreasuryInvoiceState, { key: "paid" | "unpaid" | "partly" | "discountAsked" | "refunded"; tone: StatusTone }> = {
  paid: { key: "paid", tone: "success" },
  unpaid: { key: "unpaid", tone: "destructive" },
  part: { key: "partly", tone: "warning" },
  discount_asked: { key: "discountAsked", tone: "warning" },
  refunded: { key: "refunded", tone: "neutral" },
}

function useInvoiceText() {
  const t = useTranslations("treasury.invoices")
  const tb = useTranslations("billing")
  const { named, money } = useLiveText()
  const service = ({ clinic, service: s }: ApiTreasuryInvoice) =>
    s.kind === "consult" ? tb("visitOf", { clinic: clinic ? named(clinic) : "" }) : s.kind === "item" ? named({ name_en: s.name_en ?? "", name_ar: s.name_ar }) : "—"
  return {
    doctor: (i: ApiTreasuryInvoice) => (i.doctor ? named(i.doctor) : i.clinic ? named(i.clinic) : "—"),
    service,
    statusSub: (i: ApiTreasuryInvoice) =>
      i.state === "unpaid" ? t("notYet") : i.state === "refunded" || !i.by ? "" : i.state === "discount_asked" ? t("askedBy", { name: named(i.by), g: "other" }) : t("byPaid", { name: named(i.by), g: "other" }),
    mobileSub: (i: ApiTreasuryInvoice) =>
      i.left > 0 ? t("mLeft", { no: i.no, left: money(riyals(i.left)) }) : t("mPaid", { no: i.no, total: money(riyals(i.total)), paid: money(riyals(i.paid)) }),
  }
}

function InvoiceRows({ rows }: { rows: ApiTreasuryInvoice[] }) {
  const t = useTranslations("treasury.invoices")
  const { named, money } = useLiveText()
  const text = useInvoiceText()
  const payer = (i: ApiTreasuryInvoice) => <StatusBadge tone={i.payer.company ? "info" : "neutral"}>{i.payer.company ? named(i.payer) : t("cash")}</StatusBadge>
  const state = (i: ApiTreasuryInvoice) => <StatusBadge tone={STATE[i.state].tone}>{t(`state.${STATE[i.state].key}`)}</StatusBadge>
  const sum = cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")
  return (
    <>
      <Table head={[t("invoice"), t("doctor"), t("payer"), t("total"), t("paidCol"), t("left"), t("status")]} cols={[undefined, "w-[17%]", "w-[11%]", "w-[9%]", "w-[9%]", "w-[9%]", "w-[15%]"]}>
        {rows.map((i) => (
          <tr key={i.no}>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{named(i.patient)}</span>
                <span className="truncate text-xs text-muted-foreground">
                  <bdi dir="ltr">{`${i.no} · ${clock(i.issued_at)}`}</bdi>
                </span>
              </div>
            </td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{text.doctor(i)}</span>
                <span className="truncate text-xs text-muted-foreground">{text.service(i)}</span>
              </div>
            </td>
            <td className={TD}>{payer(i)}</td>
            <td className={sum}>{money(riyals(i.total))}</td>
            <td className={sum}>{money(riyals(i.paid))}</td>
            <td className={sum}>{money(riyals(i.left))}</td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col items-start gap-0.5">
                {state(i)}
                <span className="max-w-full truncate text-xs text-muted-foreground">{text.statusSub(i)}</span>
              </div>
            </td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {rows.map((i) => (
          <MobileRow
            key={i.no}
            icon="receipt-text"
            title={named(i.patient)}
            sub={<bdi>{text.mobileSub(i)}</bdi>}
            badge={
              <span className="flex flex-wrap gap-1.5">
                {payer(i)}
                {state(i)}
              </span>
            }
          />
        ))}
      </MobileList>
    </>
  )
}

type InvoicesProps = {
  list: ReturnType<typeof useInvoices>
  q: string
  onSearch: (q: string) => void
  filter: ApiTreasuryInvoiceFilter
  onFilter: (f: ApiTreasuryInvoiceFilter) => void
}

function Invoices({ list, q, onSearch, filter, onFilter }: InvoicesProps) {
  const t = useTranslations("treasury.invoices")
  const tl = useTranslations("treasury.live")
  const { view, phase, reload } = list
  const filters: { value: ApiTreasuryInvoiceFilter; label: string }[] = [
    { value: "all", label: t("all") },
    { value: "unpaid", label: view ? t("unpaidN", { n: view.meta.counts.unpaid }) : t("state.unpaid") },
    { value: "part", label: t("partly") },
    { value: "paid", label: t("paid") },
    { value: "discounted", label: t("discounted") },
  ]
  return (
    <Card title={t("title")} description={t("sub")}>
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
        <Input type="search" value={q} maxLength={100} onChange={(e) => onSearch(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
        <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
          <Segmented size="sm" value={filter} onValueChange={onFilter} aria-label={t("filter")} className="*:h-6 max-xl:min-w-max" options={filters} />
        </div>
      </div>
      {phase === "error" ? (
        <EmptyState
          icon="receipt-text"
          title={tl("overview.invoicesError")}
          description={tl("errorText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={reload}>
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
      ) : view.data.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{view.meta.counts.all === 0 ? tl("overview.noInvoices") : t("empty")}</p>
      ) : (
        <InvoiceRows rows={view.data} />
      )}
      <footer className="flex items-center gap-3">
        <span className="hidden flex-1 text-xs text-muted-foreground xl:block">{view && phase === "ready" ? t("showing", { shown: num(view.data.length), total: num(view.meta.total) }) : ""}</span>
        <Button variant="outline" size="sm" className="w-full xl:w-auto" asChild>
          <Link href="/billing/invoices">{t("allInBilling")}</Link>
        </Button>
      </footer>
    </Card>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Treasury · Overview on the real API (TRY-10): what every treasury holds, what came in today, what waits and today's invoices.
 * The figures of a tab that is off at the branch are not shown; the invoices need Billing's own permission.
 */
export function OverviewTabLive() {
  const ta = useTranslations("treasury.actions")
  const tl = useTranslations("treasury.live")
  const tn = useTranslations("shell.nav")
  const { locale } = useLiveText()
  const exported = useExported()
  const { lookups, reloadLookups } = useTreasuryLookups()
  const [treasury, setTreasury] = useLivePicker(lookups)
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<ApiTreasuryInvoiceFilter>("all")
  const [approvers, setApprovers] = React.useState<ApiTreasuryApprover[] | null>(null)
  const [opening, setOpening] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  usePageTitle({ title: tn("treasury"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })

  const invoicesOn = holdsPermission("billing.invoices.view") && isTabEnabled("billing", "invoices")
  const term = q.trim()
  const { data, phase, reload } = useFigures(treasury)
  const list = useInvoices(invoicesOn, treasury, filter, term)

  const exportCsv = () => {
    if (exporting) return
    setExporting(true)
    exportTreasuryInvoices({ treasury, filter, q: term }, locale).then(
      (file) => {
        setExporting(false)
        saveBlob(file, `treasury-invoices-${riyadhToday()}.csv`)
        exported()
      },
      () => {
        setExporting(false)
        toast.error(tl("exportFailed"), { description: tl("errorText"), retry: exportCsv })
      }
    )
  }

  // Who approves a voucher of which amount comes with the vouchers: asked for when the dialog is opened.
  const openVoucher = () => {
    if (opening) return
    setOpening(true)
    listTreasuryVouchers({ treasury, filter: "to_approve", q: "" }, 1).then(
      (res) => {
        setOpening(false)
        setApprovers(res.meta.approvers)
      },
      () => {
        setOpening(false)
        toast.error(tl("overview.voucherFailed"), { description: tl("errorText"), retry: openVoucher })
      }
    )
  }

  const notSetUp = lookups !== null && lookups.treasuries.length === 0
  const newButton = (
    <Button className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={openVoucher} loading={opening} disabled={!lookups || notSetUp}>
      {!opening && <Icon name="add" size={18} />}
      {ta("newVoucher")}
    </Button>
  )
  return (
    <TreasuryFrameLive
      tabs={lookups?.tabs}
      actions={
        <>
          {treasuryCan("export") && invoicesOn && (
            <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={exportCsv} loading={exporting}>
              {!exporting && <Icon name="export" size={18} />}
              {ta("export")}
            </Button>
          )}
          {treasuryCan("create") && isTabEnabled("treasury", "vouchers") && (notSetUp ? <Unavailable reason="notAvailable">{newButton}</Unavailable> : newButton)}
        </>
      }
    >
      <ToolbarLive treasuries={lookups?.treasuries ?? []} value={treasury} onChange={setTreasury} />
      {phase === "error" ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="strongbox"
            title={tl("overview.errorTitle")}
            description={tl("errorText")}
            className="py-12"
            actions={
              <Button variant="outline" onClick={reload}>
                {tl("retry")}
              </Button>
            }
          />
        </div>
      ) : !data ? (
        <FiguresLoading />
      ) : (
        <>
          <MoneyRow data={data} />
          <div className="hidden xl:block">
            <WaitingTiles data={data} />
          </div>
          <div className="xl:hidden">
            <WaitingList data={data} />
          </div>
          <div className={cn("grid gap-4 xl:gap-6", data.treasuries && "xl:grid-cols-2")}>
            {data.treasuries && <Drawers rows={data.treasuries.rows} total={data.treasuries.total} />}
            <Methods collected={data.collected} />
          </div>
        </>
      )}
      {invoicesOn && <Invoices list={list} q={q} onSearch={setQ} filter={filter} onFilter={setFilter} />}
      {approvers && lookups && (
        <NewVoucherLive
          lookups={lookups}
          approvers={approvers}
          treasury={treasury}
          onOpenChange={(o) => !o && setApprovers(null)}
          onSaved={() => {
            reload()
            reloadLookups()
          }}
        />
      )}
    </TreasuryFrameLive>
  )
}
