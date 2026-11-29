"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts"

import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/hooks/use-media-query"
import { Link } from "@/i18n/navigation"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { StatusBadge } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { BILL_TODAY, MONEY_IN_DAYS, MONEY_IN_PREVIOUS, MONEY_IN_TODAY_PATIENTS, MONTH_PAID_TOTAL, PATIENTS_PAID_SHARE, CONTRACT_ENDING_DAYS, daysBetween, type Contract } from "./data"
import { CONTRACTS_HREF, newContractHref } from "./href"
import { formatMoney, round2 } from "./money"
import { InitialsTile, ltrRun } from "./parts"
import { canDraft } from "./roles"
import { contractStatus } from "./rules"
import { useAllContracts, useBillRole, useInsurers, useInvoices } from "./store"
import { useBillText } from "./text"
import { COLLECTED } from "./data"

/*
 * Billing › Overview cards (design v9.6 — "one chart per card"): Widget / Bill Money In (stacked daily income),
 * Widget / Bill Payer Mix (who paid this month, donut), Widget / Bill Contracts Status (split bar + counts) and
 * Widget / Bill Renewals (next contracts to end) — v9.6.1 split the old Contracts glance in two.
 */

/** Card shell shared by the three widgets. */
function Card({ id, title, text, action, children, className }: { id: string; title: string; text: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5", className)}>
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={id} className="text-lg font-semibold text-foreground">
            {title}
          </h2>
          <p className="text-xs text-muted-foreground">{text}</p>
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

/* ------------------------------------------------------------------ Money in */

/** X axis tick: "Sun / 15" when wide; the date only (today = "Today") when compact. Today is in primary. */
function DayTick({ x, y, payload, wide, weekday, todayLabel }: { x?: number; y?: number; payload?: { value: string }; wide: boolean; weekday: (iso: string) => string; todayLabel: string }) {
  const iso = payload?.value ?? ""
  const isToday = iso === BILL_TODAY
  const dayNo = String(Number(iso.slice(8, 10)))
  return (
    <text x={x} y={(y ?? 0) + 4} textAnchor="middle" fontSize={12} className={isToday ? "fill-primary" : "fill-muted-foreground"}>
      {wide ? (
        <>
          <tspan x={x} dy="0.71em">
            {weekday(iso)}
          </tspan>
          <tspan x={x} dy="1.3em">
            {dayNo}
          </tspan>
        </>
      ) : (
        <tspan x={x} dy="0.71em">
          {isToday ? todayLabel : dayNo}
        </tspan>
      )}
    </text>
  )
}

/** Collected today = the day's takings before this session + the payments recorded in it today. */
function useCollectedToday() {
  const invoices = useInvoices()
  const session = invoices.flatMap((i) => i.payments).filter((p) => p.at.slice(0, 10) === BILL_TODAY)
  return round2(COLLECTED.today + session.reduce((s, p) => s + p.amount, 0))
}

const TODAY_PATIENTS = "color-mix(in oklab, var(--chart-1) 32%, var(--card))"
const TODAY_INSURERS = "color-mix(in oklab, var(--chart-1) 18%, var(--card))"
const MONEY_CONFIG = {
  patients: { label: "Patients", color: "var(--chart-1)" },
  insurers: { label: "Insurers", color: "var(--chart-2)" },
} satisfies ChartConfig

/**
 * Widget / Bill Money In: total for the period with the change vs the 2 weeks before, the legend, and a stacked bar per
 * working day (patients at the bottom, insurers on top) for the last 10 working days. Today's bar is lighter (the day
 * isn't finished). X axis: weekday + date on desktop; date only (today = "Today") on tablet and mobile. Tooltip: date, both
 * parts and the total. RTL: newest day on the left, axis on the right.
 */
export function MoneyIn() {
  const t = useTranslations("billing.overview.money")
  const { locale, ar, date } = useBillText()
  const today = useCollectedToday()
  // Weekday + date on desktop; the date only on tablet and mobile (design v9.6).
  const wide = useMediaQuery("(min-width: 1280px)")
  const todayK = round2(today / 1000)
  const todayPatients = round2(todayK * MONEY_IN_TODAY_PATIENTS)
  const data = [...MONEY_IN_DAYS, { day: BILL_TODAY, patients: todayPatients, insurers: round2(todayK - todayPatients) }]
  const total = Math.round(data.reduce((s, d) => s + (d.patients + d.insurers) * 1000, 0) / 100) * 100
  const change = Math.round((total / MONEY_IN_PREVIOUS - 1) * 100)
  const wd = new Intl.DateTimeFormat(ar ? "ar" : "en-US", { weekday: "short" })
  // "الأحد" → "أحد" (the design's short Arabic weekdays).
  const weekday = (iso: string) => wd.format(new Date(`${iso}T12:00`)).replace(/^ال/, "")
  const month = new Intl.DateTimeFormat(ar ? "ar" : "en-US", { month: "long" }).format(new Date(`${BILL_TODAY}T12:00`))
  const money = (k: number) => formatMoney(Math.round(k * 1000), locale, { whole: true })

  return (
    <Card id="bill-money" title={t("title")} text={t("text")} className="xl:h-full">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-2xl font-semibold text-foreground tabular-nums">{formatMoney(total, locale, { whole: true })}</p>
          <p className="text-xs text-muted-foreground">{t("total")}</p>
        </div>
        <StatusBadge tone={change >= 0 ? "success" : "destructive"}>
          <bdi>{t(change >= 0 ? "up" : "down", { pct: Math.abs(change) })}</bdi>
        </StatusBadge>
      </div>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {[
          ["var(--chart-1)", t("patients")],
          ["var(--chart-2)", t("insurers")],
          [TODAY_PATIENTS, t("today")],
        ].map(([c, l]) => (
          <li key={l} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: c }} />
            {l}
          </li>
        ))}
      </ul>
      <div role="img" aria-label={t("chartLabel")} className="relative h-60 xl:h-auto xl:min-h-[200px] xl:flex-1">
        <ChartContainer config={MONEY_CONFIG} className="absolute inset-0 aspect-auto h-full w-full">
          <BarChart data={data} margin={{ top: 4, right: ar ? 0 : 16, bottom: 0, left: ar ? 16 : 0 }} barCategoryGap={wide ? "28%" : "22%"} accessibilityLayer>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="day" tickLine={false} axisLine={false} interval={0} height={wide ? 40 : 24} reversed={ar} tick={<DayTick wide={wide} weekday={weekday} todayLabel={t("todayTick")} />} />
            <YAxis domain={[0, 50]} ticks={[0, 10, 20, 30, 40, 50]} tickLine={false} axisLine={false} width={28} orientation={ar ? "right" : "left"} tickMargin={4} />
            <ChartTooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null
                const d = payload[0].payload as (typeof data)[number]
                return (
                  <div className="grid min-w-40 gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                    <p className="font-medium text-foreground">{d.day === BILL_TODAY ? `${date(d.day)} · ${t("today")}` : date(d.day)}</p>
                    {(
                      [
                        ["var(--chart-1)", t("patients"), d.patients],
                        ["var(--chart-2)", t("insurers"), d.insurers],
                      ] as const
                    ).map(([c, l, v]) => (
                      <p key={l} className="flex items-center gap-2 text-muted-foreground">
                        <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: c }} />
                        <span className="flex-1">{l}</span>
                        <span className="font-medium text-foreground tabular-nums">{money(v)}</span>
                      </p>
                    ))}
                    <p className="flex items-center gap-2 border-t pt-1.5 text-muted-foreground">
                      <span className="flex-1">{t("tipTotal")}</span>
                      <span className="font-medium text-foreground tabular-nums">{money(d.patients + d.insurers)}</span>
                    </p>
                  </div>
                )
              }}
            />
            <Bar dataKey="patients" stackId="a" fill="var(--color-patients)" isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.day} fill={d.day === BILL_TODAY ? TODAY_PATIENTS : "var(--color-patients)"} />
              ))}
            </Bar>
            <Bar dataKey="insurers" stackId="a" fill="var(--color-insurers)" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.day} fill={d.day === BILL_TODAY ? TODAY_INSURERS : "var(--color-insurers)"} />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      </div>
      <p className="text-xs text-muted-foreground">{t("foot", { month })}</p>
    </Card>
  )
}

/* ------------------------------------------------------------------ Who paid this month */

const PAYER_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"]

/**
 * Widget / Bill Payer Mix: a donut of this month's money by payer — patients (cash and cards), each insurer by its
 * share, and other insurers for the rest — with the total in the middle and swatch · payer · amount · % under it.
 */
export function PayerMix() {
  const t = useTranslations("billing.overview.payers")
  const { b, locale, ar } = useBillText()
  const insurers = useInsurers()
  const listed = [
    { key: "patients", label: t("patients"), pct: PATIENTS_PAID_SHARE },
    ...insurers.filter((i) => i.paidShare > 0).map((i) => ({ key: i.id, label: b(i.name), pct: i.paidShare })),
  ].sort((a, z) => z.pct - a.pct)
  const rest = 100 - listed.reduce((s, p) => s + p.pct, 0)
  const rows = [
    ...listed.map((p, i) => ({ ...p, color: PAYER_COLORS[i % PAYER_COLORS.length] })),
    ...(rest > 0 ? [{ key: "other", label: t("other"), pct: rest, color: "var(--muted-foreground)" }] : []),
  ].map((p) => ({ ...p, amount: Math.round((MONTH_PAID_TOTAL * p.pct) / 100 / 10) * 10 }))
  const config = Object.fromEntries(rows.map((r) => [r.key, { label: r.label, color: r.color }])) satisfies ChartConfig
  const dm = new Intl.DateTimeFormat(ar ? "ar" : "en-GB", { month: "short" })
  const range = `1–${Number(BILL_TODAY.slice(8, 10))} ${dm.format(new Date(`${BILL_TODAY}T12:00`))}`
  const short = `${(MONTH_PAID_TOTAL / 1000).toFixed(1)}K`

  return (
    <Card id="bill-payers" title={t("title")} text={<bdi>{t("text", { range, total: formatMoney(MONTH_PAID_TOTAL, locale, { whole: true }) })}</bdi>}>
      <div className="relative mx-auto size-44" role="img" aria-label={t("chartLabel")}>
        <ChartContainer config={config} className="aspect-square size-44">
          <PieChart>
            <Pie data={rows} dataKey="pct" nameKey="key" innerRadius={56} outerRadius={84} paddingAngle={1.5} startAngle={90} endAngle={-270} stroke="none" isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.key} fill={r.color} />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-semibold text-foreground tabular-nums">{short}</span>
          <span className="text-xs text-muted-foreground">{t("unit")}</span>
        </div>
      </div>
      <ul className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2 text-sm">
            <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: r.color }} />
            <span className="min-w-0 flex-1 text-foreground">{r.label}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{formatMoney(r.amount, locale, { whole: true })}</span>
            <span className="w-9 shrink-0 text-end text-foreground tabular-nums">
              <bdi>{ltrRun(`${r.pct}%`)}</bdi>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/* ------------------------------------------------------------------ Contracts glance */

/**
 * Widget / Bill Contracts Glance: "Where they stand" — a split bar of active · to sign · ending in 90 days · drafts with
 * their counts — and "Renewals coming up": the 3 active contracts that end first, with the time left (days inside
 * the 90-day window, months after) and Renew (New contract with the same type) for the ones ending. Built from the
 * contracts' statuses and end dates.
 */
/** Live contracts with their status (ended ones left out) — shared by the Contracts and Renewals cards. */
function useLiveContracts() {
  const all = useAllContracts()
  return all.map((c) => ({ c, s: contractStatus(c) })).filter((x) => x.s !== "ended")
}

/** Widget / Bill Contracts Status: where the contracts stand — split bar, then the 4 counts. */
export function ContractsStatus() {
  const t = useTranslations("billing.overview.glance")
  const live = useLiveContracts()
  const count = (pick: (s: string) => boolean) => live.filter((x) => pick(x.s)).length
  const parts = [
    { key: "active", n: count((s) => s === "signed"), color: "bg-success", label: t("active") },
    { key: "toSign", n: count((s) => s === "awaitingYou" || s === "awaitingThem"), color: "bg-warning", label: t("toSign") },
    { key: "ending", n: count((s) => s === "ending"), color: "bg-destructive", label: t("ending", { days: CONTRACT_ENDING_DAYS }) },
    { key: "drafts", n: count((s) => s === "draft"), color: "bg-muted-foreground", label: t("drafts") },
  ]

  return (
    <Card
      id="bill-contracts"
      title={t("title")}
      text={t("text", { n: live.length })}
      action={
        <Button variant="outline" size="sm" asChild className="shrink-0">
          <Link href={CONTRACTS_HREF}>{t("all")}</Link>
        </Button>
      }
    >
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${p.n}`).join(" · ")}>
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

/** Widget / Bill Renewals: the next contracts to end, from their end dates; Renew only inside the ending window. */
export function Renewals() {
  const t = useTranslations("billing.overview.glance")
  const { b, date } = useBillText()
  const role = useBillRole()
  const renewals = useLiveContracts()
    .filter((x) => x.s === "signed" || x.s === "ending")
    .map((x) => ({ c: x.c, left: daysBetween(BILL_TODAY, x.c.end) }))
    .sort((a, z) => a.left - z.left)
    .slice(0, RENEWALS_SHOWN)
  const leftText = (left: number) => (left <= CONTRACT_ENDING_DAYS ? t("days", { n: left }) : t("months", { n: Math.round(left / 30.44) }))
  const tone = (left: number) => (left <= 60 ? "destructive" : left <= CONTRACT_ENDING_DAYS ? "warning" : "neutral")

  return (
    <Card id="bill-renewals" title={t("renewals")} text={t("renewalsText", { n: RENEWALS_SHOWN })}>
      {renewals.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col">
          {renewals.map(({ c, left }) => (
            <RenewalRow key={c.no} c={c} leftText={leftText(left)} tone={tone(left)} canRenew={left <= CONTRACT_ENDING_DAYS && canDraft(role, c.kind)} label={t("renew")} aria={t("renewLabel", { name: b(c.party.name) })} ends={t("ends", { type: b(c.party.role), date: date(c.end) })} name={b(c.party.name)} />
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Logo · name, "type · ends <date>" and the time-left badge under them · Renew at the end. */
function RenewalRow({
  c,
  name,
  ends,
  leftText,
  tone,
  canRenew,
  label,
  aria,
}: {
  c: Contract
  name: string
  ends: string
  leftText: string
  tone: "destructive" | "warning" | "neutral"
  canRenew: boolean
  label: string
  aria: string
}) {
  return (
    <li className="flex items-start gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
      <InitialsTile initials={c.party.initials} />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className="text-sm text-foreground">{name}</span>
        <span className="text-xs text-muted-foreground">{ends}</span>
        <StatusBadge tone={tone} className="mt-0.5">
          {leftText}
        </StatusBadge>
      </div>
      {canRenew && (
        <Button variant="outline" size="sm" asChild className="shrink-0">
          <Link href={newContractHref(c.kind)} aria-label={aria}>
            {label}
          </Link>
        </Button>
      )}
    </li>
  )
}
