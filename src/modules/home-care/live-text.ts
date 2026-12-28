"use client"

import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { ApiError, type ApiHomecareNeed, type ApiHomecareService } from "@/lib/api"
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

/** Whole minutes since a moment, never below 0. */
export const minutesSince = (at: string) => Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60000))

/** The first letters of the first two names. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0]?.toUpperCase() ?? "")
    .join("")

const SERVICE = { ecg: "ecg", defib: "defib", iv_pump: "ivPump", ventilator: "ventilator", nebuliser: "nebuliser", lab_cold_box: "labColdBox", vaccine_cold_box: "vaccineColdBox", wound_kit: "woundKit" } as const satisfies Record<Exclude<ApiHomecareService, "oxygen">, string>
const NEED = { ...SERVICE, oxygen: "oxygen", nurse: "nurse", glucose_meter: "glucoseMeter" } as const satisfies Record<ApiHomecareNeed, string>
export const NEEDS = Object.keys(NEED) as ApiHomecareNeed[]
/** The names of a need in the texts: `need.ivPump`, `missing.ivPump`, `has.ivPump`. */
export const needKey = (n: ApiHomecareNeed) => NEED[n]
/** "15:00–16:00" on the clinic's clock. */
export const windowOf = (v: { window_from: string; window_to: string }) => `${hhmm(v.window_from)}–${hhmm(v.window_to)}`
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

  /** The name of a service as the equipment list calls it. */
  const equipment = (s: ApiHomecareService) => t(`equipment.${s === "oxygen" ? "oxygen" : SERVICE[s]}`)
  const need = (n: ApiHomecareNeed) => t(`need.${needKey(n)}`)
  /** Why an ambulance cannot take a visit. */
  const blockedBy = (b: { reason?: unknown; need?: unknown; back_at?: unknown }): string => {
    const n = NEEDS.find((x) => x === b.need)
    if (b.reason === "maintenance") return typeof b.back_at === "string" ? t("assign.maintenance", { time: when(b.back_at) }) : t("unitStatus.maintenance")
    if (b.reason === "missing" && n) return t(`missing.${needKey(n)}`)
    if (b.reason === "not_ready" && n) return tl("req.notReady", { need: need(n) })
    if (b.reason === "oxygen_low") return tl("req.lowOxygen")
    if (b.reason === "cold_out") return tl("req.coldOut")
    return tl("req.noCrew")
  }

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
      case "homecare_visits_first":
        return t("ambulances.visitsFirst", { n: Array.isArray(x.visits) ? x.visits.length : 1 })
      case "homecare_service_gone":
        return tl("req.refused.serviceGone")
      case "homecare_window_closed":
        return tl("req.refused.windowClosed")
      case "homecare_urgent_today":
        return tl("req.refused.urgentToday")
      case "homecare_address_missing":
        return t("newRequest.addressMissing")
      case "homecare_need_required":
        return tl("req.needLocked")
      case "homecare_order_needed":
        return tl("req.refused.orderNeeded")
      case "homecare_order_not_found":
      case "homecare_order_not_needed":
        return tl("req.refused.orderNotFound")
      case "homecare_already_assigned":
        return t("assign.taken", { unit: ltrRun(String(x.unit ?? "")) })
      case "homecare_request_changed":
        return tl("req.refused.changed")
      case "homecare_queue_changed":
        return tl("req.refused.queueChanged")
      case "homecare_outside_window":
        return tl("req.pickPlace")
      case "homecare_not_agreed":
        return tl("req.agreeFirst")
      case "homecare_unit_blocked":
        return tl("req.refused.unit", { unit: ltrRun(String(x.unit ?? "")), why: blockedBy(x) })
      case "homecare_not_today":
        return tl("req.refused.notToday")
      case "homecare_not_assigned":
        return tl("req.refused.notAssigned")
      case "homecare_left":
        return tl("req.refused.left")
      case "homecare_cannot_cancel":
        return tl("req.refused.cannotCancel")
      case "homecare_call_crew":
        return tl("req.callCrew", { unit: ltrRun(String(x.unit ?? "")) })
      case "homecare_queue_conflict":
        return t("queue.conflict")
      case "homecare_steps_maintenance":
        return t("steps.maintenance")
      case "homecare_steps_no_crew":
        return t("steps.noCrew")
      case "homecare_steps_not_started":
        return t("steps.notStartedYet")
      case "homecare_steps_no_check":
        return t("steps.needCheck")
      case "homecare_visit_runs":
        return t("steps.runs")
      case "homecare_not_next":
        return t("steps.notNext")
      case "homecare_step_changed":
        return t("steps.changed")
      case "homecare_adult_needed":
        return t("identity.adultBad")
      case "homecare_identity_first":
        return t("identity.title")
      case "homecare_nurse_needed":
        return t("steps.nurse")
      case "homecare_undo_late":
        return t("steps.undoLate")
      case "homecare_undo_content":
        return t("steps.undoContent")
      case "homecare_not_at_patient":
        return t("steps.notAtPatient")
      case "homecare_note_other":
        return t("finish.noteOther")
      case "homecare_form_incomplete":
        return t("steps.formIncomplete")
      case "homecare_batch_gone":
        return t("steps.batchGone")
      case "homecare_tubes_changed":
        return t("steps.tubesChanged")
      case "homecare_link_not_open":
        return tl("refused.linkNotOpen")
      case "homecare_link_no_birth_date":
        return tl("refused.linkNoBirthDate")
      case "homecare_no_payment":
        return t("steps.noPayment")
      case "homecare_unit_full":
        return t("steps.unitFull")
      case "homecare_lab_not_home":
        return t("steps.labNotHome")
      default:
        return null
    }
  }
  return { t, tl, ar, d, name, service, equipment, need, blockedBy, when, refusal }
}
