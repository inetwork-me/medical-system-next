import { ApiError } from "../../../lib/api/errors.ts"
import type { ApiBookingPatient } from "../../../lib/api/appointments-new.ts"

/** Only the file with exactly this number is taken; a fuzzy hit is never filled in. */
export const pickExact = (rows: ApiBookingPatient[], mrn: string): ApiBookingPatient | null => rows.find((p) => p.mrn === mrn) ?? null

/** What a failed booking means for the form. */
export type BookFailure = "taken" | "forbidden" | "failed"

export function bookFailure(e: unknown): BookFailure {
  if (e instanceof ApiError) {
    if (e.code === "slot_taken") return "taken"
    if (e.status === 403) return "forbidden"
    if (e.status === 422 && e.fieldErrors?.start) return "taken"
  }
  return "failed"
}
