import type { ApiContractRow } from "./billing-contracts.ts"
import { api } from "./client.ts"

/** Billing > Contract (BIL-09): one contract, its papers and the record of its PDF (docs/api/billing-contract.md in the API repo). */

type Two = { en: string; ar: string }

export type ApiContractPageSigner = {
  order: number
  side: "party" | "center"
  does: "signs" | "approves"
  initials: string
  name: Two
  role: Two
  female: boolean
  /** The reader, on the side of the group. */
  you: boolean
  /** Riyadh time, `YYYY-MM-DDTHH:mm`; null while it waits. */
  signed_at: string | null
}

export type ApiContractStaffTerms = {
  employment: "full" | "part" | "locum"
  job_title: Two
  basic: number | null
  housing: number
  transport: number
  /** The sum of the allowances. */
  allowances: number
  probation_days: number
}
export type ApiContractPartnerTerms = { pricing: string | null; payment_days: number; service_level: string | null }
export type ApiContractInsurerTerms = {
  price_list: string | null
  discount_pct: number | null
  copay_pct: number | null
  preauth_above: number | null
  preauth_imaging: boolean
  preauth_dental: boolean
  payment_days: number
}

export type ApiContractPageEvent = { kind: string; who: Two | null; at: string }

export type ApiContractPageFile = { id: number; title: string; format: string; /** Bytes. */ size: number }

type Common = {
  no: string
  version: number
  created_on: string
  status: ApiContractRow["status"]
  /** Days to the last day; only for `ending`. */
  days_left: number | null
  start: string
  end: string
  auto_renew: boolean
  notice_days: number | null
  center: { name: Two; cr: string | null; email: string | null; city: Two | null }
  represented_by: { name: Two; role: Two } | null
  party: { name: Two; short: Two; role: Two; female: boolean; licence: string | null; cr: string | null; city: Two | null; contact: { name: Two; role: Two } | null }
  /** The next signature is the reader's, for the group, and they may sign. */
  my_turn: boolean
  signers: ApiContractPageSigner[]
  department: { name: Two; city: Two | null } | null
  prepared_by: { name: string; role: Two | null } | null
  /** In printing order; the texts keep their blanks (`{basic_salary}`). */
  clauses: { key: string; title: Two; text: Two }[]
  files: ApiContractPageFile[]
  /** The newest first. */
  events: ApiContractPageEvent[]
}

export type ApiContractPage = Common &
  ({ kind: "staff"; terms: ApiContractStaffTerms | null } | { kind: "partner"; terms: ApiContractPartnerTerms | null } | { kind: "insurer"; terms: ApiContractInsurerTerms | null })

const path = (no: string) => `/api/billing/contracts/${encodeURIComponent(no)}`

export const getBillingContract = (no: string, signal?: AbortSignal) => api.get<{ data: ApiContractPage }>(path(no), { signal })

export const downloadContractFile = (no: string, file: number) => api.blob(`${path(no)}/files/${file}`)

/** Record that the reader makes the PDF. Call it before the file is made: without the record there is no file. */
export const recordContractPdf = (no: string) => api.post<void>(`${path(no)}/pdf-exports`)
