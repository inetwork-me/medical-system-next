import { api } from "./client.ts"
import type { ApiMailLink } from "./messages-inbox.ts"

/** Messages > New message (MSG-06): shapes and calls (docs/api/messages-compose.md in the API repo). A sent email waits as `queued`; nothing leaves the system. */

export type ApiComposeMailbox = {
  id: number
  address: string
  short: string
  name_en: string
  name_ar: string
  kind: "shared" | "personal" | "linked"
  provider: "m365" | "google" | "imap"
  signature: string | null
}
export type ApiComposeSignature = { id: string; title: { en: string; ar: string } }
export type ApiComposeTemplate = { id: number; name_en: string; name_ar: string; text_en: string; text_ar: string }
export type ApiComposeStaff = { id: number; name_en: string; name_ar: string; email: string; title_en: string | null; title_ar: string | null }
/** `mobile`: a code can go by SMS. The number itself is not sent. */
export type ApiComposeContact = {
  id: number
  partner_id: number
  email: string
  name_en: string
  name_ar: string
  role_en: string | null
  role_ar: string | null
  org_en: string
  org_ar: string
  short_en: string | null
  short_ar: string | null
  mobile: boolean
}

/** `type`: uploaded here, from a patient's file, or a file of the forwarded email. */
export type ApiComposeFile = { type: "upload" | "patient" | "forward"; id: number; name: string; kind: string; size: number; patient_id: number | null }
export type ApiComposeParty = { name: string; email: string }

export type ApiComposeDraft = {
  id: number
  mailbox_id: number
  signature: string | null
  to: ApiComposeParty[]
  cc: ApiComposeParty[]
  subject: string
  body: string
  encrypt: boolean
  forward_of: number | null
  files: ApiComposeFile[]
  links: ApiMailLink[]
}
export type ApiComposeForward = {
  id: number
  mailbox_id: number
  subject: string
  message: { at: string; from: ApiComposeParty; body: string[] } | null
  files: ApiComposeFile[]
  links: ApiMailLink[]
}
export type ApiComposeStart = { draft: ApiComposeDraft | null; forward: ApiComposeForward | null }

/** `domain` null: no address of the centre is known, so every recipient is outside. */
export type ApiComposeContext = {
  domain: string | null
  mailboxes: ApiComposeMailbox[]
  signatures: ApiComposeSignature[]
  templates: ApiComposeTemplate[]
  directory: { staff: ApiComposeStaff[]; partners: ApiComposeContact[] }
  policies: { encrypt_outside: boolean; block_personal_forward: boolean; never_forward_patient_mail: boolean }
  personal_mail: string[]
}

export type MailFormInput = {
  id: number | null
  mailbox_id: number
  signature: string | null
  to: ApiComposeParty[]
  cc: ApiComposeParty[]
  subject: string
  body: string
  encrypt: boolean
  files: { type: ApiComposeFile["type"]; id: number }[]
  links: { kind: ApiMailLink["kind"]; ref: string }[]
  forward_of: number | null
}
export type ApiMailFinding = "name" | "mrn" | "nationalId" | "diagnosis" | "file"
/** `already_sent`: this key was used, so the first answer was lost; send again to get that email. */
export type ApiMailScan = { outside: string[]; found: ApiMailFinding[]; needs_check: boolean; already_sent: boolean }
export type ApiSendMode = "normal" | "encrypted" | "redacted" | "as_is"
/** `send_key`: one UUID per form; the server stores one email for it, however many times Send is tried. */
export type SendMailInput = MailFormInput & { send_key: string; mode: ApiSendMode; reason?: string; template_id?: number }
/** `visible` false: the sender may not open the email they sent. `ref`: the number that went in place of the patient's details. `repeated`: the first try had arrived. */
export type ApiSentMail = { id: number; mode: ApiSendMode; visible: boolean; ref: string | null; repeated: boolean }

const base = "/api/messages"

export const getComposeContext = (start: { draft?: string; forward?: string }, signal?: AbortSignal) =>
  api.get<{ data: ApiComposeContext & ApiComposeStart }>(`${base}/compose/context`, { query: { draft: start.draft, forward: start.forward }, signal })

/** Only the draft or the forwarded email, when the rest is already here. */
export const getComposeStart = (start: { draft?: string; forward?: string }, signal?: AbortSignal) =>
  api.get<{ data: ApiComposeStart }>(`${base}/compose/context`, { query: { draft: start.draft, forward: start.forward, only: "start" }, signal })

export const saveMailDraft = (form: MailFormInput) => api.post<{ data: { id: number } }>(`${base}/drafts`, form)

export const scanMail = (form: MailFormInput & { send_key: string }) => api.post<{ data: ApiMailScan }>(`${base}/send/scan`, form)

export const sendMail = (form: SendMailInput) => api.post<{ data: ApiSentMail }>(`${base}/send`, form)

export function uploadMailFile(file: File) {
  const form = new FormData()
  form.append("file", file)
  return api.upload<{ data: ApiComposeFile }>(`${base}/attachments`, form)
}

/** The newest files of a patient the person treats; 404 for everyone else. The API logs it. */
export const listMailPatientFiles = (patientId: number, signal?: AbortSignal) => api.get<{ data: ApiComposeFile[] }>(`${base}/patient-files/${patientId}`, { signal })
