import { api } from "./client.ts"

/** Settings > Plan and subscription (SET-11): shapes and calls of /api/settings/plan (docs/api/settings-plan.md in the API repo). */
export type ApiPlanId = "basic" | "pro" | "hospital"
export type ApiBilling = "yearly" | "monthly"
export type ApiAddonId = "eyes_dental" | "extra_branch" | "sms_bundle"

/** A row of the plan catalogue. `max_branches` empty means any number of branches. */
export type ApiPlanDef = {
  id: ApiPlanId
  name_en: string
  name_ar: string
  monthly_price: number
  max_branches: number | null
  max_users: number
  inpatients: boolean
}

export type ApiPlanCurrent = ApiPlanDef & { sms_quota: number; whatsapp_quota: number; storage_gb_quota: number }

export type ApiSubInvoice = {
  no: string
  amount: number
  /** YYYY-MM-DD */
  issued_on: string
  description_en: string
  description_ar: string
  paid: boolean
}

export type ApiPlanUsage = {
  users: { used: number; limit: number }
  /** `limit` empty means any number of branches. */
  branches: { used: number; limit: number | null }
  /** The three below are stored counters: the providers that fill them are not connected yet. */
  sms: { used: number; quota: number }
  whatsapp: { used: number; quota: number }
  storage_gb: { used: number; quota: number }
  /** False while the plan's SMS, WhatsApp and storage figures are not confirmed (D58). */
  figures_confirmed: boolean
}

export type PlanData = {
  plan: ApiPlanCurrent
  billing: ApiBilling
  /** YYYY-MM-DD */
  renews_on: string
  days_left: number
  usage: ApiPlanUsage
  addons: { id: ApiAddonId; on: boolean; price: number }[]
  plans: ApiPlanDef[]
  payment: { method: string; invoice_email: string | null; vat: string | null }
  invoices: ApiSubInvoice[]
}

export type PlanMeta = {
  today: string
  yearly_months: number
  term_days: Record<ApiBilling, number>
  invoices_total: number
  /** Set by a change or a purchase: the invoice it raised, when it raised one. */
  invoice?: { no: string; amount: number } | null
}

export type PlanPage = { data: PlanData; meta: PlanMeta }

export const getPlan = (signal?: AbortSignal) => api.get<PlanPage>("/api/settings/plan", { signal })
export const changePlan = (plan: ApiPlanId, billing: ApiBilling) => api.post<PlanPage>("/api/settings/plan/change", { plan, billing })
export const buyAddon = (addon: ApiAddonId) => api.post<PlanPage>("/api/settings/plan/addons", { addon })
/** One invoice as a PDF, or every invoice when no number is given. */
export const invoicesPdf = (no?: string) => api.blob(no ? `/api/settings/plan/invoices/${encodeURIComponent(no)}/pdf` : "/api/settings/plan/invoices/pdf")
