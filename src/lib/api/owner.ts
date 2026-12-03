import { api, publicApi } from "./client.ts"

/** The owner of the platform: a central account on the owner list (docs/api/owner-sign-in.md in the API repo). */
export type OwnerUser = { id: number; name: string; email: string }

/** The code step after a right password: where the code went (masked), tries left and seconds before a resend (all from the API). */
export type OwnerCodeStep = { tempToken: string; codeSentTo: string | null; triesLeft: number; resendIn: number }
export type OwnerCodeSent = { codeSentTo: string | null; triesLeft: number; resendIn: number }

/**
 * POST /api/admin/login. A right password gives the code step, never a session. A wrong password, an email that is not on the
 * owner list and a switched-off account all answer the same. Errors: invalid_credentials (+ attemptsLeft), locked (+ retryAfter),
 * too_many_requests (+ retryAfter), not_found (a group's address).
 */
export async function ownerSignIn(email: string, password: string): Promise<OwnerCodeStep> {
  const raw = await publicApi.post<{ temp_token?: string; code_sent_to?: string | null; tries_left?: number; resend_in?: number }>("/api/admin/login", { email, password })
  if (!raw.temp_token) throw new Error("Unexpected owner sign-in reply")
  return { tempToken: raw.temp_token, codeSentTo: raw.code_sent_to ?? null, triesLeft: raw.tries_left ?? 3, resendIn: raw.resend_in ?? 0 }
}

/**
 * POST /api/admin/login/verify. A right code makes the API set the httpOnly session cookie (8 hours). Errors: invalid_code (+ triesLeft),
 * code_tries_exhausted (the step is over), step_expired (401), too_many_requests.
 */
export async function ownerVerify(tempToken: string, code: string): Promise<OwnerUser> {
  const raw = await publicApi.post<{ user?: OwnerUser }>("/api/admin/login/verify", { temp_token: tempToken, code })
  if (!raw.user) throw new Error("Unexpected owner verify reply")
  return raw.user
}

/** POST /api/admin/login/resend. Errors: resend_wait (429, retryAfter), step_expired, send_failed, too_many_requests. */
export async function ownerResend(tempToken: string): Promise<OwnerCodeSent> {
  const raw = await publicApi.post<{ code_sent_to?: string | null; tries_left?: number; resend_in?: number }>("/api/admin/login/resend", { temp_token: tempToken })
  return { codeSentTo: raw.code_sent_to ?? null, triesLeft: raw.tries_left ?? 3, resendIn: raw.resend_in ?? 0 }
}

/** GET /api/admin/user: the signed-in owner. A 401 sends the page to the owner sign-in. */
export async function getOwner(): Promise<OwnerUser> {
  const raw = await api.get<{ user: OwnerUser }>("/api/admin/user")
  return raw.user
}

/** POST /api/admin/logout: the API deletes the token and clears the cookie. The caller opens the sign-in page itself. */
export async function ownerSignOut(): Promise<void> {
  await publicApi.post("/api/admin/logout")
}
