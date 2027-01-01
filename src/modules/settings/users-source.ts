"use client"

import * as React from "react"

import {
  ApiError,
  exportUsers,
  inviteUser,
  listUsers,
  resendUserInvite,
  type ApiUserFilter,
  type ApiUserOptions,
  type ApiUserRow,
  type UserSummary,
} from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { csvBlob, saveBlob } from "@/lib/export/files"
import type { Bi } from "@/lib/mock/bi"
import { userCounts } from "./checks"
import { SET_TODAY } from "./data"
import { addUser, nowStamp, updateUser, useBranches, useRoles, useUsers, writeAudit } from "./store"
import { CLINIC_LIST, type SetUser } from "./users-data"

export const FIRST = 7
export const MORE = 20

/** Debounce of the search box before it asks the API. */
const SEARCH_WAIT = 100

export type UserCounts = { all: number; active: number; invited: number; noTwoStep: number; invitesSoon: number; deactivated: number }

/** What the Invite dialog offers. `allBranches` is null in the sample build (it does not know the rule). */
export type InviteRole = { id: string; name: Bi; allBranches: boolean | null }
export type InviteBranch = { id: string; name: Bi; draft: boolean }
/** `branch`: the branch the clinic belongs to; null in the sample build, where a clinic is offered for every branch. */
export type InviteClinic = { id: string; name: Bi; branch: string | null }

export type InviteInput = {
  name: string
  mobile: string
  email: string
  role: string
  /** A branch id, or "all". */
  branch: string
  clinic?: InviteClinic
  /** `YYYY-MM-DD`. */
  start: string
  nafath: boolean
}
export type InviteField = "name" | "mobile" | "email" | "role" | "branch"
export type InviteResult = { ok: true } | { ok: false; kind: "fields"; fields: InviteField[] } | { ok: false; kind: "limit" } | { ok: false; kind: "failed" }

export type UserSource = {
  rows: SetUser[]
  total: number
  hasMore: boolean
  counts: UserCounts
  state: "loading" | "error" | "ready"
  /** A new filter or search is on its way; the old rows stay on screen until it lands. */
  busy: boolean
  reload: () => void
  /** Show more: the number of rows added, or null when the request failed. */
  more: () => Promise<number | null>
  /** True on the real session: the API writes the audit entry and the mail, the sample build writes its own. */
  live: boolean
  roles: InviteRole[]
  branches: InviteBranch[]
  clinics: InviteClinic[]
  invite: (input: InviteInput) => Promise<InviteResult>
  resend: (user: SetUser) => Promise<boolean>
  exportCsv: () => Promise<boolean>
}

const EMPTY: UserCounts = { all: 0, active: 0, invited: 0, noTwoStep: 0, invitesSoon: 0, deactivated: 0 }

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = Array.from(parts[0] ?? "")[0] ?? ""
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1].replace(/^Al-/i, ""))[0] ?? "") : ""
  return (first + last).toUpperCase()
}

/** API row -> the screen's user. The mobile is not in the list (it is in the export only). */
export function toUser(r: ApiUserRow): SetUser {
  return {
    id: String(r.id),
    initials: initialsOf(r.name_en),
    name: { en: r.name_en, ar: r.name_ar || r.name_en },
    email: r.email,
    mobile: "",
    roles: r.roles.map((x) => x.key),
    roleNames: r.roles.map((x) => ({ en: x.name_en, ar: x.name_ar })),
    title: r.clinic ? { en: r.clinic.en.toLowerCase(), ar: r.clinic.ar || r.clinic.en } : undefined,
    clinics: r.clinic ?? undefined,
    branches: r.all_branches ? "all" : r.branches.map((x) => String(x.id)),
    branchLabels: r.all_branches ? undefined : r.branches.map((x) => ({ en: x.name_en, ar: x.name_ar })),
    status: r.status,
    twoStep: r.two_step,
    since: r.start_date ?? "",
    nafath: r.nafath_required || undefined,
    lastActive: r.last_active_at ?? undefined,
    invitedAt: r.invited_at ?? undefined,
    inviteExpiresAt: r.invite_expires_at ?? undefined,
    live: true,
  }
}

function toCounts(s: UserSummary): UserCounts {
  return {
    all: s.counts.all,
    active: s.tiles.active,
    invited: s.tiles.invited,
    noTwoStep: s.tiles.no_two_step,
    invitesSoon: s.tiles.invites_soon,
    deactivated: s.tiles.deactivated,
  }
}

type Loaded = { key: string; rows: ApiUserRow[]; total: number; hasMore: boolean; summary: UserSummary }

/** Which field of the dialog an API validation error belongs to. */
function fieldsOf(e: ApiError): InviteField[] {
  const out = new Set<InviteField>()
  for (const k of Object.keys(e.fieldErrors ?? {})) {
    if (k === "name") out.add("name")
    else if (k === "mobile") out.add("mobile")
    else if (k === "email") out.add("email")
    else if (k === "role_id") out.add("role")
    else if (k === "branches" || k.startsWith("branch_ids")) out.add("branch")
  }
  return [...out]
}

const roleLabel = (r: { name_en: string; name_ar: string }): Bi => ({ en: r.name_en, ar: r.name_ar })

/**
 * The users on the page. On the real session (`api`) one GET fills the first page (7 rows, the tiles and the Invite
 * dialog's roles, branches and clinics); Show more adds 20 and never reloads; Invite and Resend answer with the changed row and
 * the new counts, so the list is not read again. A new filter or search is one more GET (search waits 100 ms and the
 * request before it is dropped). In the sample build (`mock`) everything comes from the Settings store as before.
 */
export function useUserSource(filter: ApiUserFilter, q: string): UserSource {
  const mode = useAuthMode()
  const live = mode === "api"
  const mockUsers = useUsers()
  const mockRoles = useRoles()
  const mockBranches = useBranches()

  /* ---- sample build ---- */
  const words = q.trim().toLowerCase().replace(/\s+/g, "")
  const mockKey = `${filter}|${words}`
  const [mockShown, setMockShown] = React.useState({ key: mockKey, n: FIRST })
  const shown = mockShown.key === mockKey ? mockShown.n : FIRST
  const mockRows = React.useMemo(
    () =>
      live
        ? []
        : mockUsers.filter((u) => {
            if (filter === "active" && u.status !== "active") return false
            if (filter === "invited" && u.status !== "invited") return false
            if (filter === "no2fa" && !(u.status === "active" && !u.twoStep)) return false
            if (!words) return true
            return [u.name.en, u.name.ar, u.email, u.mobile].join(" ").toLowerCase().replace(/\s+/g, "").includes(words)
          }),
    [live, mockUsers, filter, words]
  )

  /* ---- real session ---- */
  const [dq, setDq] = React.useState(q)
  React.useEffect(() => {
    if (!live || q === dq) return
    const id = window.setTimeout(() => setDq(q), SEARCH_WAIT)
    return () => window.clearTimeout(id)
  }, [live, q, dq])

  const [attempt, setAttempt] = React.useState(0)
  const key = `${filter}|${dq.trim()}|${attempt}`
  const [data, setData] = React.useState<Loaded | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [options, setOptions] = React.useState<ApiUserOptions | null>(null)
  const haveOptions = React.useRef(false)
  const moving = React.useRef(false)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    listUsers({ filter, q: dq }, { offset: 0, limit: FIRST }, { options: !haveOptions.current, signal: ctl.signal }).then(
      (res) => {
        if (res.meta.options) {
          haveOptions.current = true
          setOptions(res.meta.options)
        }
        setFailed(null)
        setData({ key, rows: res.data, total: res.meta.total, hasMore: res.meta.has_more, summary: res.meta })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(key)
      }
    )
    return () => ctl.abort()
  }, [live, filter, dq, key])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])

  const apiRows = React.useMemo(() => (data ? data.rows.map(toUser) : []), [data])

  const more = React.useCallback(async (): Promise<number | null> => {
    if (!live) {
      const add = Math.min(MORE, mockRows.length - shown)
      setMockShown({ key: mockKey, n: shown + MORE })
      return add
    }
    if (!data || moving.current) return 0
    moving.current = true
    try {
      const res = await listUsers({ filter, q: dq }, { offset: data.rows.length, limit: MORE })
      const seen = new Set(data.rows.map((r) => r.id))
      const fresh = res.data.filter((r) => !seen.has(r.id))
      setData((d) => (d && d.key === data.key ? { ...d, rows: [...d.rows, ...fresh], total: res.meta.total, hasMore: res.meta.has_more, summary: res.meta } : d))
      return fresh.length
    } catch {
      return null
    } finally {
      moving.current = false
    }
  }, [live, data, filter, dq, mockRows.length, shown, mockKey])

  const roles = React.useMemo<InviteRole[]>(
    () =>
      live
        ? (options?.roles ?? []).map((r) => ({ id: String(r.id), name: roleLabel(r), allBranches: r.all_branches }))
        : mockRoles.map((r) => ({ id: r.id, name: r.name, allBranches: null })),
    [live, options, mockRoles]
  )
  const branches = React.useMemo<InviteBranch[]>(
    () =>
      live
        ? (options?.branches ?? []).map((x) => ({ id: String(x.id), name: roleLabel(x), draft: x.status === "draft" }))
        : mockBranches.map((x) => ({ id: x.key, name: x.name, draft: x.status === "draft" })),
    [live, options, mockBranches]
  )
  const clinics = React.useMemo<InviteClinic[]>(
    () =>
      live
        ? (options?.clinics ?? []).map((x) => ({ id: String(x.id), name: roleLabel(x), branch: String(x.branch_id) }))
        : CLINIC_LIST.map((x) => ({ id: x.en, name: x, branch: null })),
    [live, options]
  )

  const invite = React.useCallback(
    async (input: InviteInput): Promise<InviteResult> => {
      if (!live) {
        const c = input.clinic?.name
        const u: SetUser = {
          id: `inv-${mockUsers.length + 1}`,
          initials: initialsOf(input.name),
          name: { en: input.name.trim(), ar: input.name.trim() },
          email: input.email,
          mobile: input.mobile,
          roles: [input.role],
          branches: input.branch === "all" ? "all" : [input.branch],
          clinics: c,
          title: c ? { en: c.en.toLowerCase(), ar: c.ar } : undefined,
          status: "invited",
          twoStep: false,
          since: input.start || "2026-12-01",
          nafath: input.nafath,
          invitedAt: nowStamp(),
        }
        addUser(u)
        const r = mockRoles.find((x) => x.id === input.role)!
        writeAudit({ what: { en: `Invited ${u.name.en} as ${r.name.en}`, ar: `دعا ${u.name.ar} بدور ${r.name.ar}` }, where: "users" })
        return { ok: true }
      }
      try {
        const all = input.branch === "all"
        const res = await inviteUser({
          name: input.name.trim(),
          mobile: input.mobile,
          email: input.email,
          role_id: Number(input.role),
          branch_ids: all ? [] : [Number(input.branch)],
          all_branches: all,
          clinic_id: input.clinic ? Number(input.clinic.id) : undefined,
          start_date: input.start || undefined,
          nafath_first: input.nafath,
        })
        setData((d) => {
          if (!d) return d
          // The new person is invited and newest: they belong at the top of All and Invited, and not under a search.
          const fits = (filter === "all" || filter === "invited") && dq.trim() === ""
          return {
            ...d,
            rows: fits ? [res.data, ...d.rows.filter((r) => r.id !== res.data.id)] : d.rows,
            total: fits ? d.total + 1 : d.total,
            summary: { ...d.summary, ...res.meta },
          }
        })
        return { ok: true }
      } catch (e) {
        if (e instanceof ApiError && e.code === "user_limit_reached") return { ok: false, kind: "limit" }
        if (e instanceof ApiError && e.status === 422) {
          const fields = fieldsOf(e)
          if (fields.length) return { ok: false, kind: "fields", fields }
        }
        return { ok: false, kind: "failed" }
      }
    },
    [live, mockUsers.length, mockRoles, filter, dq]
  )

  const resend = React.useCallback(
    async (u: SetUser): Promise<boolean> => {
      if (!live) {
        updateUser(u.id, { invitedAt: nowStamp() })
        writeAudit({ what: { en: `Resent the invite to ${u.name.en}`, ar: `أعاد إرسال الدعوة لـ ${u.name.ar}` }, where: "users" })
        return true
      }
      try {
        const res = await resendUserInvite(Number(u.id))
        setData((d) => (d ? { ...d, rows: d.rows.map((r) => (r.id === res.data.id ? res.data : r)), summary: { ...d.summary, ...res.meta } } : d))
        return true
      } catch {
        return false
      }
    },
    [live]
  )

  const exportCsv = React.useCallback(async (): Promise<boolean> => {
    if (!live) {
      const head = ["Name", "Email", "Mobile", "Role", "Branches", "2-step", "Status", "Last active"]
      const body = mockRows.map((u) => [
        u.name.en,
        u.email,
        u.mobile,
        u.roles.join(" + ") + (u.title ? ` · ${u.title.en}` : ""),
        u.branches === "all" ? "All branches" : u.branches.join(", "),
        u.twoStep ? "On" : "Off",
        u.status,
        u.lastActive ?? "",
      ])
      saveBlob(csvBlob(head, body), `users-${SET_TODAY}.csv`)
      writeAudit({ kind: "export", what: { en: `Exported ${mockRows.length} users`, ar: `صدّر ${mockRows.length} مستخدم` }, where: "users" })
      return true
    }
    try {
      const file = await exportUsers({ filter, q: dq })
      saveBlob(file, `users-${new Date().toISOString().slice(0, 10)}.csv`)
      return true
    } catch {
      return false
    }
  }, [live, mockRows, filter, dq])

  if (!live) {
    const c = userCounts(mockUsers)
    return {
      rows: mockRows.slice(0, shown),
      total: mockRows.length,
      hasMore: shown < mockRows.length,
      counts: { all: c.all, active: c.active, invited: c.invited, noTwoStep: c.noTwoStep, invitesSoon: c.invitesSoon, deactivated: c.deactivated },
      state: "ready",
      busy: false,
      reload,
      more,
      live: false,
      roles,
      branches,
      clinics,
      invite,
      resend,
      exportCsv,
    }
  }

  return {
    rows: apiRows,
    total: data?.total ?? 0,
    hasMore: data?.hasMore ?? false,
    counts: data ? toCounts(data.summary) : EMPTY,
    state: failed === key ? "error" : data ? "ready" : "loading",
    busy: !!data && data.key !== key && failed !== key,
    reload,
    more,
    live: true,
    roles,
    branches,
    clinics,
    invite,
    resend,
    exportCsv,
  }
}
