import { api } from "./client.ts"
import type { ApiImagingExamStatus, ApiImagingName, ApiImagingPatient } from "./imaging-worklist.ts"

/** Imaging > Reading (IMG-08): the scans that wait for a report or a signature (docs/api/imaging-reading.md in the API repo). */

export type ApiImagingReadingFlag = "critical" | "compare" | "normal"

export type ApiImagingReadingRow = {
  no: string
  priority: "routine" | "stat"
  patient: ApiImagingPatient
  exams: (ApiImagingName & { exam_no: string; status: ApiImagingExamStatus })[]
  /** Null when there is nothing to say, and for a restricted file that is closed to the reader. */
  flag: ApiImagingReadingFlag | null
  /** A critical finding of the order waits for its call. */
  uncalled: boolean
  scanned_at: string | null
}

export type ApiImagingReadingList = {
  date: string
  counts: { worklist: number; scanners: number; reading: number }
  total: number
  /** The findings of the branch nobody called in, of any day; `next` is the one whose call is due first. */
  critical: { total: number; next: { no: string; text: string | null; patient: ApiImagingName; doctor: ApiImagingName | null; call_by: string } | null }
  rows: ApiImagingReadingRow[]
}

/** `refresh`: the page's own refresh, from a short cache and without an audit entry. */
export const getImagingReading = (q: { perPage: number; refresh: boolean }, signal?: AbortSignal) =>
  api.get<{ data: ApiImagingReadingList }>("/api/imaging/reading", { query: { per_page: q.perPage, refresh: q.refresh ? 1 : undefined }, signal })

export const exportImagingReading = (locale: "en" | "ar") => api.blob("/api/imaging/reading/export", { query: { locale } })
