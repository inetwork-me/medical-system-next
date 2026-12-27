import { api } from "./client.ts"

/** Settings > Roles > Approval limits (SET-16): shapes and calls of /api/settings/approval-limits (docs/api/settings-roles.md in the API repo). */
export type ApiLimitRole = "cashier" | "treasurer" | "branch_manager" | "finance"
export type ApiLimitRequest = "discount" | "voucher" | "refund" | "cancel_receipt" | "reprint" | "handover"
export type ApiLimitKind = "none" | "any" | "yes" | "asks" | "pct" | "sar" | "copies" | "from_copy" | "note_over" | "accept_return" | "write_off_up_to"
export type ApiLimitCell = { kind: ApiLimitKind; value: number | null }
export type ApiLimitCells = Record<ApiLimitRole, ApiLimitCell>

export type ApiApprovalLimits = {
  branch_id: number
  /** The branches to pick from (drafts are left out). */
  branches: { id: number; name_en: string; name_ar: string }[]
  requests: { request: ApiLimitRequest; limits: ApiLimitCells }[]
}

/** The codes of a refused save, in `fieldErrors["limits.<role>"]`. */
export type ApiLimitErrorCode = "unknown_kind" | "value_required" | "pct_over_100" | "below_previous"

/** Without a branch the first one answers. */
export const getApprovalLimits = (branchId?: number, signal?: AbortSignal) =>
  api.get<{ data: ApiApprovalLimits }>(`/api/settings/approval-limits${branchId === undefined ? "" : `?branch_id=${branchId}`}`, { signal })

export const saveApprovalLimit = (branchId: number, request: ApiLimitRequest, limits: ApiLimitCells) =>
  api.put<{ data: { branch_id: number; request: ApiLimitRequest; limits: ApiLimitCells } }>(`/api/settings/approval-limits/${branchId}/${request}`, { limits })
