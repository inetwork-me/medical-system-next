/** The one-time code from "Sign in as" travels in the address `#` (a fragment is never sent to a server): URL-safe characters only. */
const FRAGMENT = /^#cross_token=([A-Za-z0-9._~%+=/-]{16,2048})$/

/** `#cross_token=...` → the code, or null when the fragment is missing, malformed or not URL-decodable. */
export function readCrossToken(hash: string): string | null {
  const m = FRAGMENT.exec(hash)
  if (!m) return null
  try {
    return decodeURIComponent(m[1])
  } catch {
    return null
  }
}
