"use client"

import { useLocale, useTranslations } from "next-intl"

import { bi, type Bi } from "@/lib/mock/bi"
import { useDoctors } from "@/modules/doctors/store"
import { MODALITY, staffOf } from "./data"
import { useImagingCatalog } from "./store"
import type { ImagingExam, ImgPatient, Modality } from "./types"

/** Locale helpers shared by the Imaging screens. */
export function useImgText() {
  const locale = useLocale()
  const t = useTranslations("imaging")
  const ar = locale === "ar"
  const b = (v: Bi) => bi(v, locale)
  // Core doctors (shared roster; it exists even when the Doctors screens are off for the branch).
  const doctors = useDoctors()
  const catalog = useImagingCatalog()
  const doctorName = (key: string) => {
    const d = doctors.find((x) => x.key === key)
    return d ? b(d.name) : (staffOf(key) ? b(staffOf(key)!.name) : key)
  }
  const staffName = (key: string) => (staffOf(key) ? b(staffOf(key)!.name) : doctorName(key))
  /** "13 y" / "5 m" — "13 سنة" / "5 شهور". */
  const age = (p: Pick<ImgPatient, "ageMonths">) => (p.ageMonths < 24 ? t("age.months", { n: p.ageMonths }) : t("age.years", { n: Math.floor(p.ageMonths / 12) }))
  const examName = (e: Pick<ImagingExam, "catalogId"> | string) => {
    const code = typeof e === "string" ? e : e.catalogId
    const c = catalog.find((x) => x.code === code)
    return c ? (ar ? c.nameAr : c.nameEn) : code
  }
  const modality = (m: Modality) => b(MODALITY[m].name)
  return { locale, ar, t, b, doctorName, staffName, age, examName, modality, doctors }
}
