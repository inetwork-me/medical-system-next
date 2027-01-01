import { api, publicApi } from "./client.ts"

/** Settings > Users (SET-04): shapes and calls of /api/settings/users (docs/api/settings-users.md in the API repo). */
export type ApiUserStatus = "active" | "invited" | "deactivated"
export type ApiUserFilter = "all" | "active" | "invited" | "no2fa"

export type ApiUserRole = { id: number; key: string; name_en: string; name_ar: string }
export type ApiUserBranch = { id: number; key: string; name_en: string; name_ar: string; status: "open" | "draft" }

export type ApiUserRow = {
  id: number
  name_en: string
  name_ar: string
  email: string
  status: ApiUserStatus
  two_step: boolean
  roles: ApiUserRole[]
  clinic: { en: string; ar: string } | null
  all_branches: boolean
  branches: ApiUserBranch[]
  last_active_at: string | null
  invited_at: string | null
  invite_expires_at: string | null
  nafath_required: boolean
  start_date: string | null
}

export type ApiUserTiles = { active: number; invited: number; invites_soon: number; no_two_step: number; deactivated: number }
export type ApiUserCounts = { all: number; active: number; invited: number; no2fa: number }

export type ApiInviteRole = { id: number; key: string; name_en: string; name_ar: string; all_branches: boolean }
export type ApiInviteBranch = { id: number; key: string; name_en: string; name_ar: string; status: "open" | "draft" }
/** A live clinic of the session branch. */
export type ApiInviteClinic = { id: number; branch_id: number; name_en: string; name_ar: string }
export type ApiUserOptions = { roles: ApiInviteRole[]; branches: ApiInviteBranch[]; clinics: ApiInviteClinic[] }

export type UserSummary = { invite_days: number; tiles: ApiUserTiles; counts: ApiUserCounts }
export type UserList = {
  data: ApiUserRow[]
  meta: UserSummary & { total: number; offset: number; limit: number; has_more: boolean; options?: ApiUserOptions }
}
export type UserOne = { data: ApiUserRow; meta: UserSummary }

export type UserQuery = { filter: ApiUserFilter; q: string }

export type InviteUserInput = {
  name: string
  mobile: string
  email: string
  role_id: number
  branch_ids: number[]
  all_branches: boolean
  clinic_id?: number
  start_date?: string
  nafath_first: boolean
}

const query = (q: UserQuery) => ({ filter: q.filter === "all" ? undefined : q.filter, q: q.q.trim() || undefined })

/** One page. The first page of a view also asks for what the Invite dialog offers (roles, branches and clinics). */
export const listUsers = (q: UserQuery, page: { offset: number; limit: number }, opts: { options?: boolean; signal?: AbortSignal } = {}) =>
  api.get<UserList>("/api/settings/users", {
    query: { ...query(q), offset: page.offset || undefined, limit: page.limit, include: opts.options ? "options" : undefined },
    signal: opts.signal,
  })

export const inviteUser = (body: InviteUserInput) => api.post<UserOne>("/api/settings/users/invite", body)
export const resendUserInvite = (id: number) => api.post<UserOne>(`/api/settings/users/${id}/resend-invite`)
export const exportUsers = (q: UserQuery) => api.blob("/api/settings/users/export", { query: query(q) })

/** POST /api/auth/invite/accept: the first password from the link in the email. Errors: reset_expired (401), validation (422). */
export const acceptInvite = (token: string, password: string, confirmation: string) =>
  publicApi.post<{ message: string }>("/api/auth/invite/accept", { token, password, password_confirmation: confirmation })

/* ---- One user (SET-05): GET /api/settings/users/{id} and the account actions ---- */

export type ApiTwoStepMethod = "email" | "sms" | "authenticator"
export type ApiDeviceKind = "pc" | "phone" | "tablet"
export type ApiDeviceOs = "windows" | "mac" | "linux" | "android" | "ios" | "ipad" | "other"
export type ApiDeviceBrowser = "chrome" | "edge" | "firefox" | "safari" | "opera" | "other"

export type ApiDevice = {
  id: number
  kind: ApiDeviceKind
  os: ApiDeviceOs
  browser: ApiDeviceBrowser
  ip: string | null
  last_seen_at: string | null
  current: boolean
}

export type ApiActivity = { at: string; kind: string; summary: string | null; summary_ar: string | null }
export type ApiTaker = { id: number; name_en: string; name_ar: string; role_en: string | null; role_ar: string | null }

/** Effective access from the user's roles as saved (the union; the wider scope wins). */
export type ApiAccess = {
  modules: Record<string, Partial<Record<"view" | "create" | "edit" | "approve" | "export", "all" | "own">>>
  settings: Record<string, "edit" | "view">
}

export type ApiUserDetail = ApiUserRow & {
  two_step_method: ApiTwoStepMethod | null
  two_step_since: string | null
  deactivated_at: string | null
  is_me: boolean
  extra: { en: string; ar: string }[]
  last_admin: boolean
  open_items: number
  takers: ApiTaker[]
  access: ApiAccess
  devices: ApiDevice[]
  activity: ApiActivity[]
}

export type UserDetailAnswer = { data: ApiUserDetail }
export type IdentityCheck = "in_person" | "video" | "nafath"

export const getUser = (id: number, signal?: AbortSignal) => api.get<UserDetailAnswer>(`/api/settings/users/${id}`, { signal })
export const resetUserTwoStep = (id: number, method: IdentityCheck) => api.post<UserDetailAnswer>(`/api/settings/users/${id}/reset-two-step`, { method })
export const deactivateUser = (id: number, body: { move_to?: number; remove_shared?: boolean } = {}) => api.post<UserDetailAnswer>(`/api/settings/users/${id}/deactivate`, body)
export const reactivateUser = (id: number) => api.post<UserDetailAnswer>(`/api/settings/users/${id}/reactivate`)
export const endUserSession = (id: number, sessionId: number) => api.delete<{ data: { id: number; current: boolean } }>(`/api/settings/users/${id}/sessions/${sessionId}`)
