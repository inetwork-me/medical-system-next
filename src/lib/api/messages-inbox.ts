import { api } from "./client.ts"
import type { ApiMailLevel } from "./messages-accounts.ts"

/** Messages > Inbox (MSG-04): shapes and calls (docs/api/messages-inbox.md in the API repo). Nothing here reaches a mail provider. */

export type ApiInboxView = "inbox" | "flagged" | "sent" | "drafts"
export type ApiInboxFilter = "all" | "unread" | "mine"

export type ApiInboxMailbox = {
  id: number
  address: string
  short: string
  name_en: string
  name_ar: string
  kind: "shared" | "personal" | "linked"
  provider: "m365" | "google" | "imap"
  level: ApiMailLevel
  unread: number
}

/** `unread` and `mine` count the Inbox view; every number follows the same rule as the lists. */
export type ApiInboxCounts = { unread: number; mine: number; flagged: number; sent: number; drafts: number; mailboxes: ApiInboxMailbox[] }

export type ApiMailLinkKind = "patient" | "visit" | "invoice" | "claim" | "contract" | "request"
export type ApiMailPatient = { id: number; name_en: string; name_ar: string; sex: "m" | "f" }
/** `ref` is the record's number; a claim that was not submitted is `draft:{invoice number}`. `patient` is set for kind `patient` only; `auto`: found by a number in the mail. */
export type ApiMailLink = { kind: ApiMailLinkKind; ref: string; patient: ApiMailPatient | null; auto?: boolean }

export type ApiMailRow = {
  id: number
  mailbox_id: number
  folder: "inbox" | "sent" | "drafts" | "archive"
  subject: string
  snippet: string
  sender: { name: string; initials: string; person: boolean }
  unread: boolean
  flagged: boolean
  files: number
  /** A UTC instant. */
  last_at: string
  link: ApiMailLink | null
}

/** `stored`: the file itself is on the API and can be downloaded. */
export type ApiMailFile = { id: number; name: string; kind: string; size: number; stored: boolean }
export type ApiMailMessage = {
  id: number
  at: string
  encrypted: boolean
  /** `queued`: written here and waiting for the mail service. Null for received mail. */
  delivery: "queued" | null
  from: { name: string; email: string; org: string | null; staff: boolean }
  to: string[]
  body: string[]
  files: ApiMailFile[]
}

export type ApiMailAssignee = { id: number; name_en: string; name_ar: string }

export type ApiMailThread = ApiMailRow & {
  links: ApiMailLink[]
  link_replies: boolean
  assignee: ApiMailAssignee | null
  /** The newest 20, oldest first. */
  messages: ApiMailMessage[]
}

export type ApiMailPage = { data: ApiMailRow[]; meta: { next_cursor: string | null } }

export type ApiMailQuery = { view: ApiInboxView; mailbox?: number; filter: ApiInboxFilter; q?: string; cursor?: string; limit: number }

/** A person of the mailbox; `why_not` says why they cannot take the email. */
export type ApiMailCandidate = ApiMailAssignee & { title_en: string | null; title_ar: string | null; load: number; why_not: "cant_open" | "cant_reply" | null }

export type ApiMailLinkable =
  | { kind: "patient"; ref: string; patient: ApiMailPatient }
  | { kind: "visit"; ref: string; at: string | null; clinic_en: string | null; clinic_ar: string | null }
  | { kind: "invoice" | "claim"; ref: string; at: string | null; payer: string; payer_en: string | null; payer_ar: string | null }
  | { kind: "contract"; ref: string; party_en: string | null; party_ar: string | null }
  | { kind: "request"; ref: string; asked_by: string | null }

export type MailChange = { unread?: false; flagged?: boolean; archived?: true }

const base = "/api/messages"

export const getInboxCounts = (signal?: AbortSignal) => api.get<{ data: ApiInboxCounts }>(`${base}/counts`, { signal })

export const listMailThreads = (query: ApiMailQuery, signal?: AbortSignal) =>
  api.get<ApiMailPage>(`${base}/threads`, {
    query: { view: query.view, mailbox: query.mailbox, filter: query.filter, q: query.q || undefined, cursor: query.cursor, limit: query.limit },
    signal,
  })

/** Opens the thread in the reading pane; the API logs it when the mail is linked to a patient or sits in a shared mailbox. */
export const openMailThread = (id: number, signal?: AbortSignal) => api.get<{ data: ApiMailThread }>(`${base}/threads/${id}`, { signal })

export const changeMailThread = (id: number, change: MailChange) => api.patch<{ data: Pick<ApiMailRow, "id" | "unread" | "flagged" | "folder"> }>(`${base}/threads/${id}`, change)

export const listMailAssignees = (id: number, signal?: AbortSignal) => api.get<{ data: ApiMailCandidate[] }>(`${base}/threads/${id}/assignees`, { signal })

/** `remind`: keep tomorrow as the day of the reminder. Nothing sends it yet. */
export const assignMailThread = (id: number, userId: number, note: string | null, remind: boolean) => api.put<{ data: ApiMailAssignee }>(`${base}/threads/${id}/assignee`, { user_id: userId, note, remind })

export const searchMailLinkables = (q: string, signal?: AbortSignal) => api.get<{ data: ApiMailLinkable[] }>(`${base}/linkables`, { query: { q }, signal })

/** `visible` false: the new patient link closed the thread to the person who made it. */
export const linkMailThread = (id: number, kind: ApiMailLinkKind, ref: string, later: boolean) =>
  api.post<{ data: { links: ApiMailLink[]; visible: boolean } }>(`${base}/threads/${id}/links`, { kind, ref, later })
