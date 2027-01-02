import type { ApiAffected, ApiCandidate, ApiHoursError, ApiSettingsRefusal } from "./doctor-schedule.ts"
import type { ApiPatientMatch } from "./patients.ts"
import type { ApiPhysioTherapistTime } from "./physio-plans.ts"
import type { ApiSaleWarning } from "./pharmacy-counter.ts"

/**
 * Typed API errors. The front-end matches the stable `code` the API sends, never the English `message`.
 * `network` is a request that did not reach the API (offline, reset, the proxy is down); `server` is any 5xx or an
 * answer that is not JSON; `unknown` is a 4xx the front-end has no code for.
 */
export type ApiErrorCode =
  | "invalid_credentials"
  | "export_too_large"
  | "stale_file"
  | "doctor_required"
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
  | "treasury_not_set_up"
  | "stock_transfers_on_way"
  | "treasury_custody_open"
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
  | "affected_bookings"
  | "hours_invalid"
  | "settings_refused"
  | "status_not_allowed"
  | "not_today"
  | "not_started"
  | "slot_taken"
  | "plan_first"
  | "several_plans"
  | "plan_paused"
  | "plan_full"
  | "not_available"
  | "session_line_required"
  | "no_second_time"
  | "colleague_not_available"
  | "nothing_to_undo"
  | "allergy_clash"
  | "physiotherapy_not_set_up"
  | "imaging_not_set_up"
  | "barcode_taken"
  | "supplier_taken"
  | "stock_changed"
  | "stock_not_enough"
  | "stock_no_batch"
  | "receipt_other_branch"
  | "receipt_too_many"
  | "transfer_other_branch"
  | "transfer_own"
  | "transfer_expired"
  | "transfer_not_enough"
  | "transfer_state"
  | "transfer_received"
  | "order_changed"
  | "order_empty"
  | "order_state"
  | "order_took_part"
  | "order_other_branch"
  | "count_running"
  | "count_empty"
  | "count_state"
  | "count_paused"
  | "count_not_counter"
  | "count_line_taken"
  | "count_blind"
  | "count_no_other"
  | "count_no_batch"
  | "count_changed"
  | "count_took_part"
  | "batch_not_expired"
  | "batch_empty"
  | "invoice_closed"
  | "over_balance"
  | "visit_billed"
  | "not_priced"
  | "unknown_service"
  | "line_credited"
  | "unknown_line"
  | "method_required"
  | "card_not_paid"
  | "not_pending"
  | "own_request"
  | "over_limit"
  | "note_required"
  | "no_open_shift"
  | "product_gone"
  | "batch_gone"
  | "not_enough"
  | "no_price"
  | "reason_needed"
  | "rx_needed"
  | "not_on_rx"
  | "over_rx"
  | "controlled_not_allowed"
  | "split_sum"
  | "collector_needed"
  | "patient_missing"
  | "amount_changed"
  | "check_needed"
  | "sale_gone"
  | "prescription_closed"
  | "swap_gone"
  | "nothing_now"
  | "agree_needed"
  | "plan_changed"
  | "step_changed"
  | "request_key_used"
  | "shift_cash_short"
  | "shift_open"
  | "handovers_wait"
  | "cashier_busy"
  | "not_enough_cash"
  | "unknown_treasury"
  | "unknown_category"
  | "unknown_account"
  | "slip_used"
  | "unknown_cashier"
  | "main_closed"
  | "not_your_shift"
  | "no_limit"
  | "own_shift"
  | "own_count"
  | "not_open"
  | "already_decided"
  | "day_closed"
  | "difference_changed"
  | "expected_changed"
  | "count_changed"
  | "count_empty"
  | "outcome_required"
  | "outcome_invalid"
  | "already_waiting"
  | "unknown_person"
  | "own_custody"
  | "already_settled"
  | "custody_changed"
  | "spent_over"
  | "receipts_required"
  | "rest_required"
  | "nothing_left"
  | "unknown_payment"
  | "payment_cancelled"
  | "payment_refunded"
  | "shift_closed"
  | "took_part"
  | "invoice_changed"
  | "nothing_to_credit"
  | "own_entry"
  | "guide_not_archived"
  | "guide_changed"
  | "guide_no_confirm"
  | "guide_request_answered"
  | "guide_draft_changed"
  | "guide_branch"
  | "guide_owner"
  | "guide_incomplete"
  | "guide_block_empty"
  | "guide_picture_bad"
  | "guide_picture_large"
  | "guide_picture_used"
  | "network"
  | "server"
  | "unknown"

const KNOWN: readonly string[] = [
  "invalid_credentials",
  "export_too_large",
  "stale_file",
  "doctor_required",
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
  "treasury_not_set_up",
  "stock_transfers_on_way",
  "treasury_custody_open",
  "open_items",
  "last_tab",
  "module_off",
  "branch_required",
  "not_invited",
  "group_suspended",
  "duplicate_found",
  "stale_appointment",
  "affected_bookings",
  "hours_invalid",
  "settings_refused",
  "status_not_allowed",
  "not_today",
  "not_started",
  "slot_taken",
  "plan_first",
  "several_plans",
  "plan_paused",
  "plan_full",
  "not_available",
  "session_line_required",
  "no_second_time",
  "colleague_not_available",
  "nothing_to_undo",
  "allergy_clash",
  "physiotherapy_not_set_up",
  "imaging_not_set_up",
  "barcode_taken",
  "supplier_taken",
  "stock_changed",
  "stock_not_enough",
  "stock_no_batch",
  "receipt_other_branch",
  "receipt_too_many",
  "transfer_other_branch",
  "transfer_own",
  "transfer_expired",
  "transfer_not_enough",
  "transfer_state",
  "transfer_received",
  "order_changed",
  "order_empty",
  "order_state",
  "order_took_part",
  "order_other_branch",
  "count_running",
  "count_empty",
  "count_state",
  "count_paused",
  "count_not_counter",
  "count_line_taken",
  "count_blind",
  "count_no_other",
  "count_no_batch",
  "count_changed",
  "count_took_part",
  "batch_not_expired",
  "batch_empty",
  "invoice_closed",
  "over_balance",
  "visit_billed",
  "not_priced",
  "unknown_service",
  "line_credited",
  "unknown_line",
  "method_required",
  "card_not_paid",
  "not_pending",
  "own_request",
  "over_limit",
  "note_required",
  "no_open_shift",
  "product_gone",
  "batch_gone",
  "not_enough",
  "no_price",
  "reason_needed",
  "rx_needed",
  "not_on_rx",
  "over_rx",
  "controlled_not_allowed",
  "split_sum",
  "collector_needed",
  "patient_missing",
  "amount_changed",
  "check_needed",
  "sale_gone",
  "prescription_closed",
  "swap_gone",
  "nothing_now",
  "agree_needed",
  "plan_changed",
  "step_changed",
  "request_key_used",
  "shift_cash_short",
  "shift_open",
  "handovers_wait",
  "cashier_busy",
  "not_enough_cash",
  "unknown_treasury",
  "unknown_category",
  "unknown_account",
  "slip_used",
  "unknown_cashier",
  "main_closed",
  "not_your_shift",
  "no_limit",
  "own_shift",
  "own_count",
  "not_open",
  "already_decided",
  "day_closed",
  "difference_changed",
  "expected_changed",
  "count_changed",
  "count_empty",
  "outcome_required",
  "outcome_invalid",
  "already_waiting",
  "unknown_person",
  "own_custody",
  "already_settled",
  "custody_changed",
  "spent_over",
  "receipts_required",
  "rest_required",
  "nothing_left",
  "unknown_payment",
  "payment_cancelled",
  "payment_refunded",
  "shift_closed",
  "took_part",
  "invoice_changed",
  "nothing_to_credit",
  "own_entry",
  "guide_not_archived",
  "guide_changed",
  "guide_no_confirm",
  "guide_request_answered",
  "guide_draft_changed",
  "guide_branch",
  "guide_owner",
  "guide_incomplete",
  "guide_block_empty",
  "guide_picture_bad",
  "guide_picture_large",
  "guide_picture_used",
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
  /** The reason a 422 gave in `code` that is not one of the known codes (a clinic pause refused: from_past, too_long, name_taken ...). */
  readonly reason?: string
  /** What a 409 or 422 with a code that is not one of the known ones said: the parts it is about, and who changed the row (writing an imaging report), the month and how many (closing a ledger month). */
  readonly refused?: { code: string; keys: string[]; line?: number; by: { name_en: string | null; name_ar: string | null } | null; month?: string; count?: number }

  /** The bookings a change leaves at risk, and the ones with no decision yet (422 affected_bookings). */
  readonly affected?: ApiAffected
  readonly missing?: number[]
  /** The colleagues who could take a long list (422 affected_bookings). */
  readonly candidates?: ApiCandidate[]
  /** The shifts that are refused (422 hours_invalid). */
  readonly hoursErrors?: ApiHoursError[]
  /** Which booking setting broke the clinic's rules and why (422 settings_refused). */
  readonly refusal?: ApiSettingsRefusal
  /** The recorded allergy a medicine clashes with (422 allergy_clash). */
  readonly allergy?: string
  /** The free times of now, when the picked one was just taken (409 slot_taken of a plan of care). */
  readonly therapists?: ApiPhysioTherapistTime[]
  /** What the main treasury holds, in halalas (422 not_enough_cash). */
  readonly cash?: { available: number; name_en: string; name_ar: string }
  /** The expected cash of the shift now, in halalas (409 expected_changed). */
  readonly expected?: number
  /** The record that already uses the number or the name (422 barcode_taken, supplier_taken). */
  readonly takenBy?: { name_en: string; name_ar: string }
  /** What the branch has now (409 stock_changed, 422 stock_not_enough, stock_no_batch). */
  readonly system?: number
  /** The item a stock count stopped at (422 count_no_batch, 409 count_changed). */
  readonly product?: { name_en: string; name_ar: string }
  /** Why the counter could not sell: the line (from 0), what is left of its batch or prescription item, the batch, and the warnings that need a reason (PHA-04). */
  readonly sale?: { line?: number; left?: number; batch_no?: string; warnings?: ApiSaleWarning[] }
  /** Why an order could not be packed: the products it is about, and whether the ID of who collects it is needed (SAL-03). */
  readonly packing?: { products: { name_en: string; name_ar: string }[]; controlled: boolean }

  /** What a Home care save was refused for: the person, the licence, the ambulance (422 homecare_*). */
  readonly details?: Record<string, unknown>

  /** Who saved or published the guide in the meantime, when, and the revision it has now (422 guide_draft_changed). */
  readonly draftChanged?: { name: string | null; name_ar: string | null; at: string | null; revision: number }

  constructor(status: number, code: ApiErrorCode, extra: { draftChanged?: ApiError["draftChanged"]; retryAfter?: number; attemptsLeft?: number; triesLeft?: number; openItems?: number; fieldErrors?: Record<string, string[]>; branches?: ApiError["branches"]; matches?: ApiPatientMatch[]; affected?: ApiAffected; missing?: number[]; candidates?: ApiCandidate[]; hoursErrors?: ApiHoursError[]; refusal?: ApiSettingsRefusal; reason?: string; refused?: ApiError["refused"]; allergy?: string; therapists?: ApiPhysioTherapistTime[]; cash?: ApiError["cash"]; expected?: number; takenBy?: ApiError["takenBy"]; system?: number; product?: ApiError["product"]; sale?: ApiError["sale"]; packing?: ApiError["packing"]; details?: ApiError["details"] } = {}) {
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
    this.affected = extra.affected
    this.missing = extra.missing
    this.candidates = extra.candidates
    this.hoursErrors = extra.hoursErrors
    this.refusal = extra.refusal
    this.reason = extra.reason
    this.refused = extra.refused
    this.allergy = extra.allergy
    this.therapists = extra.therapists
    this.cash = extra.cash
    this.expected = extra.expected
    this.takenBy = extra.takenBy
    this.system = extra.system
    this.product = extra.product
    this.draftChanged = extra.draftChanged
    this.sale = extra.sale
    this.packing = extra.packing
    this.details = extra.details
  }
}

/** The refusals of the counter that say more than their code. */
const SALE_CODES: ApiErrorCode[] = ["product_gone", "batch_gone", "not_enough", "no_price", "reason_needed", "rx_needed", "not_on_rx", "over_rx", "controlled_not_allowed", "check_needed"]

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
  const fieldErrors = status === 422 && raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, string[]>) : undefined
  const branches = Array.isArray(b?.branches)
    ? (b?.branches as unknown[]).flatMap((x) => {
        const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null
        return o && typeof o.id === "number" && typeof o.name_en === "string" ? [{ id: o.id, name_en: o.name_en, name_ar: typeof o.name_ar === "string" ? o.name_ar : o.name_en }] : []
      })
    : undefined
  const matches = code === "duplicate_found" && Array.isArray(b?.data) ? (b?.data as ApiPatientMatch[]) : undefined
  const affected = code === "affected_bookings" && b?.affected && typeof b.affected === "object" ? (b.affected as ApiAffected) : undefined
  const missing = code === "affected_bookings" && Array.isArray(b?.missing) ? (b?.missing as number[]) : undefined
  const candidates = code === "affected_bookings" && Array.isArray(b?.candidates) ? (b?.candidates as ApiCandidate[]) : undefined
  const hoursErrors = code === "hours_invalid" && Array.isArray(b?.errors) ? (b?.errors as ApiHoursError[]) : undefined
  const refusal =
    code === "settings_refused" && typeof b?.field === "string" && typeof b?.reason === "string"
      ? { field: b.field, reason: b.reason, params: b.params && typeof b.params === "object" && !Array.isArray(b.params) ? (b.params as Record<string, number>) : {} }
      : undefined
  const allergyBody = b?.allergy && typeof b.allergy === "object" ? (b.allergy as Record<string, unknown>) : null
  const allergy = code === "allergy_clash" && typeof allergyBody?.name === "string" ? allergyBody.name : undefined
  const available = num(b?.available)
  const cash =
    code === "not_enough_cash" && available !== undefined && typeof b?.name_en === "string"
      ? { available, name_en: b.name_en, name_ar: typeof b.name_ar === "string" ? b.name_ar : b.name_en }
      : undefined
  const takenBody = (code === "barcode_taken" || code === "supplier_taken" || sent === "cr_taken" || sent === "name_taken") && b?.taken_by && typeof b.taken_by === "object" ? (b.taken_by as Record<string, unknown>) : null
  const takenBy =
    typeof takenBody?.name_en === "string" ? { name_en: takenBody.name_en, name_ar: typeof takenBody.name_ar === "string" ? takenBody.name_ar : takenBody.name_en } : undefined
  const productBody = (code === "count_no_batch" || code === "count_changed") && b?.product && typeof b.product === "object" ? (b.product as Record<string, unknown>) : null
  const product =
    typeof productBody?.name_en === "string" ? { name_en: productBody.name_en, name_ar: typeof productBody.name_ar === "string" ? productBody.name_ar : productBody.name_en } : undefined
  const byBody = b?.by && typeof b.by === "object" ? (b.by as Record<string, unknown>) : null
  const refused =
    (status === 409 || status === 422) && sent && !KNOWN.includes(sent)
      ? {
          code: sent,
          keys: Array.isArray(b?.keys) ? (b.keys as unknown[]).filter((k): k is string => typeof k === "string") : [],
          line: num(b?.line),
          by: byBody && { name_en: typeof byBody.name === "string" ? byBody.name : null, name_ar: typeof byBody.name_ar === "string" ? byBody.name_ar : null },
          month: typeof b?.month === "string" ? b.month : undefined,
          count: num(b?.count),
        }
      : undefined
  const revision = num(b?.revision)
  const draftChanged =
    code === "guide_draft_changed" && revision !== undefined
      ? { name: typeof byBody?.name === "string" ? byBody.name : null, name_ar: typeof byBody?.name_ar === "string" ? byBody.name_ar : null, at: typeof b?.at === "string" ? b.at : null, revision }
      : undefined
  const sale = SALE_CODES.includes(code)
    ? { line: num(b?.line), left: num(b?.left), batch_no: typeof b?.batch_no === "string" ? b.batch_no : undefined, warnings: Array.isArray(b?.warnings) ? (b?.warnings as ApiSaleWarning[]) : undefined }
    : undefined
  const packing =
    status !== 403 && (Array.isArray(b?.products) || typeof b?.controlled === "boolean")
      ? {
          products: (Array.isArray(b?.products) ? (b.products as unknown[]) : []).flatMap((x) => {
            const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null
            return typeof o?.name_en === "string" ? [{ name_en: o.name_en, name_ar: typeof o.name_ar === "string" ? o.name_ar : o.name_en }] : []
          }),
          controlled: b?.controlled === true,
        }
      : undefined
  const therapists = code === "slot_taken" && Array.isArray(b?.therapists) ? (b?.therapists as ApiPhysioTherapistTime[]) : undefined
  return new ApiError(status, code, { draftChanged, sale, packing, refused, allergy, cash, takenBy, expected: code === "expected_changed" ? num(b?.expected) : undefined, product, system: num(b?.system), therapists, retryAfter, attemptsLeft, triesLeft, openItems: num(b?.open_items), fieldErrors, branches, matches, affected, missing, candidates, hoursErrors, refusal, reason: status === 422 && sent && !KNOWN.includes(sent) ? sent : undefined, details: b?.details && typeof b.details === "object" && !Array.isArray(b.details) ? (b.details as Record<string, unknown>) : undefined })
}

export const networkError = () => new ApiError(0, "network")
