import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { requestReset, resendResetCode, resetPassword, verifyResetCode } from "../../src/lib/api/auth.ts"
import { ApiError, type ApiErrorCode } from "../../src/lib/api/errors.ts"
import { resetRequestProblem, resetSaveProblem, resetVerifyProblem } from "../../src/lib/auth-code.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

type Seen = { url: string; body: unknown; headers: Record<string, string> }
function stub(status: number, body: unknown, headers: Record<string, string> = {}): Seen[] {
  const seen: Seen[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, body: init.body ? JSON.parse(String(init.body)) : undefined, headers: init.headers as Record<string, string> })
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } })
  }) as typeof fetch
  return seen
}

const err = (status: number, code: ApiErrorCode, extra = {}) => new ApiError(status, code, extra)

describe("the password reset calls", () => {
  it("forgot posts what was typed in cookie mode and reads the challenge, the tries and the wait", async () => {
    const seen = stub(200, { challenge: "c1", tries_left: 3, resend_in: 45, message: "x" })
    assert.deepEqual(await requestReset("0551234567"), { challenge: "c1", triesLeft: 3, resendIn: 45 })
    assert.equal(seen[0].url, "/api/auth/password/forgot")
    assert.deepEqual(seen[0].body, { identifier: "0551234567" })
    assert.equal(seen[0].headers["X-Auth-Mode"], "cookie")
  })

  it("refuses a forgot reply without a challenge", async () => {
    stub(200, { message: "x" })
    await assert.rejects(() => requestReset("a@b.sa"))
  })

  it("the hourly cap comes back as too_many_requests with the seconds to wait", async () => {
    stub(429, { code: "too_many_requests", retry_after: 1800 }, { "Retry-After": "1800" })
    await assert.rejects(() => requestReset("a@b.sa"), (e: unknown) => e instanceof ApiError && e.code === "too_many_requests" && e.retryAfter === 1800)
  })

  it("verify posts the challenge and the code, and keeps nothing (the token is an HttpOnly cookie)", async () => {
    const seen = stub(200, { message: "Code accepted", reset_token: "must-never-be-kept" })
    assert.equal(await verifyResetCode("c1", "123456"), undefined)
    assert.equal(seen[0].url, "/api/auth/password/verify")
    assert.deepEqual(seen[0].body, { challenge: "c1", code: "123456" })
  })

  it("verify reads the stable codes", async () => {
    stub(422, { code: "invalid_code", tries_left: 2 })
    await assert.rejects(() => verifyResetCode("c1", "000000"), (e: unknown) => e instanceof ApiError && e.code === "invalid_code" && e.triesLeft === 2)
    stub(422, { code: "code_tries_exhausted", tries_left: 0 })
    await assert.rejects(() => verifyResetCode("c1", "000000"), (e: unknown) => e instanceof ApiError && e.code === "code_tries_exhausted")
    stub(422, { code: "code_expired", tries_left: 0 })
    await assert.rejects(() => verifyResetCode("c1", "000000"), (e: unknown) => e instanceof ApiError && e.code === "code_expired")
    stub(401, { code: "step_expired" })
    await assert.rejects(() => verifyResetCode("c1", "000000"), (e: unknown) => e instanceof ApiError && e.code === "step_expired")
  })

  it("resend posts the challenge and reads the tries and the wait", async () => {
    const seen = stub(200, { tries_left: 3, resend_in: 45 })
    assert.deepEqual(await resendResetCode("c1"), { triesLeft: 3, resendIn: 45 })
    assert.equal(seen[0].url, "/api/auth/password/resend")
    assert.deepEqual(seen[0].body, { challenge: "c1" })
    stub(429, { code: "resend_wait", retry_after: 30 }, { "Retry-After": "30" })
    await assert.rejects(() => resendResetCode("c1"), (e: unknown) => e instanceof ApiError && e.code === "resend_wait" && e.retryAfter === 30)
  })

  it("reset posts the password and its confirmation and no token", async () => {
    const seen = stub(200, { message: "Password updated" })
    assert.equal(await resetPassword("NewPassword2", "NewPassword2"), undefined)
    assert.equal(seen[0].url, "/api/auth/password/reset")
    assert.deepEqual(seen[0].body, { password: "NewPassword2", password_confirmation: "NewPassword2" })
  })

  it("reset reads the stable codes", async () => {
    stub(422, { code: "password_reused", message: "x" })
    await assert.rejects(() => resetPassword("A1bcdefgh", "A1bcdefgh"), (e: unknown) => e instanceof ApiError && e.code === "password_reused")
    stub(401, { code: "reset_expired" })
    await assert.rejects(() => resetPassword("A1bcdefgh", "A1bcdefgh"), (e: unknown) => e instanceof ApiError && e.code === "reset_expired")
    stub(422, { message: "The given data was invalid.", errors: { password: ["weak"] } })
    await assert.rejects(() => resetPassword("a", "a"), (e: unknown) => e instanceof ApiError && e.code === "validation")
  })
})

describe("what the reset pages do with an error", () => {
  it("code page: tries come from the API, a dead or old code keeps the person on the page", () => {
    assert.deepEqual(resetVerifyProblem(err(422, "invalid_code", { triesLeft: 1 })), { kind: "wrong", triesLeft: 1 })
    assert.deepEqual(resetVerifyProblem(err(422, "code_tries_exhausted")), { kind: "over" })
    assert.deepEqual(resetVerifyProblem(err(422, "code_expired")), { kind: "over" })
    assert.deepEqual(resetVerifyProblem(err(401, "step_expired")), { kind: "expired" })
    assert.deepEqual(resetVerifyProblem(err(429, "too_many_requests", { retryAfter: 20 })), { kind: "tooMany", seconds: 20 })
    assert.deepEqual(resetVerifyProblem(err(0, "network")), { kind: "network" })
    assert.deepEqual(resetVerifyProblem(new Error("x")), { kind: "network" })
  })

  it("new password page: reused turns the rule red, an expired reset goes back to the start", () => {
    assert.deepEqual(resetSaveProblem(err(422, "password_reused")), { kind: "reused" })
    assert.deepEqual(resetSaveProblem(err(422, "validation")), { kind: "weak" })
    assert.deepEqual(resetSaveProblem(err(401, "reset_expired")), { kind: "expired" })
    assert.deepEqual(resetSaveProblem(err(401, "unauthenticated")), { kind: "expired" })
    assert.deepEqual(resetSaveProblem(err(429, "too_many_requests", { retryAfter: 9 })), { kind: "tooMany", seconds: 9 })
    assert.deepEqual(resetSaveProblem(err(500, "server")), { kind: "network" })
  })

  it("forgot page: the hourly cap is shown, every other answer goes on", () => {
    assert.deepEqual(resetRequestProblem(err(422, "validation")), { kind: "invalid" })
    assert.deepEqual(resetRequestProblem(err(429, "too_many_requests", { retryAfter: 1800 })), { kind: "tooMany", seconds: 1800 })
    assert.deepEqual(resetRequestProblem(err(429, "too_many_requests")), { kind: "tooMany", seconds: 3600 })
    assert.deepEqual(resetRequestProblem(err(0, "network")), { kind: "network" })
  })
})
