import { api } from "./client.ts"

/** Settings > My account (SET-14): the signed-in person's own account, in one answer. */
export type ApiAccountSession = {
  id: number
  kind: "pc" | "phone" | "tablet"
  os: string
  browser: string
  ip: string | null
  last_seen_at: string | null
  current: boolean
}

export type ApiAccount = {
  profile: { name_en: string; name_ar: string; title_en: string; title_ar: string; email: string; mobile: string; photo_url: string | null }
  preferences: { language: "ar" | "en" | null; start_page: string | null; calendar_view: "day" | "week" | "month" | "list" | null }
  alerts: { critical_locked: boolean; mentions: boolean; daily_summary: boolean }
  sign_in: {
    password_changed_at: string | null
    min_length: number
    two_step: { enabled: boolean; method: "authenticator" | "email" | null }
    nafath: { linked: boolean; connected: boolean }
  }
  sessions: ApiAccountSession[]
}

export type AccountAnswer = { data: ApiAccount }

export type AccountInput = {
  name_en: string
  name_ar: string
  title_en: string
  title_ar: string
  mobile: string
  language: "ar" | "en"
  start_page: string
  calendar_view: "day" | "week" | "month" | "list"
  mentions: boolean
  daily_summary: boolean
}

export type PasswordInput = { current_password: string; new_password: string; new_password_confirmation: string; sign_out_others: boolean }

export const getAccount = (signal?: AbortSignal) => api.get<AccountAnswer>("/api/me/account", { signal })
export const putAccount = (body: AccountInput) => api.put<AccountAnswer>("/api/me/account", body)
export const changeMyPassword = (body: PasswordInput) => api.post<{ data: { password_changed_at: string | null; signed_out_others: boolean } }>("/api/me/password", body)
export const endMySession = (id: number | "others") => api.delete<{ data: { ended: number } }>(`/api/me/sessions/${id}`)

export function uploadMyPhoto(file: File) {
  const form = new FormData()
  form.append("photo", file)
  return api.post<{ data: { photo_url: string | null } }>("/api/me/photo", form)
}
