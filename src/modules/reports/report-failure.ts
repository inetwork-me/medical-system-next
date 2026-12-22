import { ApiError } from "../../lib/api/client.ts"

/** Why a report did not open: it is not there for this user, its figures are not for this role, or the request failed. */
export function failureOf(e: unknown): "missing" | "denied" | "error" {
  if (e instanceof ApiError && e.status === 404) return "missing"
  if (e instanceof ApiError && e.status === 403) return "denied"
  return "error"
}
