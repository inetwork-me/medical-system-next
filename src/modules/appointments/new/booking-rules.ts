import { ApiError } from "../../../lib/api/errors.ts"
import type { ApiBookingPatient } from "../../../lib/api/appointments-new.ts"

/** The branch name to show next to a patient registered in another branch, or null for a patient of the session branch. */
export const otherBranchName = (p: ApiBookingPatient, locale: string): string | null =>
  p.other_branch && p.branch ? ((locale === "ar" ? p.branch.name_ar : p.branch.name_en) || p.branch.name_en || p.branch.name_ar) : null

/** Only the file with exactly this number is taken; a fuzzy hit is never filled in. */
export const pickExact = (rows: ApiBookingPatient[], mrn: string): ApiBookingPatient | null => rows.find((p) => p.mrn === mrn) ?? null

/** What a failed booking means for the form. */
export type BookFailure = "taken" | "travel" | "forbidden" | "plan_first" | "several_plans" | "plan_paused" | "plan_full" | "failed"

export function bookFailure(e: unknown): BookFailure {
  if (e instanceof ApiError) {
    if (e.code === "slot_taken") return "taken"
    // The time is kept for the way to or from another home visit.
    if (e.reason === "home_travel") return "travel"
    // A therapist's booking joins the patient's plan of care (PHY-03).
    if (e.code === "plan_first" || e.code === "several_plans" || e.code === "plan_paused" || e.code === "plan_full") return e.code
    if (e.status === 403) return "forbidden"
    if (e.status === 422 && e.fieldErrors?.start) return "taken"
  }
  return "failed"
}
