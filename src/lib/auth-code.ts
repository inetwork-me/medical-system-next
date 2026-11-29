import { ApiError } from "./api/errors.ts"

/** What the code page does with an answer of POST /api/login/2fa. The API decides the tries; the page only shows them. */
export type VerifyProblem =
  | { kind: "wrong"; triesLeft: number }
  | { kind: "over" }
  | { kind: "expired" }
  | { kind: "tooMany"; seconds: number }
  | { kind: "network" }

export function verifyProblem(e: unknown): VerifyProblem {
  if (!(e instanceof ApiError)) return { kind: "network" }
  if (e.code === "invalid_code") return { kind: "wrong", triesLeft: e.triesLeft ?? 0 }
  if (e.code === "code_tries_exhausted") return { kind: "over" }
  if (e.code === "step_expired" || e.code === "unauthenticated") return { kind: "expired" }
  if (e.code === "too_many_requests") return { kind: "tooMany", seconds: e.retryAfter ?? 60 }
  return { kind: "network" }
}

/** What the code page does with an answer of POST /api/login/2fa/resend. */
export type ResendProblem =
  | { kind: "wait"; seconds: number }
  | { kind: "expired" }
  | { kind: "tooMany"; seconds: number }
  | { kind: "failed" }
  | { kind: "network" }

export function resendProblem(e: unknown): ResendProblem {
  if (!(e instanceof ApiError)) return { kind: "network" }
  if (e.code === "resend_wait") return { kind: "wait", seconds: e.retryAfter ?? 45 }
  if (e.code === "step_expired" || e.code === "unauthenticated") return { kind: "expired" }
  if (e.code === "too_many_requests") return { kind: "tooMany", seconds: e.retryAfter ?? 60 }
  if (e.code === "send_failed" || e.code === "resend_unavailable") return { kind: "failed" }
  return { kind: "network" }
}

/** What the reset code page does with an answer of POST /api/auth/password/verify. The API decides the tries. */
export type ResetVerifyProblem =
  | { kind: "wrong"; triesLeft: number }
  | { kind: "over" }
  | { kind: "expired" }
  | { kind: "tooMany"; seconds: number }
  | { kind: "network" }

export function resetVerifyProblem(e: unknown): ResetVerifyProblem {
  if (!(e instanceof ApiError)) return { kind: "network" }
  if (e.code === "invalid_code") return { kind: "wrong", triesLeft: e.triesLeft ?? 0 }
  // A dead code (3 wrong tries) and an old one (10 minutes) both need Resend; the person stays on the page.
  if (e.code === "code_tries_exhausted" || e.code === "code_expired") return { kind: "over" }
  if (e.code === "step_expired" || e.code === "unauthenticated") return { kind: "expired" }
  if (e.code === "too_many_requests") return { kind: "tooMany", seconds: e.retryAfter ?? 60 }
  return { kind: "network" }
}

/** What the new password page does with an answer of POST /api/auth/password/reset. */
export type ResetSaveProblem =
  | { kind: "reused" }
  | { kind: "weak" }
  | { kind: "expired" }
  | { kind: "tooMany"; seconds: number }
  | { kind: "network" }

export function resetSaveProblem(e: unknown): ResetSaveProblem {
  if (!(e instanceof ApiError)) return { kind: "network" }
  if (e.code === "password_reused") return { kind: "reused" }
  if (e.code === "validation") return { kind: "weak" }
  if (e.code === "reset_expired" || e.code === "unauthenticated") return { kind: "expired" }
  if (e.code === "too_many_requests") return { kind: "tooMany", seconds: e.retryAfter ?? 60 }
  return { kind: "network" }
}

/** What the forgot page does with an answer of POST /api/auth/password/forgot. */
export type ResetRequestProblem = { kind: "invalid" } | { kind: "tooMany"; seconds: number } | { kind: "network" }

export function resetRequestProblem(e: unknown): ResetRequestProblem {
  if (!(e instanceof ApiError)) return { kind: "network" }
  if (e.code === "validation") return { kind: "invalid" }
  if (e.code === "too_many_requests") return { kind: "tooMany", seconds: e.retryAfter ?? 3600 }
  return { kind: "network" }
}
