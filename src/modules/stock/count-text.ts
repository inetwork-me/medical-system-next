"use client"

import { useLocale, useTranslations } from "next-intl"

import type { ApiStockCountPerson } from "@/lib/api"
import { formatMoney } from "@/modules/billing/money"

/* Text helpers the Counts page and its dialogs share. */

/** Whole riyals from halalas, without the sign. */
export const useHalalas = () => {
  const locale = useLocale()
  return (halalas: number) => formatMoney(Math.abs(halalas) / 100, locale, { whole: true })
}

/** "Nora, Majed and Saeed" from the people of a count. */
export function usePeopleNames() {
  const t = useTranslations("stock")
  const ar = useLocale() === "ar"
  const name = (p: ApiStockCountPerson) => (ar ? (p.name_ar ?? p.name) : p.name)
  const names = (people: ApiStockCountPerson[]) => {
    const all = people.map(name)
    return all.length < 2 ? (all[0] ?? "") : t("and", { a: all.slice(0, -1).join(ar ? "، " : ", "), b: all[all.length - 1] })
  }
  return { name, names }
}

/** The text of a refusal that names an item, or null for any other failure. */
export function useItemProblem() {
  const tl = useTranslations("stock.count.live")
  const ar = useLocale() === "ar"
  return (code: string, product: { name_en: string; name_ar: string } | null | undefined) => {
    if (!product || (code !== "count_no_batch" && code !== "count_changed")) return null
    return tl(code === "count_no_batch" ? "noBatch" : "itemChanged", { product: ar ? product.name_ar : product.name_en })
  }
}
