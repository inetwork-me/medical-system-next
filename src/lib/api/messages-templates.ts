import { api } from "./client.ts"

/**
 * Messages > Templates and signatures (MSG-03): shapes and calls (docs/api/messages-templates.md in the API repo). Nothing here reaches
 * Meta or a mail or SMS provider: a WhatsApp text is stored as waiting for approval.
 */

export type ApiTemplateAudience = "patients" | "partners" | "staff"
export type ApiTemplateChannel = "sms" | "whatsapp" | "email" | "chat"
type ApiBi = { en: string; ar: string }

export type ApiMsgTemplate = {
  id: number
  name_en: string
  name_ar: string
  audience: ApiTemplateAudience
  channels: ApiTemplateChannel[]
  text_en: string
  text_ar: string
  used: number
  /** Null when the template does not use WhatsApp; `approved_on` is a date (YYYY-MM-DD) once approved. */
  whatsapp: { state: "approved" | "pending"; approved_on: string | null } | null
  auto: ApiBi | null
  replies: ApiBi | null
}

/** The numbers of the filter buttons; they do not follow the search. */
export type ApiTemplateCounts = Record<"all" | ApiTemplateAudience, number>
export type ApiTemplatePage = { data: ApiMsgTemplate[]; meta: { page: number; per_page: number; total: number; counts: ApiTemplateCounts } }

export type SaveMsgTemplateInput = Pick<ApiMsgTemplate, "name_en" | "name_ar" | "audience" | "channels" | "text_en" | "text_ar">

export type ApiMsgSignature = {
  /** `me`, `mailbox-{id}` or `branch` (the locked footer). */
  id: string
  kind: "user" | "mailbox" | "branch"
  /** The mailbox name; null for the caller's own and for the footer. */
  title: ApiBi | null
  address: string | null
  lines_en: string[]
  lines_ar: string[]
  logo: boolean
  on_replies: boolean
  locked: boolean
  can_edit: boolean
}

export type SaveMsgSignatureInput = Pick<ApiMsgSignature, "lines_en" | "lines_ar" | "logo" | "on_replies">

const base = "/api/messages"

export const listMsgTemplates = (query: { audience: "all" | ApiTemplateAudience; q?: string; page: number }, signal?: AbortSignal) =>
  api.get<ApiTemplatePage>(`${base}/templates`, { query: { audience: query.audience, q: query.q || undefined, page: query.page }, signal })

export const createMsgTemplate = (body: SaveMsgTemplateInput) => api.post<{ data: ApiMsgTemplate }>(`${base}/templates`, body)

export const updateMsgTemplate = (id: number, body: SaveMsgTemplateInput) => api.put<{ data: ApiMsgTemplate }>(`${base}/templates/${id}`, body)

export const listMsgSignatures = (signal?: AbortSignal) => api.get<{ data: ApiMsgSignature[] }>(`${base}/signatures`, { signal })

export const saveMsgSignature = (id: string, body: SaveMsgSignatureInput) => api.put<{ data: ApiMsgSignature }>(`${base}/signatures/${id}`, body)
