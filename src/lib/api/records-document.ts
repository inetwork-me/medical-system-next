import { api } from "./client.ts"

/** The page of one sick leave, referral or medical report (REC-10). */
export type ApiDocumentKind = "sick_leave" | "referral" | "report"
export type ApiDocumentStatus = "draft" | "issued" | "sent" | "waiting" | "expired"
export type ApiDocumentSection = { key: string; text: string }

export type ApiDocument = {
  no: string
  kind: ApiDocumentKind
  status: ApiDocumentStatus
  issued_at: string
  signed_at: string | null
  verify_code: string | null
  for: { en: string; ar: string } | null
  center: {
    name_en: string
    name_ar: string
    short_en: string
    short_ar: string
    cr: string | null
    city_en: string | null
    city_ar: string | null
    clinic_en: string | null
    clinic_ar: string | null
  }
  patient: { id: number; mrn: string; name_en: string; name_ar: string; age: number | null; gender: string | null }
  visit: { number: string; at: string | null; clinic_en: string | null; clinic_ar: string | null } | null
  doctor: { id: number; name_en: string; name_ar: string; title_en: string | null; title_ar: string | null; scfhs: string | null } | null
  sick_leave: { from: string | null; days: number | null; seha_ref: string | null; works_in: "private" | "government" | "none" | null; show_diagnosis: boolean } | null
  referral: { inside: boolean; to_en: string | null; to_ar: string | null; doctor: string | null; soon: "routine" | "week" | "urgent" | null; attach: boolean } | null
  sections: ApiDocumentSection[]
  shares: { to: "patient" | "other"; name_en: string | null; name_ar: string | null; channel: "sms" | "link"; sent_at: string | null; opened_at: string | null; expires_at: string | null }[]
  consent: { via: "nafath" | "form"; signed_at: string; has_file: boolean } | null
  history: { at: string; text_en: string; text_ar: string }[]
  can: { sign: boolean; resend: boolean }
  sign: { pin_required: boolean }
}

const base = (no: string) => `/api/records/documents/${encodeURIComponent(no)}`

export const getDocument = (no: string, signal?: AbortSignal) => api.get<{ data: ApiDocument }>(base(no), { signal })
export const signDocument = (no: string, pin?: string) => api.post<{ data: ApiDocument }>(`${base(no)}/sign`, pin ? { pin } : {})
export const recordDocumentExport = (no: string) => api.post<{ data: { recorded: boolean } }>(`${base(no)}/export`)
export const getDocumentConsent = (no: string) => api.blob(`${base(no)}/consent`)
