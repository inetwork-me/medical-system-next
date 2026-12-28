/**
 * What "Share technical details" of a support request may tell (HLP-09, D465): the name of the last page outside Help, and the code and time of
 * the last error. Kept in memory only and never sent by itself. No ids, no search words and no error text are ever taken.
 */
let page: string | null = null
let error: { code: string; at: string } | null = null

const PLAIN = /^[a-z][a-z-]{0,24}$/

/** `pathname` without the language and the query. Only plain words count; the name stops at the first part that is anything else. */
export function notePage(pathname: string) {
  const parts = pathname.split("/").filter(Boolean)
  if (parts[0] === "help") return
  const stop = parts.findIndex((p) => !PLAIN.test(p))
  page = (stop < 0 ? parts : parts.slice(0, stop)).slice(0, 3).join("/") || null
}

/** `status` is the answer's HTTP status, or 0 when none came. Only failures of the system count, not a refused form. */
export function noteError(status: number) {
  if (typeof window === "undefined") return
  if (status === 0 || status >= 500) error = { code: status === 0 ? "network" : String(status), at: new Date().toISOString() }
}

export const lastSeen = () => ({ page, error })

export function forgetLastSeen() {
  page = null
  error = null
}
