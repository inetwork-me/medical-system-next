import { api } from "./client.ts"

/**
 * Messages > Patient messages (MSG-11) and one conversation (MSG-12): shapes and calls (docs/api/messages-patients.md in the API repo). The
 * SMS and WhatsApp service is not connected yet: a message is stored as `queued` and stays in the system.
 */

export type ApiPatientMsgFilter = "all" | "replies" | "failed"
export type ApiPatientMsgChannel = "sms" | "whatsapp"
/** `queued`: stored, waiting for the service. */
export type ApiPatientMsgState = "queued" | "sent" | "delivered" | "read" | "replied" | "failed"
export type ApiPatientMsgPerson = { id: number; mrn: string; name_en: string; name_ar: string; sex: "m" | "f" | null }

export type ApiPatientThreadRow = {
  id: number
  patient: ApiPatientMsgPerson
  channel: ApiPatientMsgChannel
  last_text: string
  /** ISO 8601 with its offset. */
  last_at: string
  last_state: ApiPatientMsgState
  /** The patient replied and nobody dealt with it yet. */
  needs_action: boolean
}

export type ApiPatientMsg = {
  id: number
  dir: "in" | "out"
  at: string
  channel: ApiPatientMsgChannel
  text: string
  auto: boolean
  /** Null for a message of the patient. */
  state: Exclude<ApiPatientMsgState, "replied"> | null
  /** Went by SMS because WhatsApp didn't go through. */
  fallback: boolean
  reason: string | null
  /** False once Try again was pressed three times. */
  can_retry: boolean
  by: { id: number; name_en: string; name_ar: string; me: boolean } | null
}

/** What the patient agreed to; `whatsapp` also covers SMS when WhatsApp fails. */
export type ApiPatientMsgConsent = { reminders: boolean; whatsapp: boolean; signed_at: string | null }
export type ApiPatientMsgSwitch = "reminders" | "whatsapp"
/** The quick buttons that fill a template of the centre. */
export type ApiPatientMsgChip = "reminder" | "late" | "directions"
export type ApiPatientMsgChipTemplate = { id: number; text_en: string; text_ar: string; whatsapp_approved: boolean }

/** One conversation: its newest messages, oldest first, and what the side cards and the message box need. */
export type ApiPatientThread = Omit<ApiPatientThreadRow, "patient"> & {
  patient: ApiPatientMsgPerson & { mobile: string | null }
  language: "ar" | "en"
  messages: ApiPatientMsg[]
  has_older: boolean
  consent: ApiPatientMsgConsent
  /** Until when WhatsApp takes free text; null when it does not now. */
  whatsapp_until: string | null
  appointment: (ApiPatientMsgAppointment & { id: number; status: "booked" | "confirmed" }) | null
  /** The next free time of that appointment's doctor, when the patient wrote last. */
  opening: string | null
  chips: Record<ApiPatientMsgChip, ApiPatientMsgChipTemplate | null>
}
/** After Send or Try again: the message, and the row of the list as it is now. */
export type ApiPatientMsgSaved = { message: ApiPatientMsg; thread: ApiPatientThreadRow }

/** The numbers of the filter buttons; they do not follow the search. */
export type ApiPatientMsgCounts = { replies: number; failed: number }
export type ApiPatientThreadPage = { data: ApiPatientThreadRow[]; meta: { next_cursor: string | null; counts: ApiPatientMsgCounts; sender: string | null } }

export type ApiPatientMsgAppointment = { at: string; clinic_en: string | null; clinic_ar: string | null; doctor_en: string | null; doctor_ar: string | null }

/** A patient to message, with the language to write in and the next appointment a template is filled from. */
export type ApiPatientMsgHit = ApiPatientMsgPerson & { mobile: string | null; language: "ar" | "en"; appointment: ApiPatientMsgAppointment | null }

const base = "/api/messages"

export const listPatientThreads = (query: { filter: ApiPatientMsgFilter; q?: string; cursor?: string | null; limit: number }, signal?: AbortSignal) =>
  api.get<ApiPatientThreadPage>(`${base}/patient-threads`, { query: { filter: query.filter, q: query.q || undefined, cursor: query.cursor || undefined, limit: query.limit }, signal })

/** For the tab badge; `latest` is when the newest conversation last changed. */
export const getPatientMsgCounts = () => api.get<{ data: ApiPatientMsgCounts & { latest: string | null } }>(`${base}/patient-threads/counts`)

export const openPatientThread = (id: number, signal?: AbortSignal) => api.get<{ data: ApiPatientThread }>(`${base}/patient-threads/${id}`, { signal })

/** The messages before one of the conversation, oldest first. */
export const olderPatientMessages = (id: number, before: number) => api.get<{ data: { messages: ApiPatientMsg[]; has_older: boolean } }>(`${base}/patient-threads/${id}`, { query: { before } })

/** The access log: the patient file was opened from this conversation. */
export const logPatientFileOpened = (id: number) => api.post<{ data: { id: number } }>(`${base}/patient-threads/${id}/file-opened`)

/** `send_key` is one for a message: the same key again returns the first message. */
export const sendPatientMessage = (id: number, body: { text: string; template_id: number | null; send_key: string }) =>
  api.post<{ data: ApiPatientMsgSaved }>(`${base}/patient-threads/${id}/messages`, body)

export const retryPatientMessage = (messageId: number) => api.post<{ data: ApiPatientMsgSaved }>(`${base}/patient-messages/${messageId}/retry`)

export const savePatientMsgConsent = (patientId: number, body: { switch: ApiPatientMsgSwitch; value: boolean }) =>
  api.put<{ data: ApiPatientMsgConsent }>(`${base}/patients/${patientId}/consent`, body)

export const searchPatientsToMessage = (q: string, signal?: AbortSignal) => api.get<{ data: ApiPatientMsgHit[] }>(`${base}/patient-search`, { query: { q }, signal })
