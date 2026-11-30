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
export type ApiUserOptions = { roles: ApiInviteRole[]; branches: ApiInviteBranch[] }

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
  clinic_en?: string
  clinic_ar?: string
  start_date?: string
  nafath_first: boolean
}

const query = (q: UserQuery) => ({ filter: q.filter === "all" ? undefined : q.filter, q: q.q.trim() || undefined })

/** One page. The first page of a view also asks for what the Invite dialog offers (roles and branches). */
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
