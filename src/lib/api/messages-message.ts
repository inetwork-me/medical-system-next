import { api } from "./client.ts"
import type { ApiMailLevel } from "./messages-accounts.ts"
import type { ApiComposeParty, ApiComposeTemplate } from "./messages-compose.ts"
import type { ApiPartnerRow } from "./messages-partners.ts"
import type { ApiMailAssignee, ApiMailLink, ApiMailLinkable, ApiMailMessage, ApiMailRow } from "./messages-inbox.ts"

/** Messages > Message (MSG-05): shapes and calls (docs/api/messages-message.md in the API repo). A reply waits as `queued`; nothing leaves the system. */

/** Who wrote or received a message, in short: "claims@", a partner's short name or a person. */
export type ApiMailShort = { en: string; ar: string; you: boolean }
/** An earlier message: one line, without its text. */
export type ApiMailLine = { id: number; at: string; summary: string; from_short: ApiMailShort; to_short: ApiMailShort[] }
export type ApiMailFull = ApiMailMessage & ApiMailLine

/** `detail`: what the record search shows of it; null for a patient and for a record this person may not open. */
export type ApiMailLinkRow = ApiMailLink & { detail: ApiMailLinkable | null }

export type ApiMailEventPerson = ApiMailAssignee & { you: boolean }
/** `ref` is `{kind}:{number}` for `linked`. */
export type ApiMailEvent = { id: number; at: string; kind: string; ref: string | null; actor: ApiMailEventPerson | null; subject: ApiMailEventPerson | null }

export type ApiMessageMailbox = {
  id: number
  address: string
  short: string
  name_en: string
  name_ar: string
  kind: "shared" | "personal" | "linked"
  provider: "m365" | "google" | "imap"
  level: ApiMailLevel
  people: number
}

/** `signature` null: switched off for replies. */
export type ApiMailReplyCard = { to: ApiComposeParty; signature: { en: string; ar: string } | null; templates: ApiComposeTemplate[] }

export type ApiMessagePage = ApiMailRow & {
  links: ApiMailLinkRow[]
  link_replies: boolean
  assignee: ApiMailAssignee | null
  message_count: number
  started: { at: string; name: string; you: boolean } | null
  /** The newest 100 without the latest, oldest first. */
  earlier: ApiMailLine[]
  latest: ApiMailFull | null
  mailbox: ApiMessageMailbox
  /** Null when this person may not reply, or nobody can be answered. */
  reply: ApiMailReplyCard | null
  events: ApiMailEvent[]
  /** Null when it is with no partner, or without the permission `messages.partner.read`. */
  partner: Pick<ApiPartnerRow, "id" | "initials" | "tone" | "name_en" | "name_ar" | "type" | "open_count"> | null
}

/** `send_key`: one UUID per reply; the server stores one reply for it. `files` are uploads of this person. */
export type MailReplyInput = { text: string; files: number[]; template_id: number | null; send_key: string }

const base = "/api/messages"

/** 404: no such email. 403: it exists, but this person may not open it. The API logs the open. */
export const openMessagePage = (id: number, signal?: AbortSignal) => api.get<{ data: ApiMessagePage }>(`${base}/threads/${id}/page`, { signal })

export const openMailMessage = (thread: number, message: number, signal?: AbortSignal) => api.get<{ data: ApiMailMessage }>(`${base}/threads/${thread}/messages/${message}`, { signal })

/** 422 on `text` with `patient_data`: patient data for outside on an email that is not linked to anybody. */
export const replyToMail = (thread: number, input: MailReplyInput) => api.post<{ data: { message: ApiMailFull; events: ApiMailEvent[] } }>(`${base}/threads/${thread}/replies`, input)

/** Only a file with `stored` can be downloaded. The API logs it. */
export const downloadMailFile = (file: number) => api.blob(`${base}/attachments/${file}`)
