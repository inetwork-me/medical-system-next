"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isTabEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { usePageTitle } from "@/components/shell/page-title"
import { Icon, type IconName } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { round2 } from "./rules"
import { BRANCH, COLLECTED_CHANGE, INVOICES_TODAY, TODAY_INVOICES, UNPAID_TODAY, TREASURIES, shiftExpected, type InvoiceState, type Shift, type TodayInvoice, type TreasuryId } from "./data"
import { openShiftOf, useCollected, useShifts } from "./store"
import { useDepositDue, usePaidOutToday, useVoucherFigures } from "./cash-store"
import { useDiscountsToday, useInvoiceOverrides, useRequestFigures } from "./checks-store"
import { NewVoucherDialog } from "./cash-dialogs"
import { DEPOSITS_HREF, REQUESTS_HREF, SHIFTS_HREF, TreasuryFrame, VOUCHERS_HREF, treasuryCan } from "./frame"
import { Card, IconTile, MobileList, MobileRow, TD, Table, Toolbar, downloadCsv, inPicker, num, useExported, usePicker, useTreasuryText, type PickerValue } from "./parts"

/* ------------------------------------------------------------------ shared figures */

/** The latest shift of a treasury today (open first, else the last one handed over / accepted). */
function latestOf(list: Shift[], t: TreasuryId) {
  return openShiftOf(list, t) ?? list.find((s) => s.treasury === t && !s.night)
}

/** Handovers waiting for the treasurer, and the biggest shortfall among them ("SAR 180 short · Counter 2"). */
export function useHandovers() {
  const shifts = useShifts()
  const waiting = shifts.filter((s) => s.status === "handedOver" && s.counted)
  const diffs = waiting.map((s) => ({ s, d: round2(s.counted!.byNote.reduce((n, x) => n + x.note * x.count, 0) - shiftExpected(s)) }))
  const worst = [...diffs].sort((a, b) => a.d - b.d)[0]
  return { count: waiting.length, worst }
}

/** Cash in treasuries: what every open drawer and the main treasury should hold now. */
function useCashIn(v: PickerValue) {
  const shifts = useShifts()
  const open = TREASURIES.map((t) => openShiftOf(shifts, t.id)).filter((s): s is Shift => !!s && inPicker(v, s.treasury))
  return { amount: round2(open.reduce((n, s) => n + shiftExpected(s), 0)), open: open.length }
}

/* ------------------------------------------------------------------ KPI rows */

function MoneyRow() {
  const t = useTranslations("treasury.kpi")
  const { money } = useTreasuryText()
  const v = usePicker()
  const cash = useCashIn(v)
  const c = useCollected()
  const collected = round2(c.cash.amount + c.mada.amount + c.cards.amount + c.transfer.amount)
  const out = usePaidOutToday()
  const disc = useDiscountsToday()
  return (
    <div data-flow="tr-ov-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
      <StatCard icon="strongbox" tile="accent" label={t("cash")} value={money(cash.amount, { whole: true })} delta={t("cashOpen", { n: cash.open })} deltaTone="neutral" caption={t("cashSub")} />
      <StatCard icon="money-recive" tile="success" label={t("collected")} value={money(collected, { whole: true })} delta={t("up", { n: COLLECTED_CHANGE })} deltaTone="success" caption={t("vsLast")} />
      <StatCard icon="money-send" tile="accent" label={t("paidOut")} value={money(out.amount, { whole: true })} delta={t("vouchersN", { n: out.vouchers })} deltaTone="neutral" caption={t("pettyCash")} />
      <StatCard icon="receipt-discount" tile="warning" label={t("discounts")} value={money(disc.amount, { whole: true })} delta={t("invoicesN", { n: disc.invoices })} deltaTone="warning" caption={t("waitingN", { n: disc.waiting })} />
    </div>
  )
}

/** "Waiting for you" as four tiles (desktop). */
function WaitingTiles() {
  const t = useTranslations("treasury.kpi")
  const { money, treasuryShort, time12, b } = useTreasuryText()
  const h = useHandovers()
  const r = useRequestFigures()
  const vf = useVoucherFigures()
  const dep = useDepositDue()
  const diff = h.worst?.d ?? 0
  return (
    <div className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
      <StatCard
        icon="empty-wallet-time"
        tile="warning"
        label={t("handovers")}
        value={num(h.count)}
        delta={h.worst ? (diff < 0 ? t("short", { amount: num(-diff) }) : diff > 0 ? t("over", { amount: num(diff) }) : t("allMatch")) : undefined}
        deltaTone={diff < 0 ? "warning" : "neutral"}
        caption={h.worst ? treasuryShort(h.worst.s.treasury) : undefined}
      />
      <StatCard icon="receipt-minus" tile="accent" label={t("requests")} value={num(r.waiting)} delta={t("discountsN", { n: r.discounts })} deltaTone="info" caption={t("cancellationsN", { n: r.cancellations })} />
      <StatCard icon="clipboard-tick" tile="accent" label={t("vouchers")} value={num(vf.toApprove)} delta={vf.toApprove ? money(vf.amount, { whole: true }) : undefined} deltaTone="neutral" caption={vf.toApprove ? t("oldest", { n: vf.oldestHours }) : undefined} />
      <StatCard
        icon="bank"
        tile="accent"
        label={t("deposit")}
        value={money(dep?.amount ?? 0, { whole: true })}
        delta={dep ? t("by", { time: time12(dep.by) }) : t("recorded")}
        deltaTone={dep ? "warning" : "success"}
        caption={dep ? b(dep.bank) : undefined}
      />
    </div>
  )
}

type WaitItem = { key: string; icon: IconName; title: string; sub: string; badge: React.ReactNode; href: string }
/** "Waiting for you" as one list card (tablet and mobile). */
function WaitingList() {
  const t = useTranslations("treasury.waiting")
  const tk = useTranslations("treasury.kpi")
  const { money, treasuryShort, time12, b } = useTreasuryText()
  const h = useHandovers()
  const r = useRequestFigures()
  const vf = useVoucherFigures()
  const dep = useDepositDue()
  const items: WaitItem[] = []
  const count = (n: number, tone: StatusTone = "neutral") => <StatusBadge tone={tone}>{num(n)}</StatusBadge>
  if (isTabEnabled("treasury", "shifts"))
    items.push({
      key: "handovers",
      icon: "strongbox",
      title: tk("handovers"),
      sub: h.worst && h.worst.d < 0 ? t("handoversSub", { name: treasuryShort(h.worst.s.treasury), amount: num(-h.worst.d) }) : t("handoversNone"),
      badge: count(h.count, h.count ? "warning" : "neutral"),
      href: `${SHIFTS_HREF}?filter=review`,
    })
  if (isTabEnabled("treasury", "requests"))
    items.push({ key: "requests", icon: "receipt-text", title: tk("requests"), sub: t("requestsSub", { d: tk("discountsN", { n: r.discounts }), c: tk("cancellationsN", { n: r.cancellations }) }), badge: count(r.waiting, "info"), href: REQUESTS_HREF })
  if (isTabEnabled("treasury", "vouchers"))
    items.push({ key: "vouchers", icon: "receipt-text", title: tk("vouchers"), sub: t("vouchersSub", { amount: money(vf.amount, { whole: true }), n: vf.oldestHours }), badge: count(vf.toApprove), href: `${VOUCHERS_HREF}?filter=toApprove` })
  if (isTabEnabled("treasury", "deposits"))
    items.push({
      key: "deposit",
      icon: "strongbox",
      title: tk("deposit"),
      sub: dep ? t("depositSub", { amount: money(dep.amount, { whole: true }), bank: b(dep.bank) }) : tk("noDeposit"),
      badge: <StatusBadge tone={dep ? "warning" : "success"}>{dep ? tk("by", { time: time12(dep.by) }) : tk("recorded")}</StatusBadge>,
      href: DEPOSITS_HREF,
    })
  return (
    <Card title={t("title")} description={t("sub")}>
      <ul className="flex flex-col">
        {items.map((it) => (
          <MobileRow key={it.key} icon={it.icon} title={it.title} sub={it.sub} badge={it.badge} href={it.href} label={it.title} />
        ))}
      </ul>
      {isTabEnabled("treasury", "requests") && (
        <Button variant="outline" className="w-full" asChild>
          <Link href={REQUESTS_HREF}>{t("openRequests")}</Link>
        </Button>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------ treasuries + methods */

type DrawerRow = { id: TreasuryId; name: string; who: string; expected: number; status: { label: string; tone: StatusTone }; sub: string; mobileSub: string; mobileBadge: string }
function useDrawers(v: PickerValue): DrawerRow[] {
  const t = useTranslations("treasury.drawers")
  const ts = useTranslations("treasury.shiftStatus")
  const { b, name, money, time12 } = useTreasuryText()
  const shifts = useShifts()
  const dep = useDepositDue()
  return TREASURIES.filter((x) => inPicker(v, x.id)).map((x) => {
    const s = latestOf(shifts, x.id)
    const label = x.type === "main" ? b(x.full) : b(x.name)
    if (!s) return { id: x.id, name: label, who: t("noShift"), expected: 0, status: { label: t("closedState"), tone: "neutral" as StatusTone }, sub: "", mobileSub: t("noShift"), mobileBadge: t("closedState") }
    const open = s.status === "open" || s.status === "returned"
    const expected = open ? shiftExpected(s) : 0
    const counted = s.counted ? s.counted.byNote.reduce((n, c) => n + c.note * c.count, 0) : undefined
    const diff = counted !== undefined ? round2(counted - shiftExpected(s)) : 0
    const who = x.type === "main" ? t("treasurer", { name: name(s.cashier) }) : open ? t("since", { name: name(s.cashier), time: s.openedAt }) : t("closed", { name: name(s.cashier), time: s.handedAt ?? "" })
    const diffText = diff < 0 ? t("short", { amount: num(-diff) }) : diff > 0 ? t("over", { amount: num(diff) }) : ""
    const sub = open ? (x.type === "main" && dep ? t("depositDue", { time: time12(dep.by).replace(":00", "") }) : s.lastSale ? t("last", { time: s.lastSale }) : "") : diffText
    const status = open
      ? { label: ts("open"), tone: "success" as StatusTone }
      : s.status === "handedOver"
        ? { label: ts("handedOver"), tone: "warning" as StatusTone }
        : { label: ts("accepted"), tone: "neutral" as StatusTone }
    return {
      id: x.id,
      name: label,
      who,
      expected,
      status,
      sub,
      mobileSub: open ? t("rowSub", { name: name(s.cashier), amount: money(expected, { whole: true }) }) : t("closed", { name: name(s.cashier), time: s.handedAt ?? "" }),
      mobileBadge: !open && s.status === "handedOver" && diff < 0 ? t("toReviewShort", { amount: num(-diff) }) : status.label,
    }
  })
}

function Drawers() {
  const t = useTranslations("treasury.drawers")
  const { b, money } = useTreasuryText()
  const v = usePicker()
  const rows = useDrawers(v)
  return (
    <Card title={t("title")} description={t("sub", { branch: b(BRANCH) })} className="h-full">
      <Table head={[t("treasury"), t("expected"), t("status")]} cols={[undefined, "w-[24%]", "w-[26%]"]}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{r.name}</span>
                <span className="truncate text-xs text-muted-foreground">{r.who}</span>
              </div>
            </td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{money(r.expected, { whole: r.expected >= 1000 })}</td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col items-start gap-0.5">
                <StatusBadge tone={r.status.tone}>{r.status.label}</StatusBadge>
                {r.sub && <span className="truncate text-xs text-muted-foreground">{r.sub}</span>}
              </div>
            </td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {rows.map((r) => (
          <MobileRow key={r.id} icon="strongbox" title={r.name} sub={r.mobileSub} badge={<StatusBadge tone={r.status.tone}>{r.mobileBadge}</StatusBadge>} href={SHIFTS_HREF} label={r.name} />
        ))}
      </MobileList>
      <footer className="mt-auto flex items-center gap-3">
        <span className="hidden flex-1 text-xs text-muted-foreground xl:block">{t("count", { n: TREASURIES.length, branch: b(BRANCH) })}</span>
        {isTabEnabled("treasury", "shifts") && (
          <Button variant="outline" size="sm" className="w-full xl:w-auto" asChild>
            <Link href={SHIFTS_HREF}>{t("openShifts")}</Link>
          </Button>
        )}
      </footer>
    </Card>
  )
}

const BAR = { cash: "bg-primary", mada: "bg-info", cards: "bg-warning", transfer: "bg-success" } as const
function Methods() {
  const t = useTranslations("treasury.methods")
  const { b, money } = useTreasuryText()
  const c = useCollected()
  const total = round2(c.cash.amount + c.mada.amount + c.cards.amount + c.transfer.amount)
  const rows = (["cash", "mada", "cards", "transfer"] as const).map((k) => ({ k, ...c[k] }))
  return (
    <Card title={t("title")} description={t("sub", { branch: b(BRANCH) })} className="h-full">
      <div className="flex flex-col gap-3">
        <span className="text-2xl font-semibold tabular-nums text-foreground">
          <bdi>{money(total, { whole: true })}</bdi>
        </span>
        <span className="text-xs text-success">{t("up", { n: COLLECTED_CHANGE })}</span>
      </div>
      <ul className="flex flex-col gap-4">
        {rows.map((r) => (
          <li key={r.k} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-foreground">{t(r.k)}</span>
              <span className="tabular-nums text-foreground">{money(r.amount, { whole: true })}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
              <div className={cn("h-full rounded-full", BAR[r.k])} style={{ width: `${total ? (r.amount / total) * 100 : 0}%` }} />
            </div>
            <span className="text-xs text-muted-foreground">{t(`${r.k}Sub`, { n: num(r.count) })}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/* ------------------------------------------------------------------ today's invoices */

type Filter = "all" | "unpaid" | "partly" | "paid" | "discounted"
const STATE_TONE: Record<InvoiceState, StatusTone> = { paid: "success", unpaid: "destructive", partly: "warning", discountAsked: "warning" }
/** Which treasury took (or will take) an invoice's payment, for the picker: the cashier's desk. */
const DESK: Record<string, TreasuryId> = { noura: "c1", faisal: "c2", lama: "pharmacy", reem: "c1", nasser: "c2", majed: "pharmacy" }

function Invoices() {
  const t = useTranslations("treasury.invoices")
  const { b, money, name, fem } = useTreasuryText()
  const v = usePicker()
  const overrides = useInvoiceOverrides()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const all = TODAY_INVOICES.map((i) => ({ ...i, ...overrides[i.no] }) as TodayInvoice)
  const query = q.trim().toLowerCase()
  const match = (i: TodayInvoice) => !query || [i.no, i.patient.en, i.patient.ar].some((x) => x.toLowerCase().includes(query))
  const byFilter = (i: TodayInvoice) =>
    filter === "all" ||
    (filter === "unpaid" && (i.state === "unpaid" || i.state === "discountAsked")) ||
    (filter === "partly" && i.state === "partly") ||
    (filter === "paid" && i.state === "paid") ||
    (filter === "discounted" && !!i.discounted)
  const rows = all.filter((i) => match(i) && byFilter(i) && (v === "all" || !i.by || DESK[i.by] === v))
  // Unpaid today: the day's figure (6), moved by what this session changed on the listed invoices.
  const isUnpaid = (i: TodayInvoice) => i.state === "unpaid" || i.state === "discountAsked"
  const unpaid = UNPAID_TODAY + all.filter(isUnpaid).length - TODAY_INVOICES.filter(isUnpaid).length
  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: t("all") },
    { value: "unpaid", label: t("unpaidN", { n: unpaid }) },
    { value: "partly", label: t("partly") },
    { value: "paid", label: t("paid") },
    { value: "discounted", label: t("discounted") },
  ]
  const payer = (i: TodayInvoice) => <StatusBadge tone={i.payer ? "info" : "neutral"}>{i.payer ? b(i.payer) : t("cash")}</StatusBadge>
  const statusSub = (i: TodayInvoice) =>
    i.state === "unpaid" ? t("notYet") : i.state === "discountAsked" && i.by ? t("askedBy", { name: name(i.by), g: fem(i.by) }) : i.by ? t("byPaid", { name: name(i.by), g: fem(i.by) }) : ""
  const mobileSub = (i: TodayInvoice) =>
    i.left > 0
      ? t("mLeft", { no: i.no, left: money(i.left) })
      : i.discounted
        ? t("mDiscount", { no: i.no, paid: money(i.paid), note: b(i.service).split(" · ")[1] ?? "" })
        : t("mPaid", { no: i.no, total: money(i.total), paid: money(i.paid) })
  return (
    <Card title={t("title")} description={t("sub")}>
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
        <div data-flow="tr-ov-filters" className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
          <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter")} className="*:h-6 max-xl:min-w-max" options={filters} />
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          <Table head={[t("invoice"), t("doctor"), t("payer"), t("total"), t("paidCol"), t("left"), t("status")]} cols={[undefined, "w-[17%]", "w-[11%]", "w-[9%]", "w-[9%]", "w-[9%]", "w-[15%]"]}>
            {rows.map((i) => (
              <tr key={i.no}>
                <td className={TD}>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-sm text-foreground">{b(i.patient)}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      <bdi dir="ltr">{`${i.no} · ${i.at}`}</bdi>
                    </span>
                  </div>
                </td>
                <td className={TD}>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-sm text-foreground">{b(i.doctor)}</span>
                    <span className="truncate text-xs text-muted-foreground">{b(i.service)}</span>
                  </div>
                </td>
                <td className={TD}>{payer(i)}</td>
                <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{money(i.total)}</td>
                <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{money(i.paid)}</td>
                <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{money(i.left)}</td>
                <td className={TD}>
                  <div className="flex min-w-0 flex-col items-start gap-0.5">
                    <StatusBadge tone={STATE_TONE[i.state]}>{t(`state.${i.state}`)}</StatusBadge>
                    <span className="max-w-full truncate text-xs text-muted-foreground">{statusSub(i)}</span>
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
                title={b(i.patient)}
                sub={<bdi>{mobileSub(i)}</bdi>}
                badge={
                  <span className="flex flex-wrap gap-1.5">
                    {payer(i)}
                    <StatusBadge tone={STATE_TONE[i.state]}>{t(`state.${i.state}`)}</StatusBadge>
                  </span>
                }
              />
            ))}
          </MobileList>
        </>
      )}
      <footer className="flex items-center gap-3">
        <span className="hidden flex-1 text-xs text-muted-foreground xl:block">{t("showing", { shown: num(rows.length), total: num(q || filter !== "all" || v !== "all" ? rows.length : INVOICES_TODAY) })}</span>
        {isTabEnabled("billing", "invoices") && (
          <Button variant="outline" size="sm" className="w-full xl:w-auto" asChild>
            <Link href="/billing/invoices">{t("allInBilling")}</Link>
          </Button>
        )}
      </footer>
    </Card>
  )
}

/* ------------------------------------------------------------------ page */

/** Treasury · Overview (module home): header "Home / Treasury"; Export · New voucher. */
export function OverviewTab() {
  const ta = useTranslations("treasury.actions")
  const tn = useTranslations("shell.nav")
  const exported = useExported()
  const [voucher, setVoucher] = React.useState(false)
  usePageTitle({ title: tn("treasury"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })
  const exportCsv = () => {
    downloadCsv("treasury-invoices-today", [["Invoice", "Patient", "Total", "Paid", "Left", "Status"], ...TODAY_INVOICES.map((i) => [i.no, i.patient.en, i.total, i.paid, i.left, i.state])])
    exported()
  }
  return (
    <TreasuryFrame
      actions={
        <>
          {treasuryCan("export") && (
            <Button data-flow="tr-ov-export" variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={exportCsv}>
              <Icon name="export" size={18} />
              {ta("export")}
            </Button>
          )}
          {treasuryCan("create") && isTabEnabled("treasury", "vouchers") && (
            <Button className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={() => setVoucher(true)}>
              <Icon name="add" size={18} />
              {ta("newVoucher")}
            </Button>
          )}
        </>
      }
    >
      <Toolbar />
      <MoneyRow />
      <div data-flow="tr-ov-waiting" className="hidden xl:block">
        <WaitingTiles />
      </div>
      <div data-flow="tr-ov-waiting" className="xl:hidden">
        <WaitingList />
      </div>
      <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
        <Drawers />
        <Methods />
      </div>
      <Invoices />
      {voucher && <NewVoucherDialog open={voucher} onOpenChange={setVoucher} />}
    </TreasuryFrame>
  )
}
