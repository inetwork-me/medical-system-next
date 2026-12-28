import { api } from "./client.ts"

/** Settings > Modules (SET-07): shapes and calls of /api/settings/branches/{branch}/modules (docs/api/settings-modules.md in the API repo). */
export type ApiModuleKey = "dashboard" | "patients" | "appointments" | "doctors" | "clinics" | "lab" | "physiotherapy" | "homecare" | "imaging" | "billing" | "records" | "reports" | "messages" | "sales" | "pharmacy" | "treasury" | "stock" | "eyes_dental"

export type ApiModuleTab = { key: string; on: boolean }

export type ApiModulesBranch = { id: number; key: string; name_en: string; name_ar: string; status: "open" | "draft" | "closed" }

/** One of the thirteen rows. A turn-off scheduled for tonight leaves `on` true until it runs. */
export type ApiModuleRow = {
  key: ApiModuleKey
  always_on: boolean
  on: boolean
  /** Switched off for the whole group by the platform: it cannot be switched on here. */
  platform_off: boolean
  open_items: number
  tabs: ApiModuleTab[]
  /** ISO 8601, in the centre's time zone. */
  scheduled_off_at: string | null
  /** HH:MM */
  scheduled_off_time: string | null
  /** Eyes and dental only: the first other open branch that has it on. */
  refer_to: { key: string; name_en: string; name_ar: string } | null
}

export type ApiBranchModules = { branch: ApiModulesBranch; modules: ApiModuleRow[] }
export type ModulesPage = { data: ApiBranchModules; meta: { branches: ApiModulesBranch[]; tonight: string } }
export type ModuleOne = { data: ApiModuleRow }
export type ModuleStateInput = { state: "on" } | { state: "off"; when: "now" | "tonight" }

/** `branch` is an id, a branch key, or `current` for the branch of the session. */
const base = (branch: string | number) => `/api/settings/branches/${encodeURIComponent(String(branch))}/modules`

export const getBranchModules = (branch: string | number, signal?: AbortSignal) => api.get<ModulesPage>(base(branch), { signal })
export const putModule = (branch: number, module: ApiModuleKey, body: ModuleStateInput) => api.put<ModuleOne>(`${base(branch)}/${module}`, body)
export const putModuleTab = (branch: number, module: ApiModuleKey, tab: string, on: boolean) => api.put<ModuleOne>(`${base(branch)}/${module}/tabs/${tab}`, { on })
export const cancelModuleSchedule = (branch: number, module: ApiModuleKey) => api.delete<ModuleOne>(`${base(branch)}/${module}/schedule`)
