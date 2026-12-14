"use client"

import { useLocale, useTranslations } from "next-intl"

import { useLive } from "./live"
import { patientOf } from "./data"
import { clock, windowText } from "./rules"
import type { Bi, Clock, NeedKey, Visit } from "./types"

/** Locale helpers shared by the Home care screens. */
export function useHc() {
  const locale = useLocale()
  const ar = locale === "ar"
  const t = useTranslations("homeCare")
  const b = (v: Bi) => (ar ? v.ar : v.en)
  const p = (v: Pick<Visit, "patientId">) => patientOf(v.patientId)!
  const name = (v: Pick<Visit, "patientId">) => b(p(v).name)
  const first = (v: Pick<Visit, "patientId">) => b(p(v).name).split(" ")[0]
  /** "8 y" / «8 سنوات». */
  const age = (v: Pick<Visit, "patientId">) => t("age", { n: p(v).ageYears })
  const need = (n: NeedKey) => t(`need.${n}`)
  const needs = (list: NeedKey[]) => list.map(need).join(" · ")
  const time = (c: Clock | undefined) => (c === undefined ? "—" : clock(c))
  const win = windowText
  return { locale, ar, t, b, p, name, first, age, need, needs, time, win }
}

/** The live demo clock, whole minutes. */
export function useNow() {
  return Math.floor(useLive().now)
}
