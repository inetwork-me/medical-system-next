"use client"

import { useTranslations } from "next-intl"
import { Bar, BarChart, Cell, LabelList, XAxis } from "recharts"

import type { ApiPnlWeek } from "@/lib/api"
import { ChartContainer, type ChartConfig } from "@/components/ui/chart"
import { usePharmacyText } from "./parts"

const CONFIG = { profit: { label: "Profit", color: "var(--chart-1)" } } satisfies ChartConfig

/** Profit by week: one bar a week, the week in progress in its own colour. Loaded on this page only, with the chart code. */
export default function PnlWeeks({ weeks }: { weeks: ApiPnlWeek[] }) {
  const tp = useTranslations("pharmacy.pnl")
  const { ar } = usePharmacyText()
  const data = weeks.map((w, i) => ({ wk: i + 1, profit: Math.round(w.profit), now: w.now }))
  // A loss keeps its sign on the left of the number in Arabic too.
  const whole = (n: number) => (n < 0 ? `${ar ? "\u200E" : ""}−${(-n).toLocaleString("en-US")}` : n.toLocaleString("en-US"))
  return (
    <div role="img" aria-label={tp("week.aria", { list: data.map((d) => `${tp("week.wk", { n: d.wk })} ${whole(d.profit)}`).join(", ") })} className="relative min-h-[240px] flex-1">
      <ChartContainer config={CONFIG} className="absolute inset-0 aspect-auto h-full w-full">
        <BarChart data={data} margin={{ top: 24, right: 8, bottom: 0, left: 8 }} barCategoryGap="22%" accessibilityLayer>
          <XAxis
            dataKey="wk"
            tickLine={false}
            axisLine={false}
            interval={0}
            reversed={ar}
            tickFormatter={(v: number) => (v === data.length ? tp("week.wkNow", { n: v }) : tp("week.wk", { n: v }))}
          />
          <Bar dataKey="profit" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.wk} fill={d.now ? "var(--accent)" : "var(--color-profit)"} />
            ))}
            <LabelList dataKey="profit" position="top" className="fill-foreground text-xs font-semibold" formatter={(v: unknown) => whole(Number(v))} />
          </Bar>
        </BarChart>
      </ChartContainer>
    </div>
  )
}
