import { api } from "./client.ts"

/** Records > Overview (REC-01): one read for the whole page (docs/api/records-overview.md in the API repo). */

type Named = { name_en: string; name_ar: string }

/** A figure or list whose source is not built is null and its `available` flag is false: the screen says "Not available yet". */
export type ApiRecordsOverview = {
  data: {
    available: { notes: boolean; requests: boolean; completion: boolean; access: boolean; duplicates: boolean }
    kpis: {
      notes_to_sign: number | null
      open_requests: number | null
      /** Open requests due within 3 days, and all requests logged this month (REC-11). */
      requests_due_soon: number | null
      requests_this_month: number | null
      charts_incomplete: number | null
      flagged_access: number | null
    }
    notes_to_sign: null
    needs_attention: {
      /** The newest suspected duplicate file and the file it duplicates, or null. */
      /** The first open request due soon (a ready one first), or null (REC-11). */
      copy_due: { number: string; asked_by: string; status: string; due_in: number; patient: { id: number; mrn: string } & Named } | null
      duplicate: { patient: { id: number; mrn: string } & Named; of: { id: number; mrn: string } & Named } | null
    }
  }
}

export const getRecordsOverview = (signal?: AbortSignal) => api.get<ApiRecordsOverview>("/api/records/overview", { signal })
