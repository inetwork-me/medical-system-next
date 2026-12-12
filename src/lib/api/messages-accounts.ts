import { api } from "./client.ts"

/** Messages > Mail accounts (MSG-01): shapes and calls (docs/api/messages-accounts.md in the API repo). Nothing here reaches a mail provider. */

export type ApiMailConnection = {
  id: number
  provider: "m365" | "google" | "imap"
  status: "connected" | "notConnected" | "error"
  domain: string | null
  mailbox_count: number
  last_sync_at: string | null
}

export type ApiMailGrant = "role" | "branch" | "named"
export type ApiMailLevel = "read" | "reply" | "sendAs" | "manage"
export type ApiPersonalRole = "doctor" | "admin" | "nurse" | "reception"

export type ApiSharedMailbox = {
  id: number
  address: string
  short: string
  name_en: string
  name_ar: string
  purpose_en: string | null
  purpose_ar: string | null
  grant: ApiMailGrant
  /** I hold Manage on it. */
  managed: boolean
  branch: { id: number; name_en: string; name_ar: string } | null
  people: number
  /** The stored unread counter. */
  unread: number
  /** False until the mailbox exists at the mail provider (it does not yet). */
  provider_created: boolean
}

export type ApiMailPolicies = {
  encrypt_outside: boolean
  block_personal_forward: boolean
  chat_care_team_only: boolean
  log_shared_opens: boolean
  allow_personal: boolean
  personal_roles: ApiPersonalRole[]
  personal_sync: "mail" | "mailCalendar"
  never_forward_patient_mail: boolean
  /** Locked by law; never sent back. */
  keep_years: number
}

export type ApiMailAccounts = {
  /** The mail domain, from a connected provider or the centre's own address. */
  domain: string | null
  connections: { m365: ApiMailConnection | null; google: ApiMailConnection | null }
  personal: { allowed: boolean; roles: ApiPersonalRole[]; linked: number; sync: "mail" | "mailCalendar" }
  sms: { status: "connected" | "notConnected" | "error"; sender_name: string | null; whatsapp_number: string | null; approved_templates: number }
  mailboxes: ApiSharedMailbox[]
  policies: ApiMailPolicies
  roles: { name: string; name_en: string; name_ar: string }[]
  branches: { id: number; name_en: string; name_ar: string }[]
  session_branch_id: number
  me: { can_connect_personal: boolean }
}

/** One rule, or the personal-mailbox settings together. Retention is not a field: it is locked. */
export type ApiPolicyPatch = Partial<Omit<ApiMailPolicies, "keep_years">>

export type NewSharedMailboxInput = {
  /** The part before the @. */
  address: string
  display_name: string
  branch_id: number
  signature: "branch" | "cardiology" | "none"
  grant: ApiMailGrant
  role?: string
  level?: ApiMailLevel
}

export const getMailAccounts = (signal?: AbortSignal) => api.get<{ data: ApiMailAccounts }>("/api/messages/accounts", { signal })

export const savePolicies = (patch: ApiPolicyPatch) => api.put<{ data: ApiMailPolicies }>("/api/messages/policies", patch)

export const createSharedMailbox = (input: NewSharedMailboxInput) => api.post<{ data: ApiSharedMailbox }>("/api/messages/mailboxes", input)
