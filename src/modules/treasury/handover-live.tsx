"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { addTreasuryShiftNote, ApiError, getTreasuryPaymentsOut, getTreasuryShift, type ApiTreasuryHandover, type ApiTreasuryOut } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { MobilePageBar, SHIFTS_HREF } from "./frame"
import { clock, placeOf, riyadhToday, riyals, treasuryHome, useLiveText } from "./live-parts"
import { Card, MobileList, num, Table, TD } from "./parts"

/** The dialogs load when one is opened first. */
const HandOverLive = dynamic(() => import("./handover-dialogs-live").then((m) => m.HandOverLive), { ssr: false })
const AcceptLive = dynamic(() => import("./handover-dialogs-live").then((m) => m.AcceptLive), { ssr: false })
const ReturnLive = dynamic(() => import("./handover-dialogs-live").then((m) => m.ReturnLive), { ssr: false })

/** The lines of the cash count: notes in halalas, then "SAR 1 and coins". */
const COUNT_LINES = [50_000, 20_000, 10_000, 5_000, 2_000, 1_000, 500, 1]

type Dlg = null | "hand" | "accept" | "return" | "recount"
type Phase = "loading" | "ready" | "missing" | "error"

/** Treasury · Handover on the real API. The shift is read again when the id in the link changes. */
export function HandoverLive() {
  const id = (useSearchParams().get("id") ?? "").trim()
  return <Handover key={id} id={id} />
}

function Handover({ id }: { id: string }) {
  const t = useTranslations("treasury.handover")
  const tl = useTranslations("treasury.live")
  const th = useTranslations("treasury.handoverLive")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const { place } = useLiveText()
  const [shift, setShift] = React.useState<ApiTreasuryHandover | null>(null)
  const [phase, setPhase] = React.useState<Phase>(id ? "loading" : "missing")
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    if (!id) return
    const ctl = new AbortController()
    getTreasuryShift(id, ctl.signal).then(
      (res) => {
        if (ctl.signal.aborted) return
        setShift(res.data)
        setPhase("ready")
      },
      (e: unknown) => {
        if (ctl.signal.aborted) return
        // A failed refresh keeps the page that is already there.
        setPhase((p) => (e instanceof ApiError && e.status === 404 ? "missing" : p === "ready" ? p : "error"))
      }
    )
    return () => ctl.abort()
  }, [id, tick])

  const reload = () => setTick((n) => n + 1)
  const crumbs = [
    { label: tn("treasury"), href: treasuryHome() },
    { label: tp("shifts"), href: SHIFTS_HREF },
  ]

  if (phase === "ready" && shift) return <Loaded shift={shift} title={t("title", { treasury: place(placeOf(shift)) })} crumbs={crumbs} onChange={setShift} reload={reload} />

  const title = phase === "missing" ? t("back") : tl("handover")
  return (
    <>
      <PageTitle title={title} crumbs={phase === "missing" ? crumbs.slice(0, 1) : crumbs} back={SHIFTS_HREF} />
      <MobilePageBar back={SHIFTS_HREF} title={title} />
      <PageContainer>
        {phase === "loading" ? (
          <div role="status" aria-busy className="flex flex-col gap-4 xl:gap-6">
            <div className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[166px] w-full rounded-xl" />
              ))}
            </div>
            <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
              {[0, 1].map((i) => (
                <Skeleton key={i} className="h-[480px] w-full rounded-xl" />
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="strongbox"
              title={phase === "missing" ? t("notFound") : th("errorTitle")}
              description={phase === "missing" ? t("notFoundSub") : tl("errorText")}
              className="py-16"
              actions={
                phase === "missing" ? (
                  <Button variant="outline" asChild>
                    <Link href={SHIFTS_HREF}>{t("back")}</Link>
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setPhase("loading")
                      reload()
                    }}
                  >
                    {tl("retry")}
                  </Button>
                )
              }
            />
          </div>
        )}
      </PageContainer>
    </>
  )
}

/* ------------------------------------------------------------------ the page */

type Row = { key: string; label: string; sub: string; amount: string; tone?: "destructive" | "warning"; strong?: boolean }

function Loaded({ shift: s, title, crumbs, onChange, reload }: { shift: ApiTreasuryHandover; title: string; crumbs: { label: string; href: string }[]; onChange: (s: ApiTreasuryHandover) => void; reload: () => void }) {
  const t = useTranslations("treasury.handover")
  const tl = useTranslations("treasury.live")
  const th = useTranslations("treasury.handoverLive")
  const tc = useTranslations("common.availability")
  const { sar, signed, who, firstOf } = useLiveText()
  const dates = useDates()
  const [dlg, setDlg] = React.useState<Dlg>(null)

  const main = s.treasury.kind === "main"
  const open = s.status === "open" || s.status === "returned"
  const diff = s.difference
  const plus = (halalas: number) => signed(riyals(halalas))
  /** "11:30", with the date on another day. */
  const when = (iso: string) => (iso.slice(0, 10) === riyadhToday() ? clock(iso) : tl("openedOn", { time: clock(iso), date: dates.dayMonth(iso) }))
  const decision = s.outcome === null || diff === null ? null : diff > 0 ? (s.outcome === "write_off" ? th("overWriteOff") : th("overLookInto")) : t(s.outcome === "charge" ? "decision.charge" : s.outcome === "write_off" ? "decision.writeOff" : "decision.lookInto")

  const actions =
    s.can.return || s.can.accept ? (
      <>
        {s.can.return && (
          <Button variant="outline" onClick={() => setDlg("return")}>
            <Icon name="arrow-swap-horizontal" size={18} />
            {t("return")}
          </Button>
        )}
        {s.can.accept && (
          <Button onClick={() => setDlg("accept")}>
            <Icon name="tick-circle" size={18} />
            {t("accept")}
          </Button>
        )}
      </>
    ) : s.can.hand_over ? (
      <Button data-flow="tr-hand" onClick={() => setDlg("hand")}>
        {t("countHandOver")}
      </Button>
    ) : null

  const before: Row[] = [
    {
      key: "opening",
      label: main ? t("openingBalance") : t("openingFloat"),
      sub: s.float_from ? t("handedBy", { name: firstOf(s.float_from), time: when(s.opened_at) }) : t("carried"),
      amount: sar(s.lines.opening.amount),
    },
    ...(s.lines.sales.count || !main ? [{ key: "sales", label: t("cashSales"), sub: t("salesN", { n: num(s.lines.sales.count) }), amount: plus(s.lines.sales.amount) }] : []),
    ...(s.lines.invoices.count || !main ? [{ key: "invoices", label: t("cashInvoices"), sub: t("invoicesN", { n: num(s.lines.invoices.count) }), amount: plus(s.lines.invoices.amount) }] : []),
    ...(s.lines.receipts.count ? [{ key: "receipts", label: t("cashReceipts"), sub: t("receiptsN", { n: num(s.lines.receipts.count) }), amount: plus(s.lines.receipts.amount) }] : []),
  ]
  const after: Row[] = [
    { key: "expected", label: t("expected"), sub: t("expectedSub"), amount: sar(s.expected), strong: true },
    ...(s.counted !== null && diff !== null
      ? [
          { key: "counted", label: t("counted"), sub: t("countedSub"), amount: sar(s.counted) },
          { key: "diff", label: t("difference"), sub: diff ? t(diff < 0 ? "kShort" : "kOver") : t("kMatches"), amount: plus(diff), tone: diff < 0 ? ("destructive" as const) : diff ? ("warning" as const) : undefined, strong: true },
        ]
      : []),
  ]

  const done = (next: ApiTreasuryHandover) => {
    onChange(next)
    setDlg(null)
  }
  const dialog = { shift: s, onOpenChange: () => setDlg(null), onDone: done, onStale: reload }

  return (
    <>
      <PageTitle title={title} crumbs={crumbs} back={SHIFTS_HREF} />
      <MobilePageBar back={SHIFTS_HREF} title={title} />
      <PageContainer>
        {actions && <PageHeader actions={actions} />}
        {s.status === "accepted" && s.accepted_at && (
          <div className="rounded-lg bg-muted px-4 py-3 text-sm text-foreground">
            {t("acceptedState", { name: who(s.accepted_by), time: when(s.accepted_at) })}
            {decision && ` · ${decision}`}
          </div>
        )}
        {s.status === "returned" && s.return_reason && (
          <div className="rounded-lg bg-warning-soft px-4 py-3 text-sm break-words whitespace-pre-line text-warning-soft-foreground">{t("returnedState", { name: firstOf(s.cashier), fix: s.return_reason })}</div>
        )}
        <div data-flow="tr-ho-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
          <StatCard icon="strongbox" tile="accent" label={t("kExpected")} value={sar(s.expected)} delta={t("kFromSystem")} deltaTone="neutral" caption={t("kFormula")} />
          <StatCard
            icon="tick-circle"
            tile="accent"
            label={t("kCounted")}
            value={s.counted === null ? "—" : sar(s.counted)}
            delta={s.counted === null ? t("kNotCounted") : t("kBy", { name: firstOf(s.count?.by ?? s.cashier) })}
            deltaTone="neutral"
            caption={s.handed_over_at ? when(s.handed_over_at) : t("kOpenNow")}
          />
          <StatCard
            icon="warning-2"
            tile={diff && diff < 0 ? "destructive" : diff ? "warning" : "success"}
            label={t("kDifference")}
            value={diff === null ? "—" : plus(diff)}
            delta={diff === null ? undefined : diff < 0 ? t("kShort") : diff > 0 ? t("kOver") : t("kMatches")}
            deltaTone={diff && diff < 0 ? "destructive" : diff ? "warning" : "success"}
            caption={diff === null ? undefined : s.note_over !== null && Math.abs(diff) > s.note_over ? t("kNeedsNote", { n: num(riyals(s.note_over)) }) : t("kNoNote")}
          />
          <StatCard icon="card" tile="accent" label={t("kCards")} value={sar(s.cards.amount)} delta={t("kPayments", { n: num(s.cards.count) })} deltaTone="neutral" caption={tc("thirdParty")} />
        </div>
        <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
          <CountCard shift={s} when={when} onRecount={() => setDlg("recount")} />
          <div data-flow="tr-ho-adds" className="h-full">
            <Card
              title={t("adds")}
              description={<bdi>{open || !s.handed_over_at ? t("addsSubOpen", { no: s.no, from: when(s.opened_at) }) : t("addsSub", { no: s.no, from: when(s.opened_at), to: when(s.handed_over_at) })}</bdi>}
              className="h-full"
            >
              <ul className="flex flex-col">
                <li className="hidden items-center justify-between border-b pb-2 text-xs text-muted-foreground xl:flex">
                  <span>{t("item")}</span>
                  <span>{t("amount")}</span>
                </li>
                {before.map((r) => (
                  <SumRow key={r.key} row={r} />
                ))}
                <PaymentsOut key={`${s.id}.${s.outs.total}`} shift={s} />
                {after.map((r) => (
                  <SumRow key={r.key} row={r} />
                ))}
              </ul>
              {s.cashier_note && (
                <p className="rounded-lg bg-muted px-3 py-2 text-sm break-words whitespace-pre-line text-foreground">
                  <bdi>{t("cashierNote", { name: firstOf(s.cashier), note: s.cashier_note })}</bdi>
                </p>
              )}
              {s.review_note && (
                <p className="rounded-lg bg-accent px-3 py-2 text-sm break-words whitespace-pre-line text-foreground">
                  <bdi>{s.review_note}</bdi>
                </p>
              )}
              {s.notes.map((n) => (
                <div key={n.id} className="flex flex-col gap-0.5 rounded-lg bg-accent px-3 py-2">
                  <p className="text-sm break-words whitespace-pre-line text-foreground">
                    <bdi>{n.text}</bdi>
                  </p>
                  <span className="text-xs text-muted-foreground">{`${who(n.by)} · ${when(n.at)}`}</span>
                </div>
              ))}
              {s.can.note && <AddNote shift={s} onChange={onChange} />}
            </Card>
          </div>
        </div>
      </PageContainer>
      {dlg === "hand" && <HandOverLive {...dialog} />}
      {dlg === "accept" && <AcceptLive {...dialog} />}
      {(dlg === "return" || dlg === "recount") && <ReturnLive {...dialog} recount={dlg === "recount"} />}
    </>
  )
}

/* ------------------------------------------------------------------ cash count */

function CountCard({ shift: s, when, onRecount }: { shift: ApiTreasuryHandover; when: (iso: string) => string; onRecount: () => void }) {
  const t = useTranslations("treasury.handover")
  const { sar, who, firstOf } = useLiveText()
  if (s.counted === null || !s.count)
    return (
      <Card title={t("count")} className="h-full">
        <p className="py-6 text-sm text-muted-foreground">{t("notCountedYet", { name: firstOf(s.cashier) })}</p>
      </Card>
    )
  const typed = s.count.lines
  const lines = COUNT_LINES.map((value) => {
    const qty = typed.find((l) => l.value === value)?.qty ?? 0
    const coins = value === 1
    // The coins line is counted by its amount, so both columns print riyals.
    return { value, coins, label: coins ? t("coinsLabel") : sar(value), qty: coins ? num(riyals(qty), qty % 100 ? 2 : 0) : num(qty), amount: sar(value * qty) }
  })
  return (
    <Card title={t("count")} description={t("countedBy", { name: who(s.count.by), time: when(s.count.at) })} className="h-full">
      <Table head={[t("note"), t("countCol"), t("amount")]} cols={[undefined, "w-[22%]", "w-[28%]"]}>
        {lines.map((n) => (
          <tr key={n.value}>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm text-foreground">
                  <bdi>{n.label}</bdi>
                </span>
                <span className="text-xs text-muted-foreground">{n.coins ? t("coins") : t("notes")}</span>
              </div>
            </td>
            <td className={cn(TD, "tabular-nums text-muted-foreground")}>{n.qty}</td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums text-foreground")}>{n.amount}</td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {lines.map((n) => (
          <li key={n.value} className="flex items-center justify-between gap-3 border-b py-3 text-sm last:border-b-0">
            <span className="text-foreground">
              <bdi>{n.label}</bdi>
            </span>
            <span className="tabular-nums text-muted-foreground">
              <bdi>{`${n.qty} · ${n.amount}`}</bdi>
            </span>
          </li>
        ))}
      </MobileList>
      <footer className="mt-auto flex flex-col gap-3 xl:flex-row xl:items-center">
        <span className="flex-1 text-sm font-medium text-foreground">
          <bdi>{t("total", { amount: sar(s.counted) })}</bdi>
        </span>
        {s.can.return && (
          <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={onRecount}>
            {t("recount")}
          </Button>
        )}
      </footer>
    </Card>
  )
}

/* ------------------------------------------------------------------ how it adds up */

function SumRow({ row: r }: { row: Row }) {
  return (
    <li className={cn("flex items-center gap-3 border-b py-2.5 last:border-b-0", r.strong && "-mx-2 bg-muted/40 px-2")}>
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
  )
}

/** One line for each payment out; the shift brings the first twenty, Show more reads the next. */
function PaymentsOut({ shift: s }: { shift: ApiTreasuryHandover }) {
  const t = useTranslations("treasury.handover")
  const th = useTranslations("treasury.handoverLive")
  const ta = useTranslations("treasury.actions")
  const { minus } = useLiveText()
  const [more, setMore] = React.useState<{ rows: ApiTreasuryOut[]; page: number }>({ rows: [], page: 1 })
  const [loading, setLoading] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const rows = [...s.outs.data, ...more.rows]
  const labels: Record<string, string> = { refund: th("outRefund"), float_out: th("outFloat") }

  const showMore = () => {
    setLoading(true)
    setFailed(false)
    getTreasuryPaymentsOut(s.no, more.page + 1).then(
      (res) => {
        setMore((m) => ({ rows: [...m.rows, ...res.data], page: res.page }))
        setLoading(false)
      },
      () => {
        setFailed(true)
        setLoading(false)
      }
    )
  }

  return (
    <>
      {rows.map((p) => (
        <SumRow key={p.id} row={{ key: String(p.id), label: t("paidOut"), sub: [p.ref, labels[p.kind]].filter(Boolean).join(" · "), amount: minus(riyals(-p.amount)) }} />
      ))}
      {more.page < s.outs.last_page && (
        <li className="flex items-center gap-3 border-b py-2.5">
          <span role={failed ? "alert" : undefined} className="flex-1 text-xs text-muted-foreground">
            {failed ? th("outsFailed") : ""}
          </span>
          <Button variant="outline" size="sm" onClick={showMore} loading={loading}>
            {!loading && <Icon name="add" size={16} />}
            {ta("showMore")}
          </Button>
        </li>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ notes */

function AddNote({ shift: s, onChange }: { shift: ApiTreasuryHandover; onChange: (s: ApiTreasuryHandover) => void }) {
  const t = useTranslations("treasury.handover")
  const th = useTranslations("treasury.handoverLive")
  const ta = useTranslations("treasury.actions")
  const [noting, setNoting] = React.useState(false)
  const [note, setNote] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const save = () => {
    const text = note.trim()
    if (!text || saving) return
    setSaving(true)
    addTreasuryShiftNote(s.no, text).then(
      (res) => {
        setSaving(false)
        setNoting(false)
        setNote("")
        onChange(res.data)
        toast.success(t("noteSaved"), { description: t("noteSavedSub", { no: s.no }) })
      },
      () => {
        setSaving(false)
        toast.error(th("failed"), { description: th("failedText"), retry: save })
      }
    )
  }
  if (!noting)
    return (
      <Button variant="outline" size="sm" className="mt-auto w-full xl:w-fit" onClick={() => setNoting(true)}>
        <Icon name="edit-2" size={16} />
        {t("addNote")}
      </Button>
    )
  return (
    <div className="flex flex-col gap-2">
      <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("yourNote")} aria-label={t("yourNote")} autoFocus />
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={!note.trim()} loading={saving}>
          {t("saveNote")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setNoting(false)}>
          {ta("cancel")}
        </Button>
      </div>
    </div>
  )
}
