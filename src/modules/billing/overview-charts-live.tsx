"use client"

import { useLocale, useTranslations } from "next-intl"
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts"

import { dateFormatter, useDates } from "@/i18n/dates"
import { useMediaQuery } from "@/hooks/use-media-query"
import type { ApiOverviewMoney } from "@/lib/api"
import { StatusBadge } from "@/components/ds/status-badge"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { num, useMoney } from "./money"
import { Card } from "./overview-card"
import { moneyTicks, payerShares } from "./overview-rules"
import { ltrRun } from "./parts"

/* Billing › Overview on the API: Money in and Who paid this month, as drawn (overview-charts.tsx), with the server's figures. */

/** X axis tick: "Sun / 15" when wide; the date only (today = "Today") when compact. Today is in primary. */
function DayTick({ x, y, payload, today, wide, weekday, todayLabel }: { x?: number; y?: number; payload?: { value: string }; today: string; wide: boolean; weekday: (iso: string) => string; todayLabel: string }) {
  const iso = payload?.value ?? ""
  const isToday = iso === today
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

const TODAY_PATIENTS = "color-mix(in oklab, var(--chart-1) 32%, var(--card))"
const TODAY_INSURERS = "color-mix(in oklab, var(--chart-1) 18%, var(--card))"
const MONEY_CONFIG = {
  patients: { label: "Patients", color: "var(--chart-1)" },
  insurers: { label: "Insurers", color: "var(--chart-2)" },
} satisfies ChartConfig

/** Money in: the total, the change and one stacked bar per working day. The scale follows the real amounts. */
export function MoneyInLive({ money, today }: { money: ApiOverviewMoney; today: string }) {
  const t = useTranslations("billing.overview.money")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const ar = locale === "ar"
  const sar = useMoney()
  const dates = useDates()
  const g = dateFormatter(locale, "gregory")
  const wide = useMediaQuery("(min-width: 1280px)")
  const data = money.days.map((d) => ({ day: d.date, patients: d.patients / 1000, insurers: d.insurers / 1000, d }))
  const ticks = moneyTicks(money.days)
  const labels = ticks.map((n) => num(n, 3))
  // "الأحد" → "أحد" (the design's short Arabic weekdays).
  const weekday = (iso: string) => g.weekdayShort(iso).replace(/^ال/, "")
  const whole = (n: number) => sar(Math.round(n), { whole: true })
  const insurersPaid = money.days.some((d) => d.insurers !== 0)
  const change = money.change_pct

  return (
    <Card id="bill-money" title={t("title")} text={t("text")} className="xl:h-full">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-2xl font-semibold text-foreground tabular-nums">
            <bdi>{whole(money.total)}</bdi>
          </p>
          <p className="text-xs text-muted-foreground">{t("total")}</p>
        </div>
        {change !== null && (
          <StatusBadge tone={change >= 0 ? "success" : "destructive"}>
            <bdi>{t(change >= 0 ? "up" : "down", { pct: Math.abs(change) })}</bdi>
          </StatusBadge>
        )}
      </div>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {[
          ["var(--chart-1)", t("patients")],
          // Insurers pay through NPHIES: until it is connected their part is empty, and says why.
          ["var(--chart-2)", insurersPaid ? t("insurers") : `${t("insurers")} · ${tc("thirdParty")}`],
          [TODAY_PATIENTS, t("today")],
        ].map(([c, l]) => (
          <li key={l} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: c }} />
            {l}
          </li>
        ))}
      </ul>
      <div role="img" aria-label={t("chartLabel")} className="relative h-60 xl:h-auto xl:min-h-[200px] xl:flex-1">
        <ChartContainer config={MONEY_CONFIG} className="absolute inset-0 aspect-auto h-full w-full">
          <BarChart data={data} stackOffset="sign" margin={{ top: 4, right: ar ? 0 : 16, bottom: 0, left: ar ? 16 : 0 }} barCategoryGap={wide ? "28%" : "22%"} accessibilityLayer>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="day" tickLine={false} axisLine={false} interval={0} height={wide ? 40 : 24} reversed={ar} tick={<DayTick today={today} wide={wide} weekday={weekday} todayLabel={t("todayTick")} />} />
            <YAxis
              domain={[ticks[0], ticks[ticks.length - 1]]}
              ticks={ticks}
              tickFormatter={(n: number) => num(n, 3)}
              tickLine={false}
              axisLine={false}
              width={Math.max(28, 10 + 7 * Math.max(...labels.map((l) => l.length)))}
              orientation={ar ? "right" : "left"}
              tickMargin={4}
            />
            <ChartTooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null
                const { d } = payload[0].payload as (typeof data)[number]
                const day = `${dates.dayMonth(d.date)} ${dates.year(d.date)}`
                return (
                  <div className="grid min-w-40 gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                    <p className="font-medium text-foreground">{d.date === today ? `${day} · ${t("today")}` : day}</p>
                    {(
                      [
                        ["var(--chart-1)", t("patients"), d.patients],
                        ["var(--chart-2)", t("insurers"), d.insurers],
                      ] as const
                    ).map(([c, l, v]) => (
                      <p key={l} className="flex items-center gap-2 text-muted-foreground">
                        <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: c }} />
                        <span className="flex-1">{l}</span>
                        <span className="font-medium text-foreground tabular-nums">{whole(v)}</span>
                      </p>
                    ))}
                    <p className="flex items-center gap-2 border-t pt-1.5 text-muted-foreground">
                      <span className="flex-1">{t("tipTotal")}</span>
                      <span className="font-medium text-foreground tabular-nums">{whole(d.patients + d.insurers)}</span>
                    </p>
                  </div>
                )
              }}
            />
            <Bar dataKey="patients" stackId="a" fill="var(--color-patients)" radius={insurersPaid ? 0 : [4, 4, 0, 0]} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.day} fill={d.day === today ? TODAY_PATIENTS : "var(--color-patients)"} />
              ))}
            </Bar>
            <Bar dataKey="insurers" stackId="a" fill="var(--color-insurers)" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.day} fill={d.day === today ? TODAY_INSURERS : "var(--color-insurers)"} />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      </div>
      <p className="text-xs text-muted-foreground">{t("foot", { month: g.monthName(today) })}</p>
    </Card>
  )
}

const PAYER_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"]

/** Who paid this month: a donut of the month's money in by payer, the total in the middle, and the rows under it. */
export function PayerMixLive({ month }: { month: ApiOverviewMoney["month"] }) {
  const t = useTranslations("billing.overview.payers")
  const tm = useTranslations("billing.overview.money")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const sar = useMoney()
  const g = dateFormatter(locale, "gregory")
  const rows = payerShares(month).map((p, i) => ({
    ...p,
    label: p.key === "patients" ? t("patients") : p.key === "other" ? t("other") : ((locale === "ar" ? p.name?.ar : p.name?.en) ?? p.key),
    color: p.key === "other" ? "var(--muted-foreground)" : PAYER_COLORS[i % PAYER_COLORS.length],
  }))
  const config = Object.fromEntries(rows.map((r) => [r.key, { label: r.label, color: r.color }])) satisfies ChartConfig
  const first = Number(month.from.slice(8, 10))
  const last = Number(month.to.slice(8, 10))
  const range = `${first === last ? last : `${first}–${last}`} ${g.month(month.to)}`
  const whole = (n: number) => sar(Math.round(n), { whole: true })
  const short = Math.abs(month.total) >= 1000 ? `${(month.total / 1000).toFixed(1)}K` : num(month.total)
  const some = rows.some((r) => r.slice > 0)

  return (
    <Card id="bill-payers" title={t("title")} text={<bdi>{t("text", { range, total: whole(month.total) })}</bdi>}>
      <div className="relative mx-auto size-44" role="img" aria-label={t("chartLabel")}>
        <ChartContainer config={config} className="aspect-square size-44">
          <PieChart>
            {/* Nothing came in yet: an empty ring, no share. */}
            <Pie data={some ? rows : [{ key: "none", slice: 1 }]} dataKey="slice" nameKey="key" innerRadius={56} outerRadius={84} paddingAngle={rows.filter((r) => r.slice > 0).length > 1 ? 1.5 : 0} startAngle={90} endAngle={-270} stroke="none" isAnimationActive={false}>
              {some ? rows.map((r) => <Cell key={r.key} fill={r.color} />) : <Cell key="none" fill="var(--muted)" />}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-semibold text-foreground tabular-nums">
            <bdi>{ltrRun(short)}</bdi>
          </span>
          <span className="text-xs text-muted-foreground">{t("unit")}</span>
        </div>
      </div>
      <ul className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2 text-sm">
            <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: r.color }} />
            <span className="min-w-0 flex-1 text-foreground">{r.label}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{whole(r.amount)}</span>
            <span className="w-9 shrink-0 text-end text-foreground tabular-nums">
              <bdi>{ltrRun(`${r.pct}%`)}</bdi>
            </span>
          </li>
        ))}
      </ul>
      {rows.length === 1 && (
        <p className="text-xs text-muted-foreground">
          {tm("insurers")} · {tc("thirdParty")}
        </p>
      )}
    </Card>
  )
}
