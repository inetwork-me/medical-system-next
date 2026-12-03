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

/** Hospital groups (OWN-03): shapes and calls of /api/admin/tenants and /api/admin/jobs (docs/api/owner-groups.md in the API repo). */
export type OwnerPlanId = "basic" | "pro" | "hospital"
export type OwnerBilling = "monthly" | "yearly"
export type OwnerGroupStatus = "active" | "suspended"

export type OwnerGroup = {
  id: string
  name_en: string
  name_ar: string
  subdomain: string
  /** `<sub>.<base domain>`, the domain comes from the API config. */
  address: string
  /** Null when the group has no subscription row. */
  plan: { id: OwnerPlanId; name_en: string; name_ar: string } | null
  billing: OwnerBilling | null
  status: OwnerGroupStatus
  /** `limit` is null for any number of branches. */
  branches: { open: number; limit: number | null }
  staff: number
  created_at: string
}

export type OwnerGroupList = { data: OwnerGroup[]; meta: { page: number; per_page: number; total: number; last_page: number } }

export type OwnerGroupQuery = { search: string; plan: OwnerPlanId | null; status: OwnerGroupStatus | null; page: number }

/** GET /api/admin/tenants: 25 groups a page, newest first. */
export function listOwnerGroups(q: OwnerGroupQuery, signal?: AbortSignal): Promise<OwnerGroupList> {
  return api.get<OwnerGroupList>("/api/admin/tenants", { query: { search: q.search.trim() || undefined, plan: q.plan ?? undefined, status: q.status ?? undefined, page: q.page > 1 ? q.page : undefined }, signal })
}

export type SubdomainCheck = "free" | "taken" | "reserved"

/** POST /api/admin/tenants/check-subdomain. */
export async function checkOwnerSubdomain(subdomain: string, signal?: AbortSignal): Promise<SubdomainCheck> {
  const raw = await api.post<{ status: SubdomainCheck }>("/api/admin/tenants/check-subdomain", { subdomain }, { signal })
  return raw.status
}

export type NewOwnerGroupInput = {
  name_en: string
  name_ar: string
  subdomain: string
  plan_id: OwnerPlanId
  billing: OwnerBilling
  admin_name: string
  admin_email: string
}

export type OwnerJobState = "queued" | "running" | "done" | "failed"
export type OwnerJob = { id: string; state: OwnerJobState; error: string | null; invite_sent: boolean; group: OwnerGroup | null }

/** POST /api/admin/tenants: queues the group. 422: `fieldErrors` (subdomain: ["taken"] or ["reserved"]). */
export async function createOwnerGroup(input: NewOwnerGroupInput): Promise<string> {
  const raw = await api.post<{ job: { id: string } }>("/api/admin/tenants", input)
  return raw.job.id
}

/** GET /api/admin/jobs/{id}: the state of the add job. */
export async function getOwnerJob(id: string): Promise<OwnerJob> {
  const raw = await api.get<{ job: OwnerJob }>(`/api/admin/jobs/${encodeURIComponent(id)}`)
  return raw.job
}

/** POST /api/admin/tenants/{id}/toggle-status: false suspends, true reactivates. */
export async function setOwnerGroupActive(id: string, active: boolean): Promise<OwnerGroup> {
  const raw = await api.post<{ group: OwnerGroup }>(`/api/admin/tenants/${encodeURIComponent(id)}/toggle-status`, { is_active: active })
  return raw.group
}

/** Owner dashboard (OWN-02): GET /api/admin/dashboard, counts, groups per plan and the five newest groups in one call. */
export type OwnerDashboard = {
  totals: { groups: number; active: number; suspended: number; staff: number }
  plans: { id: OwnerPlanId; name_en: string; name_ar: string; groups: number }[]
  newest: OwnerGroup[]
}

export function getOwnerDashboard(signal?: AbortSignal): Promise<OwnerDashboard> {
  return api.get<OwnerDashboard>("/api/admin/dashboard", { signal })
}
