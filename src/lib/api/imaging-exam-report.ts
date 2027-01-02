import { api } from "./client.ts"
import type { ApiImagingOrderPage, ApiImagingPerson } from "./imaging-order-page.ts"
import type { ApiImagingFlag } from "./imaging-report.ts"
import type { ApiImagingName } from "./imaging-worklist.ts"

/** Imaging > Order > Printed report (IMG-09): docs/api/imaging-exam-report.md in the API repo. It is patient data: never store or log it. */

export type ApiImagingPaperSection = {
  key: string
  group_en: string | null
  group_ar: string | null
  /** Null for the one field of a free-text report. */
  name_en: string | null
  name_ar: string | null
  finding: string | null
  place: string | null
  flag: ApiImagingFlag
  unit: string | null
}

/** The PDF of a partner centre. `url` works for a few minutes and only with this session; read the paper again for a new one. */
export type ApiImagingPartnerPdf = { version: number; name: string | null; url: string; seen_by: ApiImagingPerson | null; seen_at: string | null }

export type ApiImagingPaperExam = ApiImagingName & {
  exam_no: string
  signed: boolean
  at: string | null
  impression: string | null
  sections: ApiImagingPaperSection[]
  addenda: { id: number; reason: string; text: string; signed_at: string; signed_by: ApiImagingPerson | null }[]
  /** Null for a report written here. */
  pdf: ApiImagingPartnerPdf | null
}

/** An exam of the partner centre, and what this reader can do with its PDF. */
export type ApiImagingPartnerExam = ApiImagingName & { exam_no: string; upload: boolean; seen: boolean }

export type ApiImagingPaper = {
  order: ApiImagingOrderPage["order"]
  criticals: number
  /** Every exam on the paper is signed; else it stays on the screen. */
  final: boolean
  letterhead: {
    name_en: string
    name_ar: string
    cr: string
    moh: string
    branch_en: string | null
    branch_ar: string | null
    city_en: string | null
    city_ar: string | null
    address_en: string | null
    address_ar: string | null
    phone: string | null
  }
  exams: ApiImagingPaperExam[]
  partner: ApiImagingPartnerExam[]
  calls: { exam_no: string | null; doctor: ApiImagingName | null; at: string }[]
  /** The latest note to the doctor, typed at a signature; it follows the impression. */
  note: string | null
  signers: (ApiImagingPerson & { title_en: string | null; title_ar: string | null })[]
  /** The ordering doctor has a user account, and with it an inbox. */
  doctor_inbox: boolean
  can: { send: boolean; download: boolean }
}

const orderPath = (no: string) => `/api/imaging/orders/${encodeURIComponent(no)}/report`
const partnerPath = (examNo: string) => `/api/imaging/order-exams/${encodeURIComponent(examNo)}/partner-report`

export const getImagingPaper = (no: string, signal?: AbortSignal) => api.get<{ data: ApiImagingPaper }>(orderPath(no), { signal })

/** The signed paper for a PDF; the server records the download first. */
export const downloadImagingPaper = (no: string, language: "ar" | "en") => api.post<{ data: ApiImagingPaper }>(`${orderPath(no)}/downloaded`, { language })

export const uploadImagingPartnerPdf = (examNo: string, input: { request_key: string; file: File; critical: boolean }, onProgress?: (percent: number) => void) => {
  const form = new FormData()
  form.append("request_key", input.request_key)
  form.append("critical", input.critical ? "1" : "0")
  form.append("file", input.file)
  return api.upload<{ data: { exam_no: string; version: number } }>(partnerPath(examNo), form, { onProgress })
}

export const markImagingPartnerPdfSeen = (examNo: string, version: number) => api.post<{ data: { exam_no: string; seen_at: string } }>(`${partnerPath(examNo)}/seen`, { version })

export const fetchImagingPartnerPdf = (pdf: ApiImagingPartnerPdf) => api.blob(pdf.url)
