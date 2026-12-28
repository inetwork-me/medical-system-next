"use client"

import { useLocale, useTranslations } from "next-intl"

import type { ApiSaleWarning } from "@/lib/api"

/** What a warning of the check says, in the user's language. */
export function useWarningText() {
  const t = useTranslations("pharmacy.counter.live")
  const ar = useLocale() === "ar"
  return (w: ApiSaleWarning) =>
    w.kind === "allergy" ? t("allergy", { name: ar ? w.name_ar : w.name_en, allergy: w.allergy }) : [ar ? w.text_ar : w.text_en, ar ? w.advice_ar : w.advice_en].filter(Boolean).join(" ")
}
