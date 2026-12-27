"use client"

import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { ApiError, type ApiHomecareService } from "@/lib/api"
import { ltrRun } from "./parts"

const RIYADH = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" })
/** "14:05" on the clinic's clock. */
export const hhmm = (at: string | Date) => RIYADH.format(new Date(at))
/** "2027-01-06" on the clinic's clock. */
export const dayOf = (at: string | Date) => DAY.format(new Date(at))
/** The day of a date field (local midnight) as the API writes it. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
/** An API day as a date field reads it. */
export const fieldDay = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
export const validTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

/** The first letters of the first two names. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0]?.toUpperCase() ?? "")
    .join("")

const SERVICE = { ecg: "ecg", defib: "defib", iv_pump: "ivPump", ventilator: "ventilator", nebuliser: "nebuliser", lab_cold_box: "labColdBox", vaccine_cold_box: "vaccineColdBox", wound_kit: "woundKit" } as const satisfies Record<Exclude<ApiHomecareService, "oxygen">, string>
export const SERVICES: ApiHomecareService[] = ["ecg", "defib", "oxygen", "iv_pump", "ventilator", "nebuliser", "lab_cold_box", "vaccine_cold_box", "wound_kit"]

/** Texts shared by the Home care screens on the API. */
export function useHcLive() {
  const t = useTranslations("homeCare")
  const tl = useTranslations("homeCare.live")
  const ar = useLocale() === "ar"
  const d = useDates()
  const name = (p: { name_en: string | null; name_ar: string | null } | null | undefined) => (ar ? p?.name_ar || p?.name_en : p?.name_en || p?.name_ar) ?? "—"
  const service = (s: ApiHomecareService) => (s === "oxygen" ? tl("oxygen") : t(`service.${SERVICE[s]}`))
  /** "14:05", or "7 Jan, 14:05" when it is another day. */
  const when = (at: string) => (dayOf(at) === dayOf(new Date()) ? ltrRun(hhmm(at)) : `${d.dayMonth(dayOf(at))} ${ltrRun(hhmm(at))}`)

  /** What a refused save says; null for an error the user can only try again. */
  const refusal = (e: unknown): string | null => {
    if (!(e instanceof ApiError)) return null
    const x = e.details ?? {}
    const who = name({ name_en: typeof x.name_en === "string" ? x.name_en : null, name_ar: typeof x.name_ar === "string" ? x.name_ar : null })
    const licence = x.licence === "driving" ? "driving" : "scfhs"
    switch (e.reason) {
      case "homecare_plate_taken":
        return tl("refused.plate")
      case "homecare_changed_meanwhile":
        return tl("refused.changed")
      case "homecare_crew_incomplete":
        return tl("refused.incomplete")
      case "homecare_crew_not_available":
        return tl("refused.notAvailable")
      case "homecare_licence_missing":
        return tl(`refused.missing.${licence}`, { name: who })
      case "homecare_licence_ended":
        return t("ambulances.licenceEnded", { name: who, date: typeof x.expires === "string" ? d.short(x.expires) : "—" })
      case "homecare_crew_busy":
        return tl("refused.busy", { name: who, unit: ltrRun(String(x.unit ?? "")) })
      case "homecare_no_shift":
        return tl("refused.noShift")
      case "homecare_check_incomplete":
        return tl("refused.check")
      case "homecare_in_maintenance":
        return tl("refused.inMaintenance")
      case "homecare_not_in_maintenance":
        return tl("refused.notInMaintenance")
      default:
        return null
    }
  }
  return { t, tl, ar, d, name, service, when, refusal }
}
