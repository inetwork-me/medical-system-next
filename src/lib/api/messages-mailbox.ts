import { api } from "./client.ts"
import type { ApiMailLevel } from "./messages-accounts.ts"

/** Messages > Mailbox access (MSG-02): shapes and calls (docs/api/messages-mailbox-access.md in the API repo). Nothing here reaches a mail provider. */

export type ApiMailPerson = {
  id: number
  name_en: string
  name_ar: string
  title_en: string | null
  title_ar: string | null
}

export type ApiMailboxPerson = {
  user: ApiMailPerson
  level: ApiMailLevel
  /** `person` with `by` empty means IT. */
  via: { kind: "role" | "branch" | "person"; rule_id: number | null; by: ApiMailPerson | null }
  /** `YYYY-MM-DD` or null (no end date). */
  until: string | null
}

export type ApiMailboxRule = {
  id: number
  level: ApiMailLevel
  limit: string | null
  role: string
  role_en: string
  role_ar: string
}

export type ApiAccessChange = {
  id: number
  /** A UTC instant. */
  at: string
  kind: "granted" | "changed" | "removed" | "exported"
  actor: { id: number; name_en: string; name_ar: string } | null
  subject: { id: number; name_en: string; name_ar: string } | null
  level: ApiMailLevel | null
  until: string | null
  notify: boolean
}

export type ApiMailboxAccess = {
  mailbox: {
    id: number
    address: string
    short: string
    name_en: string
    name_ar: string
    provider: "m365" | "google" | "imap"
    signature: "branch" | "cardiology" | null
    keep_years: number
    last_sync_at: string | null
    branch: { id: number; name_en: string; name_ar: string } | null
  }
  /** The true number of people with current access; `people` holds at most 200. */
  people_total: number
  people: ApiMailboxPerson[]
  rules: ApiMailboxRule[]
  /** The latest 8 changes, newest first. */
  changes: ApiAccessChange[]
  me: { id: number; can_export_log: boolean }
}

export type SaveAccessInput = { level: ApiMailLevel; until: string | null; notify: boolean }

export const getMailboxAccess = (id: number | string, signal?: AbortSignal) => api.get<{ data: ApiMailboxAccess }>(`/api/messages/mailboxes/${id}`, { signal })

export const getMailboxCandidates = (id: number | string, signal?: AbortSignal) => api.get<{ data: ApiMailPerson[] }>(`/api/messages/mailboxes/${id}/candidates`, { signal })

export const saveMailboxMember = (id: number | string, userId: number, input: SaveAccessInput) =>
  api.put<{ data: ApiMailboxPerson; event: ApiAccessChange }>(`/api/messages/mailboxes/${id}/members/${userId}`, input)

export const removeMailboxMember = (id: number | string, userId: number) => api.delete<{ event: ApiAccessChange }>(`/api/messages/mailboxes/${id}/members/${userId}`)

/** The CSV of the access changes (the export is written to the log by the server). */
export const exportMailboxLog = (id: number | string) => api.blob(`/api/messages/mailboxes/${id}/access-log.csv`)
