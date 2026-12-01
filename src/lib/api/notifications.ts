import { api } from "./client.ts"

/** Settings > Notifications (SET-10): shapes and calls of /api/settings/notification-rules (docs/api/settings-notifications.md in the API repo). */
export type ApiRecipient =
  | "orderingDoctor"
  | "nurseInCharge"
  | "headOfDept"
  | "privacyOfficer"
  | "medicalDirector"
  | "it"
  | "billingManager"
  | "claimsTeam"
  | "theDoctor"
  | "hr"
  | "clinicManager"
  | "reception"
  | "admin"
export type ApiChannel = "app" | "sms" | "email"
export type ApiEventKey = "critical-lab" | "restricted-file" | "zatca-failed" | "claim-rejected" | "credential-expiring" | "no-shows" | "sms-balance"

export type ApiNotificationRule = {
  id: number
  event_key: ApiEventKey
  urgent: boolean
  recipients: ApiRecipient[]
  allowed_recipients: ApiRecipient[]
  channels: ApiChannel[]
  escalate_after_minutes: number | null
  escalate_to: ApiRecipient | null
  reminder_plan: string | null
  ignore_quiet: boolean
}
export type ApiQuietHours = { enabled: boolean; from: string; to: string }

export type NotificationRulesPage = { data: { rules: ApiNotificationRule[]; quiet_hours: ApiQuietHours } }
export type NotificationRuleOne = { data: ApiNotificationRule }
export type QuietHoursOne = { data: ApiQuietHours }

export type NotificationRuleInput = {
  recipients: ApiRecipient[]
  channels: ApiChannel[]
  ignore_quiet: boolean
  escalate_after_minutes?: number
  escalate_to?: ApiRecipient | null
  reminder_plan?: string
}

export const getNotificationRules = (signal?: AbortSignal) => api.get<NotificationRulesPage>("/api/settings/notification-rules", { signal })
export const putNotificationRule = (id: number, body: NotificationRuleInput) => api.put<NotificationRuleOne>(`/api/settings/notification-rules/${id}`, body)
export const putQuietHours = (enabled: boolean) => api.put<QuietHoursOne>("/api/settings/quiet-hours", { enabled })
