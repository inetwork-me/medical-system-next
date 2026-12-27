import { api } from "./client.ts"

/** Messages > Partners (MSG-09): shapes and calls (docs/api/messages-partners.md in the API repo). */

export type ApiPartnerType = "insurer" | "hospital" | "lab" | "supplier" | "government"
export type ApiPartnerFilter = "all" | ApiPartnerType
export type ApiPartnerTopic = "preauth" | "claims" | "contracts"

export type ApiPartnerRow = {
  id: number
  initials: string
  tone: "info" | "accent" | "success" | "warning" | "muted"
  name_en: string
  name_ar: string
  type: ApiPartnerType
  domain: string | null
  main_contact: { name_en: string; name_ar: string; topic: ApiPartnerTopic | null } | null
  /** The agreement of an insurer (`no` is null while it is not signed), or a text for the others. */
  linked: { kind: "agreement"; no: string | null } | { kind: "text"; en: string; ar: string } | null
  /** ISO 8601 with its offset; null before the first message. */
  last_at: string | null
  open_count: number
}

export type ApiPartnerTiles = { open: number; mine: number; waiting: number; oldest_days: number | null; renewing: number; renew_before: string | null }

/** `total` follows the filter and the search; the counts and the tiles do not. */
export type ApiPartnerPage = { data: ApiPartnerRow[]; meta: { total: number; has_more: boolean; counts: Record<ApiPartnerFilter, number>; tiles: ApiPartnerTiles } }

export type ApiPartnerOption = { id: number; name_en: string; name_ar: string; domains: string[] }

export type AddPartnerContactInput = {
  name: string
  role?: string
  email: string
  mobile?: string
  topic: ApiPartnerTopic
  suggest: boolean
  /** One UUID for one Add: sending it again adds nothing. */
  request_key: string
}

export type ApiPartnerContact = { id: number; partner_id: number; name_en: string; name_ar: string; role_en: string | null; role_ar: string | null; email: string; mobile: string | null; topics: ApiPartnerTopic[]; suggest: boolean }

/** One partner (MSG-10, docs/api/messages-partner.md). `billing` is null without the permission `billing.insurer.read`; `owed` is null until the first claim was sent. */
export type ApiPartnerDetail = {
  id: number
  initials: string
  tone: ApiPartnerRow["tone"]
  name_en: string
  name_ar: string
  type: ApiPartnerType
  since_year: number | null
  domains: string[]
  open_count: number
  centre: { name_en: string; name_ar: string } | null
  contacts_total: number
  /** The first 200, oldest first. */
  contacts: Pick<ApiPartnerContact, "id" | "name_en" | "name_ar" | "role_en" | "role_ar" | "email">[]
  linked:
    | {
        kind: "agreement"
        no: string | null
        billing: { insurer_id: number; valid_to: string | null; status: "active" | "ending" | "ended" | "unsigned"; owed: { amount: number; overdue_claims: number } | null } | null
      }
    | { kind: "text"; en: string; ar: string }
    | null
  who: { mailboxes: string[]; teams: { name_en: string; name_ar: string }[] }
  counts: Record<ApiPartnerThreadFilter, number>
  /** This person has Send as on a mailbox. */
  can_send: boolean
}

export type ApiPartnerThreadFilter = "all" | "open" | "preauth" | "claims"
/** `open` false: this person may not open it, so `last` is null, and `subject` is null when it would give a patient away. */
export type ApiPartnerThread = {
  id: number
  open: boolean
  subject: string | null
  status: "waitingUs" | "waitingThem" | "closed" | null
  mailbox: { short: string; kind: "shared" | "personal" | "linked"; provider: "m365" | "google" | "imap" }
  last: { at: string; name: string; you: boolean } | null
}

const base = "/api/messages/partners"

export const listMsgPartners = (query: { type: ApiPartnerFilter; q?: string; page: number }, signal?: AbortSignal) =>
  api.get<ApiPartnerPage>(base, { query: { type: query.type, q: query.q || undefined, page: query.page }, signal })

export const listMsgPartnerOptions = (signal?: AbortSignal) => api.get<{ data: ApiPartnerOption[] }>(`${base}/options`, { signal })

export const checkPartnerContact = (partnerId: number, email: string, signal?: AbortSignal) => api.get<{ data: { taken: boolean } }>(`${base}/${partnerId}/contacts/check`, { query: { email }, signal })

export const addPartnerContact = (partnerId: number, input: AddPartnerContactInput) => api.post<{ data: ApiPartnerContact }>(`${base}/${partnerId}/contacts`, input)

export const getMsgPartner = (id: number, signal?: AbortSignal) => api.get<{ data: ApiPartnerDetail }>(`${base}/${id}`, { signal })

/** Five conversations without a cursor, twenty with one. */
export const listPartnerThreads = (id: number, query: { filter: ApiPartnerThreadFilter; cursor?: string }, signal?: AbortSignal) =>
  api.get<{ data: ApiPartnerThread[]; meta: { next_cursor: string | null } }>(`${base}/${id}/threads`, { query: { filter: query.filter, cursor: query.cursor }, signal })
