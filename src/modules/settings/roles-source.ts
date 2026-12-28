"use client"

import * as React from "react"

import { ApiError, createRole, listRoles, saveRoleGrants, type ApiRoleRow, type RoleGrantsInput } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import type { Access, ModuleGrants, PermAction } from "@/lib/permissions"
import { moduleToApi, PERM_ACTIONS } from "@/lib/permissions"
import { ROW_MODULES, SETTINGS_PERMS, type RoleDef, type RoleKey } from "./roles-data"
import { addRole, saveRoleAccess, useRoleAccess, useRoles, useUsers } from "./store"

const same = (v: string) => ({ en: v, ar: v })

/** API row -> the screen's role. The id is the role's key, so `?role=reception` reads the same in both modes. */
function toRole(r: ApiRoleRow): RoleDef {
  return {
    id: r.key,
    name: { en: r.name_en, ar: r.name_ar },
    about: r.about ? { en: r.about, ar: r.about_ar ?? r.about } : undefined,
    locked: r.locked || undefined,
    copiedFrom: r.copied_from ?? undefined,
  }
}

/** API grants -> the screen's access. Only the cells the matrix shows are read. */
export function toAccess(r: ApiRoleRow): Access {
  const modules: Access["modules"] = {}
  for (const m of ROW_MODULES) {
    const src = r.modules[moduleToApi(m)]
    if (!src) continue
    const g: ModuleGrants = {}
    for (const a of PERM_ACTIONS as readonly PermAction[]) if (src[a]) g[a] = src[a]
    if (Object.keys(g).length) modules[m] = g
  }
  const settings: Access["settings"] = {}
  for (const s of SETTINGS_PERMS) if (r.settings[s]) settings[s] = r.settings[s]
  return { modules, settings }
}

/** The screen's access -> the body of PUT /api/settings/roles/{id}/grants. */
export function toGrants(a: Access): RoleGrantsInput {
  const modules: RoleGrantsInput["modules"] = {}
  for (const m of ROW_MODULES) if (a.modules[m]) modules[moduleToApi(m)] = { ...a.modules[m] }
  return { modules, settings: { ...a.settings } }
}

export type RoleSaveResult = { ok: true } | { ok: false; kind: "failed" }
export type RoleCreateResult = { ok: true; id: RoleKey } | { ok: false; kind: "name" } | { ok: false; kind: "failed" }

export type RoleSource = {
  roles: RoleDef[]
  saved: Record<RoleKey, Access>
  members: (id: RoleKey) => number
  state: "loading" | "error" | "ready"
  reload: () => void
  /** True on the real session: the API writes the audit entry, the sample build writes its own. */
  live: boolean
  save: (id: RoleKey, access: Access) => Promise<RoleSaveResult>
  create: (input: { id: RoleKey; name: string; about: string; from: RoleKey }) => Promise<RoleCreateResult>
}

/**
 * The roles on the page. On the real session (`api`) one GET fills the list with members and grants; a save or a new role
 * answers with the changed row, so the list is never reloaded. In the sample build (`mock`) everything comes from the
 * Settings store as before.
 */
export function useRoleSource(): RoleSource {
  const mode = useAuthMode()
  const mockRoles = useRoles()
  const mockSaved = useRoleAccess()
  const users = useUsers()

  const [rows, setRows] = React.useState<ApiRoleRow[]>([])
  const [state, setState] = React.useState<"loading" | "error" | "ready">(mode === "api" ? "loading" : "ready")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (mode !== "api") return
    const ctl = new AbortController()
    listRoles(ctl.signal).then(
      (res) => {
        setRows(res.data)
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

  const apiRoles = React.useMemo(() => rows.map(toRole), [rows])
  const apiSaved = React.useMemo(() => Object.fromEntries(rows.map((r) => [r.key, toAccess(r)])) as Record<RoleKey, Access>, [rows])

  const members = React.useCallback(
    (id: RoleKey) => (mode === "api" ? (rows.find((r) => r.key === id)?.members ?? 0) : users.filter((u) => u.status === "active" && u.roles.includes(id)).length),
    [mode, rows, users]
  )

  const save = React.useCallback(
    async (id: RoleKey, access: Access): Promise<RoleSaveResult> => {
      if (mode !== "api") {
        saveRoleAccess(id, access)
        return { ok: true }
      }
      const row = rows.find((r) => r.key === id)
      if (!row) return { ok: false, kind: "failed" }
      try {
        const res = await saveRoleGrants(row.id, toGrants(access))
        setRows((all) => all.map((r) => (r.key === id ? res.data : r)))
        return { ok: true }
      } catch {
        return { ok: false, kind: "failed" }
      }
    },
    [mode, rows]
  )

  const create = React.useCallback(
    async (input: { id: RoleKey; name: string; about: string; from: RoleKey }): Promise<RoleCreateResult> => {
      if (mode !== "api") {
        const about = input.about.trim()
        addRole({ id: input.id, name: same(input.name), about: about ? same(about) : undefined, copiedFrom: input.from }, JSON.parse(JSON.stringify(mockSaved[input.from])) as Access)
        return { ok: true, id: input.id }
      }
      const from = rows.find((r) => r.key === input.from)
      try {
        const res = await createRole({ name: input.name, about: input.about.trim() || undefined, copy_from: from?.id })
        setRows((all) => [...all, res.data])
        return { ok: true, id: res.data.key }
      } catch (e) {
        if (e instanceof ApiError && e.fieldErrors?.name) return { ok: false, kind: "name" }
        return { ok: false, kind: "failed" }
      }
    },
    [mode, rows, mockSaved]
  )

  return {
    roles: mode === "api" ? apiRoles : mockRoles,
    saved: mode === "api" ? apiSaved : mockSaved,
    members,
    state,
    reload,
    live: mode === "api",
    save,
    create,
  }
}
