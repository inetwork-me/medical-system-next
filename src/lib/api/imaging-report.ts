import { api } from "./client.ts"
import type { ApiImagingModality } from "./imaging-exams.ts"
import type { ApiImagingName, ApiImagingPatient, ApiImagingWorklistStatus } from "./imaging-worklist.ts"

/** Imaging > Write a report (IMG-05): docs/api/imaging-report.md in the API repo. It is patient data: never store or log it. */

export type ApiImagingFlag = "normal" | "mild" | "abnormal" | "critical"
export type ApiImagingStep = "ordered" | "checked_in" | "scanned" | "reported" | "signed" | "sent"

export type ApiImagingReportSection = {
  key: string
  /** Null for the one field of a free-text report. */
  name_en: string | null
  name_ar: string | null
  finding: string | null
  place: string | null
  flag: ApiImagingFlag
  unit: string | null
  normal_en: string | null
  normal_ar: string | null
}

/** `next` is the earliest finding nobody called in; null when the doctor was told of all of them. */
export type ApiImagingCritical = { total: number; next: { text: string; call_by: string } | null }

export type ApiImagingEarlierReport = ApiImagingName & { exam_no: string; signed_at: string; impression: string | null }

export type ApiImagingReportPage = {
  /** False: this exam can not be reported now by this user; the parts below `exam` are null then. */
  writable: boolean
  order: {
    no: string
    status: ApiImagingWorklistStatus
    priority: "routine" | "stat"
    patient: ApiImagingPatient
    /** Null for a patient who pays cash. */
    payer: ApiImagingName | null
    doctor: ApiImagingName | null
    clinic: ApiImagingName | null
    steps: Record<ApiImagingStep, string | null>
    modalities: ApiImagingModality[]
    has_contrast: boolean
  }
  exam: ApiImagingName & { exam_no: string; contrast: boolean; scanned_at: string | null; scanner: ApiImagingName | null; images_count: number | null }
  critical: ApiImagingCritical | null
  report: {
    /** 0 and 0 while nothing is saved. */
    version: number
    lock_version: number
    template: ApiImagingName | null
    impression: string | null
    sections: ApiImagingReportSection[]
  } | null
  /** Null for a restricted file this user has no running access to; `previous` and `compare` too. */
  clinical: {
    diagnosis: { code: string; name_en: string | null; name_ar: string | null }
    kidney: { egfr: string | number | null; at: string | null } | null
    medicines: ApiImagingName[]
    allergies: string[]
    no_known_allergies: boolean
    note: string | null
  } | null
  previous: ApiImagingEarlierReport[] | null
  compare: ApiImagingEarlierReport | null
}

export type ApiImagingReportInput = {
  version: number
  lock_version: number
  impression: string | null
  sections: { key: string; finding: string | null; place: string | null; flag: ApiImagingFlag }[]
  /** Why a finding that nobody called in yet is not critical any more. */
  critical_off: { key: string; reason: string }[]
}

export type ApiImagingReportSaved = { version: number; lock_version: number; state: "draft" | "to_sign"; critical: ApiImagingCritical }

const path = (examNo: string) => `/api/imaging/order-exams/${encodeURIComponent(examNo)}/report`

export const getImagingReport = (examNo: string, signal?: AbortSignal) => api.get<{ data: ApiImagingReportPage }>(path(examNo), { signal })

export const saveImagingReport = (examNo: string, input: ApiImagingReportInput) => api.put<{ data: ApiImagingReportSaved }>(path(examNo), input)

/** Saves the same body and sends it for sign-off. */
export const submitImagingReport = (examNo: string, input: ApiImagingReportInput) => api.post<{ data: ApiImagingReportSaved }>(`${path(examNo)}/submit`, input)
