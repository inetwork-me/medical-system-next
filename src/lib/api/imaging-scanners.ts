import { api } from "./client.ts"
import type { ApiImagingName, ApiImagingPatient } from "./imaging-worklist.ts"

/** Imaging > Scanners (IMG-04): the queue, the scanners and what needs attention (docs/api/imaging-scanners.md in the API repo). */

export type ApiImagingScannerState = "ready" | "busy" | "down" | "maintenance" | "cleaning"
/** What can be set by hand; a scan sets busy. */
export type ApiImagingScannerSet = Exclude<ApiImagingScannerState, "busy">

export type ApiImagingBoardExam = ApiImagingName & { exam_no: string; type: string }

export type ApiImagingQueueRow = {
  patient: ApiImagingPatient
  ticket: string | null
  stat: boolean
  order_nos: string[]
  exams: (ApiImagingBoardExam & { rescan: boolean })[]
  /** Other exams of the same patient that are held for today. */
  held: ApiImagingBoardExam[]
  preps: { en: string; ar: string }[]
  /** Check-in, or the moment the rescan was asked for. */
  since: string
  called_at: string | null
  /** The order the Start scan dialog opens; null while every exam waits for the kidney test. */
  start_no: string | null
}

export type ApiImagingBoardScanner = {
  code: string
  model: string | null
  status: ApiImagingScannerState
  /** `ends_at` is the start plus the slot length, an estimate. */
  running: { patient: (ApiImagingName & { id: number }) | null; started_at: string; ends_at: string } | null
}

export type ApiImagingAttentionLine = {
  kind: "rescan" | "reaction" | "held" | "down"
  scanner: string | null
  patient: (ApiImagingName & { id: number }) | null
  exam: ApiImagingBoardExam | null
  /** Why it is scanned again; null for a reader who may not see it. */
  reason: string | null
  at: string | null
}

export type ApiImagingScannerBoard = {
  date: string
  /** The numbers on the module's tabs. */
  counts: { worklist: number; scanners: number; reading: number }
  queue: { total: number; types: string[]; next: { no: string; patient: ApiImagingPatient } | null; rows: ApiImagingQueueRow[] }
  scanners: ApiImagingBoardScanner[]
  /** At most 50 lines; `total` is the real count. */
  attention: { total: number; lines: ApiImagingAttentionLine[] }
}

export type ApiImagingCalled = { ticket: string | null; patient: ApiImagingName; scanner: (ApiImagingName & { code: string }) | null }

export const getImagingScannerBoard = (q: { perPage: number; refresh: boolean }, signal?: AbortSignal) =>
  api.get<{ data: ApiImagingScannerBoard }>("/api/imaging/scanners", { query: { per_page: q.perPage, refresh: q.refresh ? 1 : undefined }, signal })

/** `data` is null when everybody who can be scanned was called. */
export const callNextImagingPatient = () => api.post<{ data: ApiImagingCalled | null }>("/api/imaging/queue/call-next", {})

export const setImagingScannerStatus = (code: string, status: ApiImagingScannerSet) =>
  api.patch<{ data: Pick<ApiImagingBoardScanner, "code" | "model" | "status"> }>(`/api/imaging/scanners/${encodeURIComponent(code)}`, { status })
