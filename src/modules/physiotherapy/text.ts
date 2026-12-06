"use client"

import { useLocale, useTranslations } from "next-intl"

import { bi, type Bi } from "@/lib/mock/bi"
import { useDoctors } from "@/modules/doctors/store"
import { therapistOf } from "./data"
import { useExercises } from "./store"
import type { PtPatient, Val } from "./types"

/** Locale helpers shared by the Physiotherapy screens. */
export function usePtText() {
  const locale = useLocale()
  const t = useTranslations("physiotherapy")
  const ar = locale === "ar"
  const b = (v: Bi) => bi(v, locale)
  // Core doctors (shared roster; it exists even when the Doctors screens are off for the branch).
  const doctors = useDoctors()
  const exercises = useExercises()
  const doctorName = (key: string) => {
    const d = doctors.find((x) => x.key === key)
    return d ? b(d.name) : therapistOf(key) ? b(therapistOf(key)!.name) : key
  }
  const staffName = (key: string) => (therapistOf(key) ? b(therapistOf(key)!.name) : doctorName(key))
  /** "42 y" / "5 m" — "42 سنة" / "5 شهور". */
  const age = (p: Pick<PtPatient, "ageMonths">) => (p.ageMonths < 24 ? t("age.months", { n: p.ageMonths }) : t("age.years", { n: Math.floor(p.ageMonths / 12) }))
  const exName = (code: string) => {
    const e = exercises.find((x) => x.code === code)
    return e ? (ar ? e.nameAr : e.nameEn) : code
  }
  const val = (v: Val) => (typeof v === "number" ? String(v) : b(v))
  return { locale, ar, t, b, doctorName, staffName, age, exName, val, doctors, exercises }
}
