"use client"

import { useTranslations } from "next-intl"

import type { Contract } from "./data"
import { useBillText } from "./text"

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * How a contract is named in sentences (design v9.3): a partner contract by what the partner does — "Reference lab
 * contract" / "عقد مختبر مرجعي", short "Reference lab" — and an insurer agreement as "Provider agreement".
 */
export function useContractTitle() {
  const t = useTranslations("billing.contract")
  const ts = useTranslations("billing.sign")
  const { b } = useBillText()
  return (c: Contract) => {
    if (c.kind === "partner") {
      const detail = b(c.kindDetail)
      return { title: t("kindTitleDetail", { detail: capitalize(detail) }), lower: t("kindTitleDetail", { detail }), short: capitalize(detail) }
    }
    return { title: t("kindTitle.insurer"), lower: ts("kindLower.insurer"), short: ts("kindShort.insurer") }
  }
}
