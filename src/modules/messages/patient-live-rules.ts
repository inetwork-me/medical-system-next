import type { ApiPatientMsgAppointment, ApiPatientMsgChipTemplate, ApiPatientMsgHit, ApiPatientThread, ApiPatientThreadRow } from "@/lib/api"
import { clinicalContent } from "./services/patient-gateway.ts"

/* Pure rules of Patient messages on the API (MSG-11); times are Asia/Riyadh whatever the computer's zone. */

const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" })

/** "2026-11-16T07:35:00+00:00" -> "2026-11-16T10:35", the day and the time in Riyadh. */
export function riyadhIso(at: string): string {
  const p = Object.fromEntries(parts.formatToParts(new Date(at)).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

/** "+966 50 318 6604" -> "0503186604" (Saudi numbers are shown local, no spaces). */
export const localNumber = (mobile: string | null) => (mobile ?? "").replace(/\s+/g, "").replace(/^\+966/, "0")

export const firstName = (p: { name_en: string; name_ar: string }, lang: "ar" | "en") => ((lang === "ar" ? p.name_ar : p.name_en) || p.name_en || p.name_ar).split(" ")[0]

/**
 * A patient template in the patient's language, filled from the next appointment. Without an appointment the clinic and the doctor are
 * said in general words and the day and the time stay empty, as on the sample screen.
 */
export function fillPatientTemplate(
  template: { text_en: string; text_ar: string },
  to: Pick<ApiPatientMsgHit, "name_en" | "name_ar" | "language">,
  appointment: ApiPatientMsgAppointment | null,
  day: (iso: string, lang: "ar" | "en") => string
): string {
  const lang = to.language
  const ar = lang === "ar"
  const at = appointment ? riyadhIso(appointment.at) : null
  const clinic = appointment && (ar ? appointment.clinic_ar || appointment.clinic_en : (appointment.clinic_en || appointment.clinic_ar)?.toLowerCase())
  const doctor = appointment && (ar ? appointment.doctor_ar || appointment.doctor_en : appointment.doctor_en || appointment.doctor_ar)
  const values: Record<string, string> = {
    first_name: firstName(to, lang),
    clinic: clinic || (ar ? "العيادة" : "the clinic"),
    doctor: doctor || (ar ? "الطبيب" : "the doctor"),
    date: at ? day(at, lang) : "",
    time: at ? at.slice(11, 16) : "",
  }
  return (ar ? template.text_ar : template.text_en).replace(/\{(first_name|clinic|doctor|date|time)\}/g, (_, k: string) => values[k])
}

/** The first page read again: its rows first, then the older ones already on the screen, each conversation once. */
export function mergeFirstPage(shown: ApiPatientThreadRow[], fresh: ApiPatientThreadRow[], freshHasMore: boolean): ApiPatientThreadRow[] {
  const last = fresh.at(-1)
  if (!freshHasMore || !last || shown.length <= fresh.length) return fresh
  const ids = new Set(fresh.map((x) => x.id))
  return [...fresh, ...shown.filter((x) => !ids.has(x.id) && Date.parse(x.last_at) <= Date.parse(last.last_at))]
}

/** What changes when a conversation has a newer message than the copy on the screen. */
export const signOfThread = (t: Pick<ApiPatientThreadRow, "last_at" | "last_state" | "needs_action">) => `${t.last_at}|${t.last_state}|${t.needs_action}`

export type DialogErrors = { patient: boolean; message: boolean }
/** The two required fields of "Message a patient". */
export const dialogErrors = (patient: unknown, text: string): DialogErrors => ({ patient: !patient, message: !text.trim() })

/** The longest message the API takes. */
export const MESSAGE_MAX = 1000

/**
 * Is `text` this template with its fields filled? A field holds up to 60 characters of one line. The same rule as the API
 * (PatientConversation::filledFrom), so the note under the box says what will happen.
 */
export function filledFrom(text: string, template: Pick<ApiPatientMsgChipTemplate, "text_en" | "text_ar">): boolean {
  return [template.text_ar, template.text_en].some((body) => {
    const parts = body.trim().split(/\{[a-z_]+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"))
    return body.trim() !== "" && new RegExp(`^${parts.join("[^\\n]{0,60}")}$`, "u").test(text.trim())
  })
}

export type MessagePlan = { error?: "empty" | "clinical" | "no_consent" | "no_mobile"; note?: "noWhatsapp" | "waTemplateOnly" }

/** What stops this message, or why a WhatsApp conversation goes on by SMS. The API decides again. */
export function planMessage(text: string, th: Pick<ApiPatientThread, "channel" | "consent" | "whatsapp_until"> & { patient: { mobile: string | null } }, template: ApiPatientMsgChipTemplate | null, now: number): MessagePlan {
  if (!text.trim()) return { error: "empty" }
  if (clinicalContent(text)) return { error: "clinical" }
  if (!th.consent.reminders) return { error: "no_consent" }
  if (!th.patient.mobile) return { error: "no_mobile" }
  if (th.channel !== "whatsapp") return {}
  if (!th.consent.whatsapp) return { note: "noWhatsapp" }
  const open = th.whatsapp_until !== null && Date.parse(th.whatsapp_until) > now
  return open || (template?.whatsapp_approved && filledFrom(text, template)) ? {} : { note: "waTemplateOnly" }
}

/** The conversation read again: the older messages already on the screen stay above the new copy when the two still meet. */
export function mergeConversation(shown: ApiPatientThread | null, fresh: ApiPatientThread): ApiPatientThread {
  const first = fresh.messages[0]?.id
  const at = shown ? shown.messages.findIndex((m) => m.id === first) : -1
  return shown && at > 0 ? { ...fresh, messages: [...shown.messages.slice(0, at), ...fresh.messages], has_older: shown.has_older } : fresh
}
