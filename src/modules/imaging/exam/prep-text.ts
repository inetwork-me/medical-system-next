"use client"

import { useTranslations } from "next-intl"

import type { ApiImagingCheckAnswer, ApiImagingCheckKind, ApiImagingPrepPage } from "@/lib/api"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { ltrRun } from "../parts"
import { useApiName } from "./header-live"

/** The safety cards in words, for the page and for the printed sheet: only saved answers, with who and when. */
export function usePrepText(page: ApiImagingPrepPage) {
  const t = useTranslations("imaging.prep.check")
  const name = useApiName()
  const label: Record<ApiImagingCheckKind, string> = { identifiers: t("id"), pregnancy: t("pregnancy"), kidney: t("contrast"), allergy: t("allergy") }
  const onFile = page.clinical?.allergies.join(" · ") || null
  const egfr = (a: ApiImagingCheckAnswer) => (a.value ? ltrRun(`eGFR ${a.value}`) : t("kidneyNone"))

  const value = (kind: ApiImagingCheckKind, a: ApiImagingCheckAnswer): string | null => {
    switch (a.state) {
      case "pending":
        return t("pending")
      case "not_asked":
        return t("notAsked")
      case "not_needed":
        return t("noContrast")
      case "none_on_file":
        return "—"
      case "passed": {
        const passed = t("passed", { name: a.by ? name(a.by) : "—", reason: a.reason ?? "—" })
        const what = kind === "kidney" ? egfr(a) : kind === "allergy" ? onFile : null
        return [what, passed].filter(Boolean).join(" · ")
      }
      case "ok":
        if (kind === "pregnancy") return t("pregnancyAsked")
        if (kind === "kidney") return a.value ? t("kidney", { egfr: ltrRun(a.value) }) : t("kidneyNone")
        return kind === "allergy" ? onFile : null
    }
  }
  /** "Noura Saleh · 10:31"; a passed check has the name in its text already. */
  const who = (a: ApiImagingCheckAnswer) => [a.state !== "passed" && a.by ? name(a.by) : null, a.at ? riyadhTime(a.at) : null].filter(Boolean).join(" · ")

  /** The exams of an answer, only when the order has others with another answer. */
  const about = (answers: ApiImagingCheckAnswer[], a: ApiImagingCheckAnswer) =>
    answers.length < 2
      ? null
      : page.exams
          .filter((e) => a.exam_nos.includes(e.exam_no))
          .map((e) => name(e))
          .join(" · ")

  return { label, value, who, about }
}
