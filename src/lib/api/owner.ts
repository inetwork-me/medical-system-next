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

/** One hospital group's page (OWN-04): GET /api/admin/tenants/{id} and the writes next to it (docs/api/owner-group-detail.md in the API repo). */
export type OwnerModuleKey =
  | "dashboard"
  | "patients"
  | "appointments"
  | "doctors"
  | "clinics"
  | "lab"
  | "billing"
  | "records"
  | "reports"
  | "messages"
  | "eyes_dental"

export type OwnerTaskKind = "migrations" | "storage"
export type OwnerTaskState = "queued" | "running" | "done" | "failed"

/** A queued job the page started. `step` is the migration that stopped a failed run (null when none is known); `ran` is the number applied. */
export type OwnerTask = { id: string; kind: OwnerTaskKind; state: OwnerTaskState; step: string | null; ran: number; finished_at: string | null }

export type OwnerGroupPlanDef = { id: OwnerPlanId; name_en: string; name_ar: string; monthly_price: number; max_branches: number | null; max_users: number; inpatients: boolean }

export type OwnerGroupInvoice = { no: string; amount: number; issued_on: string; description_en: string; description_ar: string; paid: boolean }

export type OwnerGroupDetail = {
  id: string
  name_en: string
  name_ar: string
  email: string
  subdomain: string
  address: string
  status: OwnerGroupStatus
  created_at: string
  staff: number
  /** `limit` is what applies now (the override, else the plan's); null is any number. `override` is the owner's number, null follows the plan. */
  branches: { open: number; limit: number | null; override: number | null; plan_limit: number | null }
  plan: { id: OwnerPlanId; name_en: string; name_ar: string; monthly_price: number; billing: OwnerBilling; renews_on: string | null } | null
  plans: OwnerGroupPlanDef[]
  invoices: OwnerGroupInvoice[]
  database: { size_bytes: number | null; refreshed_at: string | null }
  storage: { used_bytes: number; quota_bytes: number | null; quota_gb: number | null; override_gb: number | null; plan_quota_gb: number | null }
  modules: { key: OwnerModuleKey; on: boolean; locked: boolean }[]
  tasks: { migrations: OwnerTask | null; storage: OwnerTask | null }
}

export type OwnerGroupNamesInput = { name_en: string; name_ar: string; email: string }

const groupUrl = (id: string) => `/api/admin/tenants/${encodeURIComponent(id)}`

/** GET /api/admin/tenants/{id}: the whole page in one read. 404: not_found. */
export async function getOwnerGroup(id: string, signal?: AbortSignal): Promise<OwnerGroupDetail> {
  const raw = await api.get<{ group: OwnerGroupDetail }>(groupUrl(id), { signal })
  return raw.group
}

/** PUT /api/admin/tenants/{id}: names and contact email. 422: `fieldErrors` (email already used). */
export async function updateOwnerGroup(id: string, input: OwnerGroupNamesInput): Promise<OwnerGroupDetail> {
  const raw = await api.put<{ group: OwnerGroupDetail }>(groupUrl(id), input)
  return raw.group
}

/** POST /api/admin/tenants/{id}/plan. 422: plan_does_not_fit, same_plan. `invoice` is the one raised for the difference, if any. */
export async function changeOwnerGroupPlan(id: string, planId: OwnerPlanId, billing: OwnerBilling): Promise<{ group: OwnerGroupDetail; invoice: { no: string; amount: number } | null }> {
  return api.post<{ group: OwnerGroupDetail; invoice: { no: string; amount: number } | null }>(`${groupUrl(id)}/plan`, { plan_id: planId, billing })
}

/** PUT /api/admin/tenants/{id}/branch-limit: a number, or null to follow the plan. */
export async function setOwnerBranchLimit(id: string, limit: number | null): Promise<OwnerGroupDetail> {
  const raw = await api.put<{ group: OwnerGroupDetail }>(`${groupUrl(id)}/branch-limit`, { branch_limit: limit })
  return raw.group
}

/** PUT /api/admin/tenants/{id}/storage-quota: GB, or null to follow the plan. */
export async function setOwnerStorageQuota(id: string, gb: number | null): Promise<OwnerGroupDetail> {
  const raw = await api.put<{ group: OwnerGroupDetail }>(`${groupUrl(id)}/storage-quota`, { quota_gb: gb })
  return raw.group
}

/** PUT /api/admin/tenants/{id}/modules: the modules switched off for the whole group. */
export async function setOwnerGroupModules(id: string, off: OwnerModuleKey[]): Promise<OwnerGroupDetail> {
  const raw = await api.put<{ group: OwnerGroupDetail }>(`${groupUrl(id)}/modules`, { off })
  return raw.group
}

/** POST /api/admin/tenants/{id}/run-migrations (Run updates) or /recalculate-storage: queued, answers the task to poll. */
export async function startOwnerTask(id: string, kind: OwnerTaskKind): Promise<OwnerTask> {
  const raw = await api.post<{ task: OwnerTask }>(`${groupUrl(id)}/${kind === "migrations" ? "run-migrations" : "recalculate-storage"}`)
  return raw.task
}

/** GET /api/admin/tenants/{id}/tasks/{task}: the state of a queued task. */
export async function getOwnerTask(id: string, task: string, signal?: AbortSignal): Promise<OwnerTask> {
  const raw = await api.get<{ task: OwnerTask }>(`${groupUrl(id)}/tasks/${encodeURIComponent(task)}`, { signal })
  return raw.task
}

/** A group's staff page (OWN-05): GET/POST/PUT /api/admin/tenants/{id}/users, sign in as and its history (docs/api/owner-group-staff.md in the API repo). */
export type OwnerStaffRole = { id: number; key: string; name_en: string; name_ar: string }
export type OwnerStaffBranch = { id: number; key: string; name_en: string; name_ar: string; status: string }
export type OwnerStaffStatus = "active" | "invited" | "deactivated"

export type OwnerStaff = {
  id: number
  name_en: string
  name_ar: string
  email: string
  status: OwnerStaffStatus
  roles: OwnerStaffRole[]
  /** True when the role works in every branch of the group (the list of branches is then empty). */
  all_branches: boolean
  branches: OwnerStaffBranch[]
  last_active_at: string | null
}

type Page = { page: number; per_page: number; total: number; last_page: number }
export type OwnerStaffList = { data: OwnerStaff[]; meta: Page }

/** The only roles the owner gives. */
export type OwnerInviteRole = "admin" | "director"

/** GET /api/admin/tenants/{id}/users: 25 a page, newest first; search is a "contains" on names, email and mobile. 404: not_found. */
export function listOwnerStaff(id: string, q: { search: string; page: number }, signal?: AbortSignal): Promise<OwnerStaffList> {
  return api.get<OwnerStaffList>(`${groupUrl(id)}/users`, { query: { search: q.search.trim() || undefined, page: q.page > 1 ? q.page : undefined }, signal })
}

/** POST /api/admin/tenants/{id}/users: an invitation, never a password. 422: fieldErrors (email taken), user_limit_reached. 403: group_suspended. */
export async function inviteOwnerStaff(id: string, input: { name: string; email: string; role: OwnerInviteRole }): Promise<{ person: OwnerStaff; mailed: boolean }> {
  const raw = await api.post<{ data: OwnerStaff; mailed: boolean }>(`${groupUrl(id)}/users`, input)
  return { person: raw.data, mailed: raw.mailed }
}

export type OwnerStaffAction = "deactivate" | "reactivate" | "resend_invite"

/** PUT /api/admin/tenants/{id}/users/{userId}. 422: last_admin, not_invited, not_deactivated, already_deactivated. 403: group_suspended. */
export async function changeOwnerStaff(id: string, userId: number, action: OwnerStaffAction): Promise<{ person: OwnerStaff; mailed: boolean | null }> {
  const raw = await api.put<{ data: OwnerStaff; mailed?: boolean }>(`${groupUrl(id)}/users/${userId}`, { action })
  return { person: raw.data, mailed: raw.mailed ?? null }
}

/**
 * POST /api/admin/tenants/{id}/impersonate: a one-time code for the group's address, as the URL to open (the code is in the
 * fragment). 422: branch_required (+ `branches`), fieldErrors for reason. 403: group_suspended. 404: not_found.
 */
export async function signInAsOwnerStaff(id: string, input: { user_id: number; branch_id: number | null; reason: string }): Promise<string> {
  const raw = await api.post<{ redirect_url: string }>(`${groupUrl(id)}/impersonate`, { user_id: input.user_id, branch_id: input.branch_id ?? undefined, reason: input.reason })
  return raw.redirect_url
}

export type OwnerSignInLog = {
  id: number
  at: string | null
  ended_at: string | null
  end_reason: string | null
  owner: { id: number | null; name: string | null; email: string | null }
  staff: { id: number | null; name_en: string; name_ar: string; email: string }
  branch: { id: number; name_en: string; name_ar: string } | null
  reason: string | null
  ip: string | null
}
export type OwnerSignInLogList = { data: OwnerSignInLog[]; meta: Page }

/** GET /api/admin/tenants/{id}/impersonation-logs: 25 a page, newest first. */
export function listOwnerSignInLogs(id: string, page: number, signal?: AbortSignal): Promise<OwnerSignInLogList> {
  return api.get<OwnerSignInLogList>(`${groupUrl(id)}/impersonation-logs`, { query: { page: page > 1 ? page : undefined }, signal })
}
