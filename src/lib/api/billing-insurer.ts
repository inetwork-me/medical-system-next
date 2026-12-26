import type { ApiInsurerStatus } from "./billing-insurers.ts"
import { api } from "./client.ts"

/** Billing > Insurer (BIL-07): one insurer with its terms, claim results, papers and contacts (docs/api/billing-insurer.md in the API repo). */

type Two = { en: string; ar: string }

export type ApiInsurerPageDocKind = "agreement" | "priceList" | "networkLetter" | "cchiCertificate" | "bankForm" | "licence" | "offerLetter" | "accreditation" | "other"

export type ApiInsurerPageDocument = {
  id: number
  kind: ApiInsurerPageDocKind
  title: Two
  /** "PDF", "XLSX", "JPG" … */
  format: string
  pages: number | null
  detail: Two | null
  /** YYYY-MM-DD */
  valid_to: string | null
  /** A stored day; Nafath is not connected. */
  signed_via_nafath_at: string | null
  status: "valid" | "renew" | "expired" | "checking"
  uploaded_at: string
}

export type ApiInsurerPageStats = {
  /** Null until a claim was ever sent to the insurer: no source yet, not zero. */
  owed: { amount: number; overdue_claims: number } | null
  this_month: { count: number; amount: number }
  approved_pct: number | null
  target_pct: number
  pays_in_days: number | null
  /** Six months, the oldest first; `month` is YYYY-MM, `amount` SAR. */
  months: { month: string; count: number; amount: number }[]
  /** Percent of the answered claims; null when none was answered. */
  split: { approved: number; part: number; rejected: number } | null
}

export type ApiInsurerPage = {
  id: number
  key: string
  initials: string
  name: Two
  short: Two
  agreement_no: string
  status: ApiInsurerStatus
  days_left: number | null
  /** The agreement's first day, YYYY-MM-DD; null when unsigned. */
  since: string | null
  valid_to: string | null
  classes: string[]
  all_branches: boolean
  terms: {
    discount_pct: number
    copay: { pct: number; cap: number | null; classes: string[] } | null
    preauth: { above: number | null; imaging: boolean; dental: boolean }
    claim_deadline_days: number
    payment_days: number
    notice_days: number | null
  }
  stats: ApiInsurerPageStats
  /** The newest 100, the oldest first; `documents_total` counts all. */
  documents: ApiInsurerPageDocument[]
  documents_total: number
  contacts: { id: number; role: Two; name: Two | null; phone: string | null; email: string | null }[]
}

export const getBillingInsurer = (id: number, signal?: AbortSignal) => api.get<{ data: ApiInsurerPage }>(`/api/billing/insurers/${id}`, { signal })

/** Add a paper: it is kept as "other" and waits for a manager. */
export function uploadInsurerDocument(id: number, file: File) {
  const form = new FormData()
  form.append("file", file)
  return api.post<{ data: ApiInsurerPageDocument }>(`/api/billing/insurers/${id}/documents`, form)
}

export const downloadInsurerDocument = (id: number, doc: number) => api.blob(`/api/billing/insurers/${id}/documents/${doc}/file`)
