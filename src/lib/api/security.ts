import { api } from "./client.ts"

/** Settings > Security (SET-08): shapes and calls of /api/settings/security (docs/api/settings-security.md in the API repo). */
export type ApiPolicy = {
  nafath_enabled: boolean
  password_enabled: boolean
  min_length: number
  change_days: number
  lockout_tries: number
  lockout_minutes: number
  idle_shared_minutes: number
  personal_session_hours: number
  one_session_reception: boolean
  admin_only_trusted: boolean
}

export type ApiNetwork = {
  id: number
  name_en: string
  name_ar: string
  range: string
  allow_admin: boolean
  /** The caller's address (as the server sees it) is in this range. */
  you_are_here: boolean
}

export type ApiSecurityRole = { key: string; name_en: string; name_ar: string }

export type ApiSecurityPage = {
  policy: ApiPolicy
  /** Keys of the roles that must use 2-step. */
  two_step_roles: string[]
  roles: ApiSecurityRole[]
  networks: ApiNetwork[]
  /** One entry per active person without 2-step: the keys of the roles that person has. */
  without_two_step: string[][]
}

export type SecurityPageAnswer = { data: ApiSecurityPage; meta: { your_ip: string | null } }
export type NetworkOne = { data: ApiNetwork }

export type SecurityInput = ApiPolicy & { two_step_roles: string[] }
export type NetworkInput = { name: string; range: string; allow_admin: boolean }

export const getSecurity = (signal?: AbortSignal) => api.get<SecurityPageAnswer>("/api/settings/security", { signal })
export const putSecurity = (body: SecurityInput) => api.put<SecurityPageAnswer>("/api/settings/security", body)
export const addTrustedNetwork = (body: NetworkInput) => api.post<NetworkOne>("/api/settings/security/networks", body)
export const removeTrustedNetwork = (id: number) => api.delete<{ data: { id: number } }>(`/api/settings/security/networks/${id}`)
