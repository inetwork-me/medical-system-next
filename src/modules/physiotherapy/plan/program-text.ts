"use client"

import { useTranslations } from "next-intl"

import type { ApiPhysioPrescription, ApiPhysioProgramLimits } from "@/lib/api"
import { ltrRun } from "../parts"

type Dose = { sets: number; reps: number; rest_seconds: number | null; weight_kg: number | null; times_a_day: number }

/** The words of a home program, for its cards and for the paper. */
export function useProgramText() {
  const t = useTranslations("physiotherapy.rx")
  const ta = useTranslations("physiotherapy.addEx")
  const trx = useTranslations("records.rx")
  const tp = useTranslations("patients.ov.rx")
  const n = (v: number) => ltrRun(String(v))

  /** "3 × 12 · 60 s rest · 2 kg". */
  const dose = (d: Dose) =>
    [ltrRun(`${d.sets} × ${d.reps}`), d.rest_seconds ? t("restN", { n: n(d.rest_seconds) }) : "", d.weight_kg ? t("kgN", { n: n(d.weight_kg) }) : ""].filter(Boolean).join(" · ")
  const perDay = (d: Dose) => `${ta("perDay")}: ${n(d.times_a_day)}`

  /** Why the exercise is stopped for this patient. */
  const stops = (l: ApiPhysioProgramLimits) => l.stops.map((s) => (s.code === "too_early" ? t("tooEarly", { n: n(s.week ?? 0) }) : t("notForPatient")))

  /** A dose typed as an amount, "20 mg" or "5 mg/5 ml", also inside a medicine name, with its units in the language of the screen. The rest stays as typed. */
  const typedDose = (v: string) => v.replace(/(\d\s*|\/\s*)(mcg|mg|ml|g)\b/gi, (_, before: string, unit: string) => before + t(`unit.${unit.toLowerCase() as "mg"}`))

  /** Records keeps a few fixed doses and frequencies, the patient file a typed dose and its own frequencies. */
  const medicine = (m: ApiPhysioPrescription["medicines"][number]) => {
    const key = m.frequency.replace(/_(\w)/g, (_, c: string) => c.toUpperCase())
    const capsule = /capsule/i.test(m.name_en) ? "capsule" : "tablet"
    return [
      trx.has(`dose.${capsule}.${m.dose}` as never) ? trx(`dose.${capsule}.${m.dose}` as never) : typedDose(m.dose),
      trx.has(`freq.${key}` as never) ? trx(`freq.${key}` as never) : tp.has(`freq.${key}` as never) ? tp(`freq.${key}` as never) : "",
      trx("days", { n: m.days }),
      m.instructions ?? "",
    ]
      .filter(Boolean)
      .join(" · ")
  }

  return { dose, perDay, stops, medicine, typedDose }
}
