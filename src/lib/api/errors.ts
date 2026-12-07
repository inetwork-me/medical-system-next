import type { ApiPatientMatch } from "./patients.ts"

/**
 * Typed API errors. The front-end matches the stable `code` the API sends, never the English `message`.
 * `network` is a request that did not reach the API (offline, reset, the proxy is down); `server` is any 5xx or an
 * answer that is not JSON; `unknown` is a 4xx the front-end has no code for.
 */
export type ApiErrorCode =
  | "invalid_credentials"
  | "export_too_large"
  | "stale_file"
  | "locked"
  | "inactive"
  | "no_branch"
  | "too_many_requests"
  | "csrf_origin"
  | "invalid_code"
  | "code_tries_exhausted"
  | "step_expired"
  | "resend_wait"
  | "resend_unavailable"
  | "send_failed"
  | "code_expired"
  | "reset_expired"
  | "password_reused"
  | "branch_forbidden"
  | "branch_inactive"
  | "branch_limit_reached"
  | "user_limit_reached"
  | "plan_does_not_fit"
  | "same_plan"
  | "addon_already_on"
  | "last_admin"
  | "own_network"
  | "self_action"
  | "not_active"
  | "already_deactivated"
  | "not_deactivated"
  | "always_on"
  | "off_by_platform"
  | "open_items"
  | "last_tab"
  | "module_off"
  | "branch_required"
  | "not_invited"
  | "group_suspended"
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "duplicate_found"
  | "stale_appointment"
  | "status_not_allowed"
  | "slot_taken"
  | "nothing_to_undo"
  | "network"
  | "server"
  | "unknown"

const KNOWN: readonly string[] = [
  "invalid_credentials",
  "export_too_large",
  "stale_file",
  "locked",
  "inactive",
  "no_branch",
  "too_many_requests",
  "csrf_origin",
  "invalid_code",
  "code_tries_exhausted",
  "step_expired",
  "resend_wait",
  "resend_unavailable",
  "send_failed",
  "code_expired",
  "reset_expired",
  "password_reused",
  "branch_forbidden",
  "branch_inactive",
  "branch_limit_reached",
  "user_limit_reached",
  "plan_does_not_fit",
  "same_plan",
  "addon_already_on",
  "last_admin",
  "own_network",
  "self_action",
  "not_active",
  "already_deactivated",
  "not_deactivated",
  "always_on",
  "off_by_platform",
  "open_items",
  "last_tab",
  "module_off",
  "branch_required",
  "not_invited",
  "group_suspended",
  "duplicate_found",
  "stale_appointment",
  "status_not_allowed",
  "slot_taken",
  "nothing_to_undo",
]

export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  /** Seconds until the next try (423 and 429). */
  readonly retryAfter?: number
  /** Wrong-password tries left before the lock (401 invalid_credentials). */
  readonly attemptsLeft?: number
  /** Wrong-code tries left (422 invalid_code). */
  readonly triesLeft?: number
  /** Open items that stopped a module from turning off now (422 open_items). */
  readonly openItems?: number
  /** Field errors of a 422. */
  readonly fieldErrors?: Record<string, string[]>
  /** The branches to pick from (422 branch_required, sign in as). */
  readonly branches?: { id: number; name_en: string; name_ar: string }[]
  /** The files that match the patient being registered (422 duplicate_found). */
  readonly matches?: ApiPatientMatch[]

  constructor(status: number, code: ApiErrorCode, extra: { retryAfter?: number; attemptsLeft?: number; triesLeft?: number; openItems?: number; fieldErrors?: Record<string, string[]>; branches?: ApiError["branches"]; matches?: ApiPatientMatch[] } = {}) {
    // The message is for developers and logs: the code, never text from the API.
    super(`API error ${status} ${code}`)
    this.name = "ApiError"
    this.status = status
    this.code = code
    this.retryAfter = extra.retryAfter
    this.attemptsLeft = extra.attemptsLeft
    this.triesLeft = extra.triesLeft
    this.openItems = extra.openItems
    this.fieldErrors = extra.fieldErrors
    this.branches = extra.branches
    this.matches = extra.matches
  }
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined)

/** Builds the error for a non-2xx reply from its status, parsed JSON body (or null) and Retry-After header. */
export function apiErrorFrom(status: number, body: unknown, retryAfterHeader?: string | null): ApiError {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : null
  const sent = b && typeof b.code === "string" ? b.code : null
  const retryAfter = num(b?.retry_after) ?? (retryAfterHeader && /^\d+$/.test(retryAfterHeader) ? Number(retryAfterHeader) : undefined)
  const attemptsLeft = num(b?.attempts_left)
  const triesLeft = num(b?.tries_left)

  let code: ApiErrorCode
  if (sent && KNOWN.includes(sent)) code = sent as ApiErrorCode
  else if (status >= 500 || b === null) code = "server"
  else if (status === 401) code = "unauthenticated"
  else if (status === 403) code = "forbidden"
  else if (status === 404) code = "not_found"
  else if (status === 422) code = "validation"
  else if (status === 429) code = "too_many_requests"
  else code = "unknown"

  const raw = b?.errors
  const fieldErrors = status === 422 && raw && typeof raw === "object" ? (raw as Record<string, string[]>) : undefined
  const branches = Array.isArray(b?.branches)
    ? (b?.branches as unknown[]).flatMap((x) => {
        const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null
        return o && typeof o.id === "number" && typeof o.name_en === "string" ? [{ id: o.id, name_en: o.name_en, name_ar: typeof o.name_ar === "string" ? o.name_ar : o.name_en }] : []
      })
    : undefined
  const matches = code === "duplicate_found" && Array.isArray(b?.data) ? (b?.data as ApiPatientMatch[]) : undefined
  return new ApiError(status, code, { retryAfter, attemptsLeft, triesLeft, openItems: num(b?.open_items), fieldErrors, branches, matches })
}

export const networkError = () => new ApiError(0, "network")
