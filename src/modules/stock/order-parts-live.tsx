"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import type { ApiStockOrderPage } from "@/lib/api"
import { formatMoney } from "@/modules/billing/money"
import { Card, KvRows } from "./parts"

/** What the order page and its receive view both show (STK-08). */

export const side = (ar: boolean, v: { name_en: string; name_ar: string }) => (ar ? v.name_ar : v.name_en)

/** The packs of a line that did not come yet. */
export const toCome = (l: ApiStockOrderPage["lines"][number]) => Math.max(0, l.qty - l.received_qty)

/** What packs of these lines cost, null when one of the costs is not known. */
export function worth(lines: ApiStockOrderPage["lines"], units: (l: ApiStockOrderPage["lines"][number]) => number): number | null {
  let halalas = 0
  for (const l of lines) {
    const n = units(l)
    if (!n) continue
    if (l.unit_cost === null) return null
    halalas += n * Math.round(l.unit_cost * 100)
  }
  return halalas / 100
}

/** "This delivery": what was ordered, what arrived and what is still to come, at cost. The back-order shows only while something is expected. */
export function DeliveryCard({ ordered, received, back }: { ordered: number | null; received: number | null; back: { units: number; value: number | null } }) {
  const t = useTranslations("stock.po")
  const locale = useLocale()
  const money = (n: number | null) => (n === null ? "—" : formatMoney(n, locale, { whole: true }))
  return (
    <Card title={t("delivery")}>
      <KvRows
        rows={[
          [t("ordered"), money(ordered)],
          [t("received"), money(received)],
          ...(back.units > 0 ? ([[t("backOrder"), money(back.value), "warning"]] as [string, string, "warning"][]) : []),
        ]}
      />
    </Card>
  )
}
