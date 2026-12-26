import type { ApiContractTemplateKind } from "./billing-templates.ts"
import { api } from "./client.ts"

/** Billing > New contract (BIL-10): the form's lookups, saving a draft, its papers and sending it (docs/api/billing-new-contract.md in the API repo). */

type Two = { en: string; ar: string }

/** A published template to start from. */
export type ApiContractTemplateChoice = {
  id: number
  version: number
  kind: ApiContractTemplateKind
  name: Two
  /** The law it follows. */
  basis: Two | null
  locum: boolean
}

export type ApiContractFormLookup = {
  center: { name: Two; short: Two }
  /** Who signs for the group; null when nobody may, and then nothing can be sent. */
  signer: { id: number; name: string; initials: string; role: Two; mobile: string; /** The reader signs. */ you: boolean } | null
  /** The open clinics; empty for who drafts no staff contracts. */
  clinics: { id: number; name: Two; city: Two | null }[]
  /** `pl-{year}`, next year's first. */
  price_lists: string[]
}

export type ApiContractParty = {
  /** The id of the doctor, the company or the insurer. */
  id: number
  kind: ApiContractTemplateKind
  initials: string
  name: Two
  short: Two
  female: boolean
  role: Two
  /** SCFHS number of an employee. */
  licence: string | null
  cr: string | null
  city: Two | null
  /** "+966 5…", or empty. */
  mobile: string
  contact: { name: Two; role: Two } | null
  /** The clinic an employee works in. */
  clinic_id: number | null
}

export type ApiContractPerson = { name: string; role: string; mobile: string; side: "center" | "party" }

export type ContractDraftInput = {
  /** One per opened form: the same form sent again saves the same contract. */
  request_key: string
  /** false saves a draft, true sends it for signature. */
  sent: boolean
  kind: ApiContractTemplateKind
  party_id: number
  contact: string | null
  mobile: string | null
  template: number | null
  template_version: number | null
  start: string
  end: string
  auto_renew: boolean
  notice_days: number
  nafath: boolean
  staff?: {
    clinic_id: number | null
    employment: "full" | "part" | "locum"
    probation_days: number
    working_hours: string | null
    leave_days: number
    basic: number | null
    housing: number | null
    transport: number | null
    on_call: number | null
    gosi: boolean
  }
  partner?: { pricing: string | null; payment_days: number; service_level: string | null }
  insurer?: {
    price_list: string | null
    discount_pct: number | null
    copay_pct: number | null
    cap_per_visit: number | null
    classes: string
    preauth: string | null
    payment_days: number
    nphies: boolean
  }
  clauses: { key: string; on: boolean; title?: Two; text?: Two }[]
  /** The signing order. */
  signers: ({ source: "party" | "center" } | (ApiContractPerson & { source: "extra"; does: "signs" | "approves" }))[]
  copies: ApiContractPerson[]
  /** The papers that stay on the draft. */
  files: number[]
}

export type ApiContractDraftFile = { id: number; title: string; format: string; size: number }

export type ApiContractDraft = { no: string; kind: ApiContractTemplateKind; sent: boolean; sent_at: string | null; files: ApiContractDraftFile[] }

export const getContractFormLookup = (signal?: AbortSignal) => api.get<{ data: ApiContractFormLookup }>("/api/billing/lookups/contract-form", { signal })

export const listPublishedContractTemplates = (kind: ApiContractTemplateKind, signal?: AbortSignal) =>
  api.get<{ data: ApiContractTemplateChoice[] }>("/api/billing/templates", { query: { kind, status: "published" }, signal })

/** At most 20, by name; an exact licence or CR number comes first. */
export const searchContractParties = (kind: ApiContractTemplateKind, q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiContractParty[] }>("/api/billing/lookups/parties", { query: { kind, q: q || undefined }, signal })

/** The first save (`no` null) allocates the number. 409 when the contract is no longer a draft. */
export const saveContractDraft = (no: string | null, input: ContractDraftInput) =>
  no === null ? api.post<{ data: ApiContractDraft }>("/api/billing/contracts", input) : api.put<{ data: ApiContractDraft }>(`/api/billing/contracts/${encodeURIComponent(no)}`, input)

/** Attach a paper to a draft. The same `key` sent again answers the paper that is there. */
export function uploadContractFile(no: string, file: File, key: string) {
  const form = new FormData()
  form.append("file", file)
  form.append("upload_key", key)
  return api.post<{ data: ApiContractDraftFile }>(`/api/billing/contracts/${encodeURIComponent(no)}/files`, form)
}
