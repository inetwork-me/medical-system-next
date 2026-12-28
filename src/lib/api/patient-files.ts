import { api } from "./client.ts"

/** Patients > Patient file > Files (PAT-10): shapes and calls of /api/patients/{id}/files (docs/api/patient-files.md in the API repo). */

export type ApiFileCategory = "lab" | "imaging" | "prescription" | "insurance" | "referral" | "consent" | "reports"
/** What a person can choose at an upload; `reports` is written by the system only. */
export const FILE_CATEGORIES: ApiFileCategory[] = ["lab", "imaging", "prescription", "insurance", "referral", "consent"]

/** The chips of the tab. `prescriptions` is the category prescription; `documents` is insurance, referral, consent and the signed progress reports. */
export type ApiFileGroup = "all" | "lab" | "imaging" | "prescriptions" | "documents"
export const FILE_GROUPS: ApiFileGroup[] = ["all", "lab", "imaging", "prescriptions", "documents"]

/** `source` is `upload` today; `lab` and `imaging` are written by the Lab and Records modules once they exist. */
export type ApiPatientFileRow = {
  id: number
  name: string
  category: ApiFileCategory
  source: "upload" | "lab" | "imaging" | "physio"
  ext: string
  mime: string
  bytes: number
  uploaded_at: string
  uploaded_by: { id: number; name: string } | null
}

export type ApiPatientFiles = {
  data: ApiPatientFileRow[]
  meta: {
    page: number
    per_page: number
    total: number
    last_page: number
    /** The whole file, whatever chip is chosen. */
    counts: Record<ApiFileGroup, number>
    bytes: number
    can_upload: boolean
  }
}

export const listPatientFiles = (patient: string, group: ApiFileGroup, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiPatientFiles>(`/api/patients/${encodeURIComponent(patient)}/files`, {
    query: { category: group === "all" ? undefined : group, page, per_page: perPage },
    signal,
  })

/** One file with its category. The tab sends them one at a time so each file has its own progress, error and retry. */
export function uploadPatientFile(patient: string, category: ApiFileCategory, file: File, onProgress?: (percent: number) => void, signal?: AbortSignal) {
  const form = new FormData()
  form.append("category", category)
  form.append("files[0]", file)
  return api.upload<{ data: ApiPatientFileRow[] }>(`/api/patients/${encodeURIComponent(patient)}/files`, form, { onProgress, signal })
}

/** The bytes of one file, from the signed-in session. `view` is the viewer (audited as viewed), `download` the save button. */
export const fetchPatientFile = (patient: string, id: number, purpose: "view" | "download", signal?: AbortSignal) =>
  api.blob(`/api/patients/${encodeURIComponent(patient)}/files/${id}/download`, { query: { purpose }, signal })
