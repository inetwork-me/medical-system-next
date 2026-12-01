"use client"

import * as React from "react"

import { addTrustedNetwork, ApiError, getSecurity, putSecurity, removeTrustedNetwork, type ApiNetwork, type ApiPolicy, type ApiSecurityPage, type SecurityInput } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import type { Bi } from "@/lib/mock/bi"
import { DEMO_IP, VALID_RANGE, ipInRange, saveSecurity as saveMockSecurity, useRoles, useSecurity, useUsers, writeAudit, type Network, type Security } from "./store"

/** A role the 2-step chips can show: the id is the role's key. */
export type RoleOption = { id: string; name: Bi }

export type SaveResult = { ok: true } | { ok: false; kind: "method" | "trusted" | "failed" }
export type AddResult = { ok: true } | { ok: false; kind: "invalid" | "used" | "failed" }
export type RemoveResult = { ok: true } | { ok: false; kind: "own" | "failed" }

export type SecuritySource = {
  /** The policy as saved, with its trusted networks. */
  saved: Security
  roles: RoleOption[]
  /** The caller's address as the server sees it (the sample address in the sample build). */
  yourIp: string
  /** The server's view: is the caller's address in this network. */
  here: (n: Network) => boolean
  /** Active people without 2-step in any of these roles. */
  missing: (roleIds: string[]) => number
  state: "loading" | "error" | "ready"
  reload: () => void
  live: boolean
  save: (next: Security) => Promise<SaveResult>
  addNetwork: (input: { name: string; range: string; admin: boolean }) => Promise<AddResult>
  removeNetwork: (n: Network) => Promise<RemoveResult>
}

const LABELS: Partial<Record<keyof Security, string>> = {
  nafath: "Nafath sign-in", password: "password sign-in", minLength: "password length", changeDays: "password change interval", lockout: "lockout",
  twoStepRoles: "2-step roles", idleShared: "idle sign-out on shared PCs", personalHours: "personal device sessions", oneSession: "one session on reception PCs",
  adminOnlyTrusted: "admin pages from trusted networks only",
}

const LOCKOUTS: Security["lockout"][] = ["3-15", "5-15", "5-30", "10-60"]

const toNetwork = (n: ApiNetwork): Network => ({ id: String(n.id), name: { en: n.name_en, ar: n.name_ar }, range: n.range, admin: n.allow_admin })

function toSecurity(p: ApiSecurityPage): Security {
  const lockout = `${p.policy.lockout_tries}-${p.policy.lockout_minutes}` as Security["lockout"]
  return {
    nafath: p.policy.nafath_enabled,
    password: p.policy.password_enabled,
    minLength: p.policy.min_length,
    changeDays: p.policy.change_days,
    lockout: LOCKOUTS.includes(lockout) ? lockout : "5-15",
    twoStepRoles: p.two_step_roles,
    idleShared: p.policy.idle_shared_minutes,
    personalHours: p.policy.personal_session_hours,
    oneSession: p.policy.one_session_reception,
    networks: p.networks.map(toNetwork),
    adminOnlyTrusted: p.policy.admin_only_trusted,
  }
}

function toInput(s: Security): SecurityInput {
  const [tries, minutes] = s.lockout.split("-").map(Number)
  const policy: ApiPolicy = {
    nafath_enabled: s.nafath,
    password_enabled: s.password,
    min_length: s.minLength,
    change_days: s.changeDays,
    lockout_tries: tries,
    lockout_minutes: minutes,
    idle_shared_minutes: s.idleShared,
    personal_session_hours: s.personalHours,
    one_session_reception: s.oneSession,
    admin_only_trusted: s.adminOnlyTrusted,
  }
  return { ...policy, two_step_roles: s.twoStepRoles }
}

const EMPTY: Security = {
  nafath: true, password: true, minLength: 12, changeDays: 180, lockout: "5-15", twoStepRoles: [], idleShared: 15, personalHours: 8, oneSession: true, networks: [], adminOnlyTrusted: false,
}

/**
 * The security page's data. On the real session (`api`) one GET fills every card; a save answers with the whole page and a
 * network is added or removed with its own call, so nothing is reloaded. In the sample build (`mock`) the policy, roles and
 * people come from the Settings store.
 */
export function useSecuritySource(): SecuritySource {
  const mode = useAuthMode()
  const mockSaved = useSecurity()
  const mockRoles = useRoles()
  const mockUsers = useUsers()

  const [page, setPage] = React.useState<{ data: ApiSecurityPage; ip: string } | null>(null)
  const [state, setState] = React.useState<"loading" | "error" | "ready">(mode === "api" ? "loading" : "ready")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (mode !== "api") return
    const ctl = new AbortController()
    getSecurity(ctl.signal).then(
      (res) => {
        setPage({ data: res.data, ip: res.meta.your_ip ?? "" })
        setState("ready")
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setState("error")
      }
    )
    return () => ctl.abort()
  }, [mode, attempt])

  const reload = React.useCallback(() => {
    setState("loading")
    setAttempt((n) => n + 1)
  }, [])

  const live = mode === "api"
  const saved = live ? (page ? toSecurity(page.data) : EMPTY) : mockSaved
  const roles = React.useMemo<RoleOption[]>(
    () => (live ? (page?.data.roles ?? []).map((r) => ({ id: r.key, name: { en: r.name_en, ar: r.name_ar } })) : mockRoles.map((r) => ({ id: r.id, name: r.name }))),
    [live, page, mockRoles]
  )
  const yourIp = live ? (page?.ip ?? "") : DEMO_IP
  const here = React.useCallback(
    (n: Network) => {
      if (!live) return ipInRange(DEMO_IP, n.range)
      return page?.data.networks.some((y) => String(y.id) === n.id && y.you_are_here) ?? false
    },
    [live, page]
  )
  const missing = React.useCallback(
    (ids: string[]) =>
      live
        ? (page?.data.without_two_step ?? []).filter((held) => held.some((r) => ids.includes(r))).length
        : mockUsers.filter((u) => u.status === "active" && !u.twoStep && u.roles.some((r) => ids.includes(r))).length,
    [live, page, mockUsers]
  )

  const save = React.useCallback(
    async (next: Security): Promise<SaveResult> => {
      if (!live) {
        const keep = { ...next, networks: mockSaved.networks }
        const changed = (Object.keys(LABELS) as (keyof Security)[]).filter((k) => JSON.stringify(keep[k]) !== JSON.stringify(mockSaved[k]))
        saveMockSecurity(keep)
        if (changed.length) writeAudit({ what: { en: `Changed ${changed.map((k) => LABELS[k]).join(", ")}`, ar: `غيّر إعدادات الأمان (${changed.length})` }, where: "security" })
        return { ok: true }
      }
      try {
        const res = await putSecurity(toInput(next))
        setPage({ data: res.data, ip: res.meta.your_ip ?? "" })
        return { ok: true }
      } catch (e) {
        const f = e instanceof ApiError ? e.fieldErrors : undefined
        if (f?.nafath_enabled) return { ok: false, kind: "method" }
        if (f?.admin_only_trusted) return { ok: false, kind: "trusted" }
        return { ok: false, kind: "failed" }
      }
    },
    [live, mockSaved]
  )

  const addNetwork = React.useCallback(
    async (input: { name: string; range: string; admin: boolean }): Promise<AddResult> => {
      const name = input.name.trim()
      const range = input.range.trim()
      if (!live) {
        if (!VALID_RANGE(range)) return { ok: false, kind: "invalid" }
        if (mockSaved.networks.some((n) => n.range === range)) return { ok: false, kind: "used" }
        const n: Network = { id: `n-${mockSaved.networks.length + 1}-${range}`, name: { en: name, ar: name }, range, admin: input.admin }
        saveMockSecurity({ ...mockSaved, networks: [...mockSaved.networks, n] })
        writeAudit({ what: { en: `Added the trusted network ${name} (${range})${input.admin ? " · admin pages allowed" : ""}`, ar: `أضاف الشبكة الموثوقة ${name} (${range})` }, where: "security" })
        return { ok: true }
      }
      try {
        const res = await addTrustedNetwork({ name, range, allow_admin: input.admin })
        setPage((p) => (p ? { ...p, data: { ...p.data, networks: [...p.data.networks, res.data] } } : p))
        return { ok: true }
      } catch (e) {
        const codes = e instanceof ApiError ? (e.fieldErrors?.range ?? []) : []
        if (codes.includes("invalid_range")) return { ok: false, kind: "invalid" }
        if (codes.includes("range_used")) return { ok: false, kind: "used" }
        return { ok: false, kind: "failed" }
      }
    },
    [live, mockSaved]
  )

  const removeNetwork = React.useCallback(
    async (n: Network): Promise<RemoveResult> => {
      if (!live) {
        // Never lock yourself out: the network you're on stays while admin pages are limited to trusted networks.
        const mine = mockSaved.networks.filter((y) => y.admin && ipInRange(DEMO_IP, y.range))
        if (mockSaved.adminOnlyTrusted && n.admin && ipInRange(DEMO_IP, n.range) && mine.length === 1) return { ok: false, kind: "own" }
        saveMockSecurity({ ...mockSaved, networks: mockSaved.networks.filter((y) => y.id !== n.id) })
        writeAudit({ what: { en: `Removed the trusted network ${n.name.en} (${n.range})`, ar: `شال الشبكة الموثوقة ${n.name.ar} (${n.range})` }, where: "security" })
        return { ok: true }
      }
      try {
        await removeTrustedNetwork(Number(n.id))
        setPage((p) => (p ? { ...p, data: { ...p.data, networks: p.data.networks.filter((y) => String(y.id) !== n.id) } } : p))
        return { ok: true }
      } catch (e) {
        return e instanceof ApiError && e.code === "own_network" ? { ok: false, kind: "own" } : { ok: false, kind: "failed" }
      }
    },
    [live, mockSaved]
  )

  return { saved, roles, yourIp, here, missing, state, reload, live, save, addNetwork, removeNetwork }
}
