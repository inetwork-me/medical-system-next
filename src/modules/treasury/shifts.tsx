"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { Link } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/components/ds/states"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle, usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { NOW, SHIFTS_PAGE, TREASURIES, partsOf, shiftExpected, type Shift } from "./data"
import { NOTE_OVER, countedFrom, difference, needsNote } from "./rules"
import { saveReviewNote, useShift, useShifts } from "./store"
import { MobilePageBar, SHIFTS_HREF, TREASURY_HREF, TreasuryFrame, shiftHref, treasuryCan } from "./frame"
import { AcceptHandoverDialog, HandOverDialog, OpenShiftDialog, ReturnHandoverDialog } from "./shift-dialogs"
import { Card, DiffBadge, MobileList, MobileRow, ShiftStatusBadge, TD, Table, Toolbar, downloadCsv, inPicker, num, useExported, usePicker, useTreasuryText } from "./parts"

/* ------------------------------------------------------------------ helpers */

const countedOf = (s: Shift) => (s.counted ? countedFrom(s.counted.byNote) : undefined)
const diffOf = (s: Shift) => {
  const c = countedOf(s)
  return c === undefined ? undefined : difference(c, shiftExpected(s))
}
const hoursSince = (hm: string) => {
  const [h, m] = hm.split(":").map(Number)
  const [nh, nm] = NOW.split(":").map(Number)
  return Math.max(0, Math.round((nh * 60 + nm - (h * 60 + m)) / 60))
}

/** "Counter 1" / "Counter 1 night" / "Main treasury" for a shift's treasury. */
function useShiftPlace() {
  const t = useTranslations("treasury")
  const { treasury, treasuryShort } = useTreasuryText()
  return (s: Shift) => {
    const n = s.treasury === "main" ? treasury(s.treasury) : treasuryShort(s.treasury)
    return s.night ? t("night", { name: n }) : n
  }
}

/* ------------------------------------------------------------------ Shifts tab */

function Kpis({ shifts }: { shifts: Shift[] }) {
  const t = useTranslations("treasury.shifts")
  const tr = useTranslations("treasury")
  const { signed, treasuryShort } = useTreasuryText()
  const place = useShiftPlace()
  const open = shifts.filter((s) => s.status === "open" || s.status === "returned")
  const closed = shifts.filter((s) => s.status === "handedOver" || s.status === "accepted")
  const review = shifts.filter((s) => s.status === "handedOver")
  const diffs = closed.map(diffOf).filter((d): d is number => d !== undefined && d !== 0)
  const net = diffs.reduce((n, d) => n + d, 0)
  const shorts = diffs.filter((d) => d < 0)
  const overs = diffs.filter((d) => d > 0)
  const oldest = review.map((s) => s.handedAt ?? NOW).sort()[0]
  const tiny = (s: Shift) => (s.treasury === "main" ? tr("mainShort") : treasuryShort(s.treasury))
  return (
    <div className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
      <StatCard icon="strongbox" tile="success" label={t("kOpen")} value={num(open.length)} delta={t("kLive")} deltaTone="success" caption={open.map(tiny).join(" · ")} />
      <StatCard
        icon="clock"
        tile="accent"
        label={t("kClosed")}
        value={num(closed.length)}
        delta={t("kAccepted", { n: closed.length - review.length })}
        deltaTone="neutral"
        caption={review.length ? t("kToReview", { n: review.length }) : undefined}
      />
      <StatCard icon="empty-wallet-time" tile="warning" label={t("kReview")} value={num(review.length)} delta={oldest ? t("kOldest", { n: hoursSince(oldest) }) : undefined} deltaTone="warning" caption={review.map(place).join(" · ")} />
      <StatCard
        icon="money-send"
        tile={net < 0 ? "destructive" : "accent"}
        label={t("kOverShort")}
        value={diffs.length ? signed(net) : signed(0)}
        delta={shorts.length ? t("kShort", { amount: num(-shorts.reduce((n, d) => n + d, 0)) }) : diffs.length ? undefined : t("kNone")}
        deltaTone="destructive"
        caption={overs.length ? t("kOverBy", { n: overs.length, amount: num(overs.reduce((n, d) => n + d, 0)) }) : diffs.length ? undefined : t("kAllMatch")}
      />
    </div>
  )
}

type Filter = "all" | "open" | "review" | "accepted"

/** Shifts tab: Toolbar · KPIs · "Shifts today" (search, All / Open / To review / Accepted, table or list, Show more). */
export function ShiftsTab() {
  const t = useTranslations("treasury.shifts")
  const ta = useTranslations("treasury.actions")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const { name, money, fem, time12 } = useTreasuryText()
  const place = useShiftPlace()
  const exported = useExported()
  const params = useSearchParams()
  const v = usePicker()
  const all = useShifts().filter((s) => inPicker(v, s.treasury))
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>(params.get("filter") === "review" ? "review" : "all")
  const [more, setMore] = React.useState(false)
  const [opening, setOpening] = React.useState(false)
  usePageTitle({ title: tp("shifts"), mobileTitle: true, crumbs: [{ label: tn("treasury"), href: TREASURY_HREF }] })
  const query = q.trim().toLowerCase()
  const isOpen = (s: Shift) => s.status === "open" || s.status === "returned"
  const match = (s: Shift) => !query || [s.id, name(s.cashier), place(s)].some((x) => x.toLowerCase().includes(query))
  const rows = all.filter((s) => match(s) && (filter === "all" || (filter === "open" && isOpen(s)) || (filter === "review" && s.status === "handedOver") || (filter === "accepted" && s.status === "accepted")))
  const shown = more || q || filter !== "all" ? rows.length : Math.min(SHIFTS_PAGE, rows.length)
  const list = rows.slice(0, shown)
  const free = TREASURIES.some((x) => x.type === "counter" && !all.some((s) => s.treasury === x.id && isOpen(s)))

  const floatText = (s: Shift) => (s.treasury === "main" ? t("opening", { amount: money(s.float, { whole: true }) }) : t("float", { amount: money(s.float, { whole: true }) }))
  const statusSub = (s: Shift) =>
    s.status === "open"
      ? s.treasury === "main"
        ? t("depositDue", { time: time12("13:00") })
        : s.lastSale
          ? t("lastSale", { time: s.lastSale })
          : t("noSales")
      : s.status === "handedOver"
        ? t("handedAt", { time: s.handedAt ?? "", g: fem(s.cashier) })
        : s.status === "accepted" && s.accepted
          ? t("acceptedBy", { name: name(s.accepted.by).split(" ")[0], time: s.accepted.at })
          : t("returned", { name: name(s.cashier).split(" ")[0] })
  const action = (s: Shift) => (s.status === "handedOver" ? ta("review") : isOpen(s) ? ta("open") : ta("view"))
  const exportCsv = () => {
    downloadCsv("treasury-shifts", [["Shift", "Cashier", "Treasury", "Opened", "Expected", "Counted", "Difference", "Status"], ...rows.map((s) => [s.id, name(s.cashier), place(s), s.openedAt, shiftExpected(s), countedOf(s) ?? "", diffOf(s) ?? "", s.status])])
    exported()
  }
  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: t("all") },
    { value: "open", label: t("openN", { n: all.filter(isOpen).length }) },
    { value: "review", label: t("reviewN", { n: all.filter((s) => s.status === "handedOver").length }) },
    { value: "accepted", label: t("accepted") },
  ]
  return (
    <TreasuryFrame
      actions={
        <>
          {treasuryCan("export") && (
            <Button variant="outline" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={exportCsv}>
              <Icon name="export" size={18} />
              {ta("export")}
            </Button>
          )}
          {treasuryCan("create") && (
            <Button data-flow="tr-open-shift" className="min-w-0 max-md:gap-1.5 max-md:px-2.5!" onClick={() => setOpening(true)} disabled={!free}>
              <Icon name="add" size={18} />
              {ta("openShift")}
            </Button>
          )}
        </>
      }
    >
      <Toolbar />
      <Kpis shifts={all} />
      <div data-flow="tr-shifts">
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div data-flow="tr-sh-filters" className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter")} className="*:h-6 max-xl:min-w-max" options={filters} />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table
              head={[t("shift"), t("opened"), t("expected"), t("counted"), t("difference"), t("status"), <span key="a" className="sr-only">{ta("open")}</span>]}
              cols={[undefined, "w-[14%]", "w-[11%]", "w-[11%]", "w-[12%]", "w-[17%]", "w-[96px]"]}
            >
              {list.map((s) => {
                const c = countedOf(s)
                return (
                  <tr key={s.id}>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm text-foreground">{name(s.cashier)}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          <CodeFirst code={s.id}>{place(s)}</CodeFirst>
                        </span>
                      </div>
                    </td>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-sm text-foreground tabular-nums">{s.openedYesterday ? t("yesterday", { time: s.openedAt }) : s.openedAt}</span>
                        <span className="truncate text-xs text-muted-foreground">{floatText(s)}</span>
                      </div>
                    </td>
                    <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{money(shiftExpected(s), { whole: true })}</td>
                    <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{c === undefined ? "—" : money(c, { whole: true })}</td>
                    <td className={TD}>{c === undefined ? <span className="text-xs text-muted-foreground">{t("notCounted")}</span> : <DiffBadge diff={diffOf(s)} />}</td>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col items-start gap-0.5">
                        <ShiftStatusBadge status={s.status} />
                        <span className="max-w-full truncate text-xs text-muted-foreground">{statusSub(s)}</span>
                      </div>
                    </td>
                    <td className={cn(TD, "text-end")}>
                      <Button data-flow={isOpen(s) && s.treasury !== "main" ? "tr-shift-open" : s.status === "handedOver" ? "tr-shift-review" : undefined} variant="outline" size="sm" asChild>
                        <Link href={shiftHref(s.id)}>{action(s)}</Link>
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </Table>
            <div data-flow="tr-shifts-mlist">
            <MobileList>
              {list.map((s) => (
                <MobileRow
                  key={s.id}
                  icon="strongbox"
                  tone={s.status === "handedOver" ? "warning" : "accent"}
                  title={name(s.cashier)}
                  sub={<bdi>{t("mobileSub", { no: s.id, treasury: place(s), amount: money(shiftExpected(s), { whole: true }) })}</bdi>}
                  badge={
                    <span className="flex flex-wrap gap-1.5">
                      <ShiftStatusBadge status={s.status} />
                      {countedOf(s) === undefined ? <StatusBadge tone="neutral">{t("notCounted")}</StatusBadge> : <DiffBadge diff={diffOf(s)} />}
                    </span>
                  }
                  href={shiftHref(s.id)}
                  label={s.id}
                  flow={s.status === "handedOver" ? "tr-shift-review" : undefined}
                />
              ))}
            </MobileList>
            </div>
            <footer className="flex items-center gap-3">
              <span className="hidden flex-1 text-xs text-muted-foreground xl:block">{t("showing", { shown: num(list.length), total: num(rows.length) })}</span>
              <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={() => setMore(true)} disabled={list.length >= rows.length}>
                <Icon name="add" size={16} />
                {ta("showMore")}
              </Button>
            </footer>
          </>
        )}
      </Card>
      </div>
      {opening && <OpenShiftDialog onOpenChange={setOpening} treasury={v === "all" ? undefined : v} />}
    </TreasuryFrame>
  )
}

/** "SH-2612-031 · Counter 1"; in Arabic the code goes last ("كاونتر 1 · SH-2612-031"). */
function CodeFirst({ code, children }: { code: string; children: React.ReactNode }) {
  const { ar } = useTreasuryText()
  return ar ? (
    <>
      {children} · <bdi dir="ltr">{code}</bdi>
    </>
  ) : (
    <>
      <bdi dir="ltr">{code}</bdi> · {children}
    </>
  )
}

/* ------------------------------------------------------------------ Handover page */

type Dlg = null | "hand" | "accept" | "return" | "recount"

/**
 * Handover (`?id=SH-2612-030`): back + crumb Treasury / Shifts, no tabs. KPIs (expected, counted, difference, mada and
 * cards against the terminal) · Cash count by note | How the expected cash adds up · the cashier's note. Actions follow the
 * shift: open → Count and hand over; handed over → Return to cashier · Accept handover; accepted / returned → view only.
 */
export function HandoverPage() {
  const t = useTranslations("treasury.handover")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const ta = useTranslations("treasury.actions")
  const { b, money, signed, minus, name, first } = useTreasuryText()
  const place = useShiftPlace()
  const id = useSearchParams().get("id") ?? ""
  const s = useShift(id)
  const [dlg, setDlg] = React.useState<Dlg>(null)
  const [noting, setNoting] = React.useState(false)
  const [note, setNote] = React.useState("")
  const crumbs = [
    { label: tn("treasury"), href: TREASURY_HREF },
    { label: tp("shifts"), href: SHIFTS_HREF },
  ]
  if (!s) {
    return (
      <>
        <PageTitle title={t("back")} crumbs={crumbs.slice(0, 1)} back={SHIFTS_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="strongbox"
              title={t("notFound")}
              description={t("notFoundSub")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={SHIFTS_HREF}>{t("back")}</Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }
  const parts = partsOf(s)
  const expected = shiftExpected(s)
  const counted = countedOf(s)
  const diff = diffOf(s)
  const open = s.status === "open" || s.status === "returned"
  const title = t("title", { treasury: place(s) })
  const canReview = treasuryCan("approve") && s.status === "handedOver"
  const canCount = treasuryCan("create") && open
  const actions = canReview ? (
    <>
      <Button data-flow="tr-return" variant="outline" onClick={() => setDlg("return")}>
        <Icon name="arrow-swap-horizontal" size={18} />
        {t("return")}
      </Button>
      <Button data-flow="tr-accept" onClick={() => setDlg("accept")}>
        <Icon name="tick-circle" size={18} />
        {t("accept")}
      </Button>
    </>
  ) : canCount ? (
    <Button data-flow="tr-hand" onClick={() => setDlg("hand")}>
      {t("countHandOver")}
    </Button>
  ) : null
  const addRows: { key: string; label: string; sub: string; amount: string; tone?: "destructive" | "warning"; strong?: boolean }[] = [
    {
      key: "float",
      label: s.treasury === "main" ? t("openingBalance") : t("openingFloat"),
      sub: s.floatBy ? t("handedBy", { name: first(s.floatBy), time: s.openedAt }) : t("carried"),
      amount: money(parts.float, { whole: true }),
    },
    ...(parts.cashSales || s.treasury !== "main" ? [{ key: "sales", label: t("cashSales"), sub: t("salesN", { n: num(s.sales.count) }), amount: signed(parts.cashSales) }] : []),
    ...(parts.cashInvoices || s.treasury !== "main" ? [{ key: "inv", label: t("cashInvoices"), sub: t("invoicesN", { n: num(s.invoices.count) }), amount: signed(parts.cashInvoices) }] : []),
    ...(parts.cashReceipts ? [{ key: "rec", label: t("cashReceipts"), sub: t("receiptsN", { n: num(s.receipts.count) }), amount: signed(parts.cashReceipts) }] : []),
    ...s.paidOut.map((p) => ({ key: p.ref, label: t("paidOut"), sub: `${p.ref} · ${b(p.label)}`, amount: minus(p.amount) })),
    { key: "expected", label: t("expected"), sub: t("expectedSub"), amount: money(expected, { whole: true }), strong: true },
    ...(counted !== undefined
      ? [
          { key: "counted", label: t("counted"), sub: t("countedSub"), amount: money(counted, { whole: true }) },
          { key: "diff", label: t("difference"), sub: diff ? t(diff < 0 ? "kShort" : "kOver") : t("kMatches"), amount: signed(diff ?? 0), tone: diff && diff < 0 ? ("destructive" as const) : diff ? ("warning" as const) : undefined, strong: true },
        ]
      : []),
  ]
  const saveNote = () => {
    if (!note.trim()) return
    saveReviewNote(s.id, { en: note.trim(), ar: note.trim() })
    setNoting(false)
    toast.success(t("noteSaved"), { description: t("noteSavedSub", { no: s.id }) })
  }
  return (
    <>
      <PageTitle title={title} crumbs={crumbs} back={SHIFTS_HREF} />
      <MobilePageBar back={SHIFTS_HREF} title={title} />
      <PageContainer>
        {actions && <PageHeader actions={actions} />}
        {s.status === "accepted" && s.accepted && (
          <div data-flow="tr-ho-state" className="rounded-lg bg-muted px-4 py-3 text-sm text-foreground">
            {t("acceptedState", { name: name(s.accepted.by), time: s.accepted.at })}
            {s.decision && ` · ${t(`decision.${s.decision}`)}`}
          </div>
        )}
        {s.status === "returned" && s.returnNote && (
          <div data-flow="tr-ho-state" className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning-soft-foreground">{t("returnedState", { name: first(s.cashier), fix: b(s.returnNote) })}</div>
        )}
        <div data-flow="tr-ho-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
          <StatCard icon="strongbox" tile="accent" label={t("kExpected")} value={money(expected, { whole: true })} delta={t("kFromSystem")} deltaTone="neutral" caption={t("kFormula")} />
          <StatCard
            icon="tick-circle"
            tile="accent"
            label={t("kCounted")}
            value={counted === undefined ? "—" : money(counted, { whole: true })}
            delta={s.counted ? t("kBy", { name: first(s.counted.by) }) : t("kNotCounted")}
            deltaTone="neutral"
            caption={s.counted?.at ?? t("kOpenNow")}
          />
          <StatCard
            icon="warning-2"
            tile={diff && diff < 0 ? "destructive" : diff ? "warning" : "success"}
            label={t("kDifference")}
            value={diff === undefined ? "—" : signed(diff)}
            delta={diff === undefined ? undefined : diff < 0 ? t("kShort") : diff > 0 ? t("kOver") : t("kMatches")}
            deltaTone={diff && diff < 0 ? "destructive" : diff ? "warning" : "success"}
            caption={diff !== undefined ? (needsNote(diff) ? t("kNeedsNote", { n: NOTE_OVER }) : t("kNoNote")) : undefined}
          />
          <StatCard icon="card" tile="accent" label={t("kCards")} value={money(s.cards.amount, { whole: true })} delta={s.cards.matches ? t("kTerminal") : t("kTerminalOff")} deltaTone={s.cards.matches ? "success" : "warning"} caption={t("kPayments", { n: num(s.cards.count) })} />
        </div>
        <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
          <Card title={t("count")} description={s.counted ? t("countedBy", { name: name(s.counted.by), time: s.counted.at }) : undefined} className="h-full">
            {s.counted ? (
              <>
                <Table head={[t("note"), t("countCol"), t("amount")]} cols={[undefined, "w-[22%]", "w-[28%]"]}>
                  {s.counted.byNote.map((n) => (
                    <tr key={n.note}>
                      <td className={TD}>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-sm text-foreground">
                            <bdi>{n.note === 1 ? t("coinsLabel") : money(n.note, { whole: true })}</bdi>
                          </span>
                          <span className="text-xs text-muted-foreground">{n.note === 1 ? t("coins") : t("notes")}</span>
                        </div>
                      </td>
                      <td className={cn(TD, "tabular-nums text-muted-foreground")}>{num(n.count)}</td>
                      <td className={cn(TD, "whitespace-nowrap tabular-nums text-foreground")}>{money(n.note * n.count, { whole: true })}</td>
                    </tr>
                  ))}
                </Table>
                <MobileList>
                  {s.counted.byNote.map((n) => (
                    <li key={n.note} className="flex items-center justify-between gap-3 border-b py-3 text-sm last:border-b-0">
                      <span className="text-foreground">
                        <bdi>{n.note === 1 ? t("coinsLabel") : money(n.note, { whole: true })}</bdi>
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        <bdi>{`${num(n.count)} · ${money(n.note * n.count, { whole: true })}`}</bdi>
                      </span>
                    </li>
                  ))}
                </MobileList>
                <footer className="mt-auto flex flex-col gap-3 xl:flex-row xl:items-center">
                  <span className="flex-1 text-sm font-medium text-foreground">
                    <bdi>{t("total", { amount: money(counted ?? 0, { whole: true }) })}</bdi>
                  </span>
                  {canReview && (
                    <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={() => setDlg("recount")}>
                      {t("recount")}
                    </Button>
                  )}
                </footer>
              </>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">{t("notCountedYet", { name: first(s.cashier) })}</p>
            )}
          </Card>
          <div data-flow="tr-ho-adds" className="h-full">
          <Card
            title={t("adds")}
            description={<bdi>{open ? t("addsSubOpen", { no: s.id, from: s.openedAt }) : t("addsSub", { no: s.id, from: s.openedAt, to: s.handedAt ?? "" })}</bdi>}
            className="h-full"
          >
            <ul className="flex flex-col">
              <li className="hidden items-center justify-between border-b pb-2 text-xs text-muted-foreground xl:flex">
                <span>{t("item")}</span>
                <span>{t("amount")}</span>
              </li>
              {addRows.map((r) => (
                <li key={r.key} className={cn("flex items-center gap-3 border-b py-2.5 last:border-b-0", r.strong && "bg-muted/40 -mx-2 px-2")}>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-sm text-foreground", r.strong && "font-medium")}>{r.label}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      <bdi>{r.sub}</bdi>
                    </span>
                  </div>
                  <span className={cn("shrink-0 text-sm tabular-nums text-foreground", r.strong && "font-semibold", r.tone === "destructive" && "text-destructive", r.tone === "warning" && "text-warning")}>
                    <bdi>{r.amount}</bdi>
                  </span>
                </li>
              ))}
            </ul>
            {s.note && (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm text-foreground">
                <bdi>{t("cashierNote", { name: first(s.cashier), note: b(s.note) })}</bdi>
              </p>
            )}
            {s.reviewNote && !noting && (
              <p className="rounded-lg bg-accent px-3 py-2 text-sm text-foreground">
                <bdi>{b(s.reviewNote)}</bdi>
              </p>
            )}
            {noting ? (
              <div className="flex flex-col gap-2">
                <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("yourNote")} aria-label={t("yourNote")} autoFocus />
                <div className="flex gap-2">
                  <Button size="sm" onClick={saveNote} disabled={!note.trim()}>
                    {t("saveNote")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setNoting(false)}>
                    {ta("cancel")}
                  </Button>
                </div>
              </div>
            ) : (
              treasuryCan("edit") && (
                <Button variant="outline" size="sm" className="mt-auto w-full xl:w-fit" onClick={() => (setNote(s.reviewNote ? b(s.reviewNote) : ""), setNoting(true))}>
                  <Icon name="edit-2" size={16} />
                  {t("addNote")}
                </Button>
              )
            )}
          </Card>
          </div>
        </div>
      </PageContainer>
      {dlg === "hand" && <HandOverDialog shiftId={s.id} onOpenChange={() => setDlg(null)} />}
      {dlg === "accept" && <AcceptHandoverDialog shiftId={s.id} onOpenChange={() => setDlg(null)} />}
      {(dlg === "return" || dlg === "recount") && <ReturnHandoverDialog shiftId={s.id} recount={dlg === "recount"} onOpenChange={() => setDlg(null)} />}
    </>
  )
}
