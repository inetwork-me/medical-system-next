import { api } from "./client.ts"
import type { ApiCredentialType } from "./doctors.ts"

/** Doctors > Credentials (DOC-03): shapes and calls of /api/doctors/credentials (docs/api/doctors.md in the API repo). */

/** The four tiles and the captions. `due` is expired plus the next 60 days. */
export type ApiCredentialTiles = {
  expired: number
  d30: number
  d60: number
  valid: number
  /** Doctors who cannot be booked: an expired required credential. */
  blocked_doctors: number
  /** Active doctors of the branch. */
  doctors: number
  due: number
}

/** One row of the board; `days` is negative once expired. */
export type ApiCredentialRow = {
  doctor_id: number
  name_en: string
  name_ar: string
  initials: string
  type: ApiCredentialType
  number: string
  expires: string
  days: number
  required: boolean
}

export type CredentialBoard = { data: ApiCredentialRow[]; meta: { page: number; per_page: number; total: number; last_page: number } }

export type ApiIssuer = "scfhs" | "moh" | "sha" | "aha" | "tawuniya" | "bupa"

export type RenewCredentialInput = { number: string; expires: string; issuer: ApiIssuer; file: File | null }

export type RenewedCredential = { doctor_id: number; type: ApiCredentialType; number: string; expires: string; days: number; added: boolean }

export type RemindResult = { doctors: number; reminders: number }

export const getCredentialTiles = (signal?: AbortSignal) => api.get<{ data: ApiCredentialTiles }>("/api/doctors/credentials/summary", { signal })

export const listCredentials = (page: number, perPage: number, signal?: AbortSignal) =>
  api.get<CredentialBoard>("/api/doctors/credentials", { query: { due_within: 120, page, per_page: perPage }, signal })

/** The scan goes as a form, so the method rides in `_method` (PHP does not read a multipart PUT). */
export function renewCredential(doctorId: number, type: ApiCredentialType, input: RenewCredentialInput) {
  const form = new FormData()
  form.append("_method", "PUT")
  form.append("number", input.number)
  form.append("expires", input.expires)
  form.append("issuer", input.issuer)
  if (input.file) form.append("file", input.file)
  return api.post<{ data: RenewedCredential }>(`/api/doctors/${doctorId}/credentials/${type}`, form)
}

export const remindCredential = (doctorId: number, type: ApiCredentialType) =>
  api.post<{ data: RemindResult }>(`/api/doctors/${doctorId}/credentials/${type}/remind`)

export const remindAllCredentials = () => api.post<{ data: RemindResult }>("/api/doctors/credentials/remind-all")

export const exportCredentials = (locale: "en" | "ar") => api.blob("/api/doctors/credentials/export", { query: { locale } })

/** Doctor page · Credentials tab (DOC-10): one doctor's licences, CME cycle and privileges. */
export type ApiTabCredential = {
  type: ApiCredentialType
  number: string
  issuer_en: string | null
  issuer_ar: string | null
  issued: string | null
  expires: string
  /** Negative once expired. */
  days: number
  required: boolean
  /** True when a scan is stored; the icon opens it. */
  has_file: boolean
}

export type ApiCmeCourse = { id: number; name_en: string; name_ar: string; hours: number }

export type ApiPrivilege = { id: number; name_en: string; name_ar: string; status: "approved" | "under_review" }

export type DoctorCredentialsTab = {
  doctor: { id: number; name_en: string; name_ar: string; initials: string; grade: "consultant" | "specialist" | "resident"; female: boolean }
  /** In the fixed order: SCFHS, MOH, BLS, PALS, ACLS, Malpractice (only the ones the doctor holds). */
  credentials: ApiTabCredential[]
  cme: { cycle: number; required: number; earned: number; courses: ApiCmeCourse[] }
  privileges: ApiPrivilege[]
}

export const getDoctorCredentials = (doctorId: number, signal?: AbortSignal) =>
  api.get<{ data: DoctorCredentialsTab }>(`/api/doctors/${doctorId}/credentials`, { signal })

/** The scan of one credential as a file; the caller opens it in a new tab. */
export const getCredentialFile = (doctorId: number, type: ApiCredentialType) => api.blob(`/api/doctors/${doctorId}/credentials/${type}/file`)

