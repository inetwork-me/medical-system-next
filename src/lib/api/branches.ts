import { api } from "./client.ts"

/** Settings > Branches (SET-02): shapes and calls of /api/settings/branches (docs/api/settings-branches.md in the API repo). */
export type ApiBranchStatus = "open" | "draft" | "closed"
export type ApiFridayRule = "closed" | "evening" | "open"

export type ApiBranchRow = {
  id: number
  key: string
  name_en: string
  name_ar: string
  city: string | null
  address_en: string | null
  address_ar: string | null
  phone: string | null
  status: ApiBranchStatus
  is_main: boolean
  opens: string | null
  closes: string | null
  friday_rule: ApiFridayRule
  show_on_booking: boolean
  /** A draft's month: the first day of the month it was added. */
  planned_opening: string | null
  modules_on: number
  modules_total: number
  staff_count: number
}

export type BranchList = { data: ApiBranchRow[]; meta: { branch_limit: number | null } }
export type BranchOne = { data: ApiBranchRow; meta?: { branch_limit: number | null } }

export type NewBranchInput = {
  name: string
  city: string
  address?: string
  phone?: string
  copy_hours_from?: string
  copy_modules: boolean
}

export type BranchPatch = Partial<{
  name_en: string
  name_ar: string
  city: string
  opens: string | null
  closes: string | null
  friday_rule: ApiFridayRule
  show_on_booking: boolean
  status: ApiBranchStatus
}>

export const listBranches = (signal?: AbortSignal) => api.get<BranchList>("/api/settings/branches", { signal })
export const createBranch = (body: NewBranchInput) => api.post<BranchOne>("/api/settings/branches", body)
export const patchBranch = (id: number, body: BranchPatch) => api.patch<BranchOne>(`/api/settings/branches/${id}`, body)

/** The moves the Edit dialog offers for a status (the API refuses any other). The main branch is never offered Closed. */
export function statusMoves(status: ApiBranchStatus, isMain: boolean): ApiBranchStatus[] {
  if (status === "draft") return ["draft", "open"]
  if (status === "open") return isMain ? ["open"] : ["open", "closed"]
  return ["closed", "open"]
}
