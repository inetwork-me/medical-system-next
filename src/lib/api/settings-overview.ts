import { api } from "./client.ts"

/** Settings home (SET-15): shape and call of /api/settings/overview (docs/api/settings-overview.md in the API repo). */
export type ApiSettingsAttention =
  /** `days_left` is below zero when the certificate has ended. */
  | { kind: "zatca"; section: "integrations"; days_left: number; branch_en: string; branch_ar: string }
  /** `required_from`: the day 2-step was switched on for doctors and billing, or null when it is not on for both or has no day. */
  | { kind: "two_step"; section: "users"; count: number; required_from: string | null }
  | { kind: "invites"; section: "users"; count: number; soon: number }
  | { kind: "sms"; section: "plan"; percent: number; used: number; quota: number }

/** A section the reader may not open is not in the answer. */
export type ApiSettingsSections = {
  branches?: { open: number; draft: number }
  plan?: { name_en: string; name_ar: string; renews_on: string }
  users?: { active: number; invited: number }
  roles?: { count: number }
  modules?: { count: number }
  integrations?: { connected: number; warnings: number }
  security?: { two_step_roles: number }
  notifications?: { rules: number; quiet: { from: string; to: string } | null }
}

export type ApiSettingsOverview = {
  attention: ApiSettingsAttention[]
  sections: ApiSettingsSections
  /** Sections with an amber dot. */
  dots: ("users" | "integrations")[]
}

export const getSettingsOverview = (signal?: AbortSignal) => api.get<{ data: ApiSettingsOverview }>("/api/settings/overview", { signal })
