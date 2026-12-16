"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { bi, type Bi } from "@/lib/mock/bi"
import { useDates } from "@/i18n/dates"
import { allPatients, patientDetails, type Patient } from "@/modules/patients/data"
import { addDays, doctorById, hhmm, type Appointment } from "./data"
import type { LiveAppointment } from "./store"

/* ================================================================== shared facts */

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

const byName = new Map<string, Patient>()
export function patientOf(a: Appointment): Patient | undefined {
  if (!a.patient) return undefined
  if (!byName.size) for (const p of allPatients()) byName.set(p.name.en, p)
  return byName.get(a.patient.en)
}

const GUARDIAN: Record<string, { name: Bi; mobile: string }> = { "004891": { name: { en: "Abdullah", ar: "عبدالله" }, mobile: "050 771 2045" } }
export const COPAY = 50

/** Facts the overlays show for an appointment: file, plan, guardian, who booked it and how. */
export function useFacts(a: LiveAppointment) {
  const locale = useLocale()
  const t = useTranslations("appointments")
  const dates = useDates()
  const p = patientOf(a)
  const h = hash(a.id)
  const doc = doctorById(a.doctor)
  const plan = p ? patientDetails(p).insurance : h % 3 ? { en: "Tawuniya · Class A", ar: "التعاونية · فئة A" } : null
  const shortPlan = plan ? bi(plan, locale).replace(/ · (Class|فئة) /, " ") : null
  const guardian = p ? GUARDIAN[p.id] : undefined
  const name = a.patient ? bi(a.patient, locale) : t("calendar.bookedSlot")
  // Home visits keep who booked them and how (v13.0); the rest are derived.
  const bookedOn = a.home?.bookedOn ?? addDays(a.date, -(2 + (h % 5)))
  const via = a.bookedVia ?? a.home?.bookedVia ?? (["phone", "online", "desk"] as const)[h % 3]
  return {
    p,
    doc,
    name,
    first: name.split(" ")[0],
    doctor: bi(doc.name, locale),
    clinic: bi(doc.clinic, locale),
    reason: a.reason ? bi(a.reason, locale) : "—",
    plan: shortPlan,
    guardian,
    mobile: a.home?.phone ?? guardian?.mobile ?? p?.mobile ?? `05${String(h % 100000000).padStart(8, "0").replace(/(\d)(\d{3})(\d{4})$/, "$1 $2 $3")}`,
    mrn: p?.mrn ?? String(4000 + (h % 999)).padStart(6, "0"),
    age: p?.age ?? 18 + (h % 50),
    vip: p?.tags.includes("vip") ?? h % 7 === 0,
    when: `${dates.weekdayShort(a.date)} ${dates.dayMonth(a.date)}`,
    time: hhmm(a.start),
    range: `${hhmm(a.start)}–${hhmm(a.start + a.duration)}`,
    bookedOn,
    // Booked on Nabdi: the patient booked it themselves (v13.6).
    bookedBy: a.home ? bi(a.home.bookedBy, locale) : via === "nabdi" ? name.split(" ")[0] : bi([{ en: "Reem", ar: "ريم" }, { en: "Huda", ar: "هدى" }, { en: "Sami", ar: "سامي" }][h % 3], locale),
    via,
    noShows: 1 + (h % 2),
  }
}

/** Muted key/value list (design: Details 10px radius, 12/16 rows, border between). */
export function KV({ rows, flow }: { rows: [string, React.ReactNode][]; flow?: string }) {
  return (
    <dl data-flow={flow} className="flex shrink-0 flex-col divide-y overflow-hidden rounded-lg bg-muted text-xs">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center gap-2 px-3 py-[9px]">
          <dt className="min-w-0 flex-1 text-muted-foreground">{k}</dt>
          <dd className="text-end font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
