import { api } from "./client.ts"

/** Settings > Roles (SET-06): shapes and calls of /api/settings/roles (docs/api/settings-roles.md in the API repo). */
export type ApiScope = "all" | "own"
export type ApiGrantAction = "view" | "create" | "edit" | "approve" | "export"
export type ApiModuleGrants = Partial<Record<ApiGrantAction, ApiScope>>
export type ApiSectionGrant = "view" | "edit"

export type ApiRoleRow = {
  id: number
  /** The machine name: `reception`, `night-desk`. The page keeps it in the address (?role=). */
  key: string
  name_en: string
  name_ar: string
  about: string | null
  /** The Arabic of `about`; only the default roles have it. */
  about_ar: string | null
  locked: boolean
  /** `key` of the role it was copied from. */
  copied_from: string | null
  /** Active users with the role. */
  members: number
  modules: Partial<Record<string, ApiModuleGrants>>
  settings: Partial<Record<string, ApiSectionGrant>>
}

export type RoleList = { data: ApiRoleRow[] }
export type RoleOne = { data: ApiRoleRow }

export type RoleGrantsInput = {
  modules: Partial<Record<string, ApiModuleGrants>>
  settings: Partial<Record<string, ApiSectionGrant>>
}

export type NewRoleInput = { name: string; about?: string; copy_from?: number }

export const listRoles = (signal?: AbortSignal) => api.get<RoleList>("/api/settings/roles", { signal })
export const saveRoleGrants = (id: number, body: RoleGrantsInput) => api.put<RoleOne>(`/api/settings/roles/${id}/grants`, body)
export const createRole = (body: NewRoleInput) => api.post<RoleOne>("/api/settings/roles", body)
