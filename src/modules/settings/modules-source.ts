"use client"

import * as React from "react"

import { ApiError, cancelModuleSchedule, getBranchModules, getCurrentUser, putModule, putModuleTab, type ApiModuleKey, type ApiModuleRow, type ModuleStateInput } from "@/lib/api"
import { API_OFF_MODULES, MODULE_FALLBACKS, moduleById, type ModuleId } from "@/config/modules"
import { moduleFromApi, modulesFromApi, moduleToApi, readSignedIn, setSignedInModules } from "@/lib/permissions"
import { useAuthMode } from "@/components/shell/session"
import type { Bi } from "@/lib/mock/bi"
import { OPEN_ITEMS, TONIGHT, type BranchModules } from "./data"
import { cancelScheduled, scheduleOff, setIntegration, setModuleNow, setTab, useBranches, useBranchModules, useScheduled, WORK_BRANCH } from "./store"

/** Rows in the design's order; Doctors (missing from the design) sits after Appointments. Eyes and dental is one row. */
export type RowId = ModuleId | "eyesDental"
export const ROWS: RowId[] = ["dashboard", "patients", "appointments", "doctors", "clinics", "lab", "imaging", "physiotherapy", "homeCare", "billing", "sales", "pharmacy", "treasury", "stock", "records", "reports", "messages", "eyesDental"]
export const EYES_DENTAL_TABS = ["patients.eyes", "patients.dental"]

const toApi = (id: RowId): ApiModuleKey => (id === "eyesDental" ? "eyes_dental" : (moduleToApi(id) as ApiModuleKey))
const fromApi = (key: ApiModuleKey): RowId => (key === "eyes_dental" ? "eyesDental" : (moduleFromApi(key) as RowId))

/** Is the row on in a branch's switches (the sample build's rule)? Eyes and dental is on while both record tabs show. */
export const isOn = (cfg: BranchModules, id: RowId) => (id === "eyesDental" ? !EYES_DENTAL_TABS.some((t) => cfg.hiddenTabs.includes(t)) : !cfg.hiddenModules.includes(id))

/** One row as the page shows it, from the API or from the sample build. */
export type ModuleRow = {
  id: RowId
  locked: boolean
  on: boolean
  /** Switched off for the whole group by the platform. */
  platformOff: boolean
  openItems: number
  tabs: { key: string; on: boolean }[]
  /** "HH:MM" of the turn-off scheduled for tonight. */
  scheduledAt: string | null
  /** Eyes and dental: where its patients are referred while it is off. */
  referTo: Bi | null
  /** D99: the module is not built on the API yet; it shows as off and cannot be switched on. */
  notYet?: boolean
}

export type BranchOption = { key: string; name: Bi; status: "open" | "draft" | "closed" }

export type ModulesState = "loading" | "error" | "ready"

export type ChangeResult = { ok: true } | { ok: false; kind: "open_items"; n: number } | { ok: false; kind: "last_tab" | "platform" | "pharmacy" | "physiotherapy" | "homecare" | "imaging" | "treasury" | "transfers" | "custody" | "failed" }

export type ModulesSource = {
  state: ModulesState
  /** The branch switch: one segment per branch, drafts included. */
  branches: BranchOption[]
  /** The branch the rows belong to. */
  branch: string
  rows: ModuleRow[]
  reload: () => void
  /** Nabdi booking switch of the branch (v13.6). On the real session it is off and switched off (D107); the sample build keeps the switch. */
  nabdi: { on: boolean; locked: boolean; set: (on: boolean) => void }
  /** True on the real session: the API writes the audit entry, the sample build writes its own. */
  live: boolean
  turnOn: (id: RowId) => Promise<ChangeResult>
  turnOff: (id: RowId, when: "now" | "tonight") => Promise<ChangeResult>
  cancel: (id: RowId) => Promise<ChangeResult>
  tab: (id: RowId, key: string, on: boolean) => Promise<ChangeResult>
}

const bi = (en: string, ar: string): Bi => ({ en, ar: ar || en })

function toRow(r: ApiModuleRow): ModuleRow {
  return {
    id: fromApi(r.key),
    locked: r.always_on,
    on: r.on,
    platformOff: r.platform_off,
    openItems: r.open_items,
    tabs: r.tabs,
    scheduledAt: r.scheduled_off_time,
    referTo: r.refer_to ? bi(r.refer_to.name_en, r.refer_to.name_ar) : null,
  }
}

function failure(e: unknown): ChangeResult {
  if (e instanceof ApiError) {
    if (e.code === "open_items") return { ok: false, kind: "open_items", n: e.openItems ?? 0 }
    if (e.code === "last_tab") return { ok: false, kind: "last_tab" }
    if (e.code === "off_by_platform") return { ok: false, kind: "platform" }
    if (e.reason === "pharmacy_not_set_up") return { ok: false, kind: "pharmacy" }
    if (e.code === "physiotherapy_not_set_up") return { ok: false, kind: "physiotherapy" }
    if (e.reason === "homecare_not_set_up") return { ok: false, kind: "homecare" }
    if (e.code === "imaging_not_set_up") return { ok: false, kind: "imaging" }
    if (e.code === "treasury_not_set_up") return { ok: false, kind: "treasury" }
    if (e.code === "stock_transfers_on_way") return { ok: false, kind: "transfers" }
    if (e.code === "treasury_custody_open") return { ok: false, kind: "custody" }
  }
  return { ok: false, kind: "failed" }
}

/** D99: the modules not built on the API yet show in the design's order as off rows that cannot be switched on. */
function withNotBuilt(rows: ModuleRow[]): ModuleRow[] {
  const have = new Set(rows.map((r) => r.id))
  const extra: ModuleRow[] = API_OFF_MODULES.filter((id) => !have.has(id)).map((id) => ({ id, locked: false, on: false, platformOff: true, openItems: 0, tabs: [], scheduledAt: null, referTo: null, notYet: true }))
  const at = (r: ModuleRow) => ROWS.indexOf(r.id)
  return [...rows, ...extra].sort((a, b) => at(a) - at(b))
}

type Loaded = { branchId: number; branch: string; branches: BranchOption[]; rows: ModuleRow[] }

/**
 * The page's data. `ref` is the `?branch=` value; without it (or with an unknown one) the page opens on the session branch (D4).
 * On the real session one GET fills the page and each save answers with the changed row, so nothing is reloaded after a save.
 * In the sample build the rows come from the Settings store as before.
 */
export function useModulesSource(ref: string | null): ModulesSource {
  const mode = useAuthMode()
  const mockBranches = useBranches()
  const mockModules = useBranchModules()
  const scheduled = useScheduled()

  const [api, setApi] = React.useState<Loaded | null>(null)
  const [state, setState] = React.useState<ModulesState>(mode === "api" ? "loading" : "ready")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (mode !== "api") return
    const ctl = new AbortController()
    const load = (target: string) =>
      getBranchModules(target, ctl.signal).catch((e) => {
        // An unknown ?branch= opens the session branch instead.
        if (e instanceof ApiError && e.code === "not_found" && target !== "current") return getBranchModules("current", ctl.signal)
        throw e
      })
    load(ref ?? "current").then(
      (res) => {
        setApi({
          branchId: res.data.branch.id,
          branch: res.data.branch.key,
          branches: res.meta.branches.map((b) => ({ key: b.key, name: bi(b.name_en, b.name_ar), status: b.status })),
          rows: withNotBuilt(res.data.modules.map(toRow)),
        })
        setState("ready")
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setState("error")
      }
    )
    return () => ctl.abort()
  }, [mode, ref, attempt])

  // A branch change shows the skeleton until the new branch is in.
  const lastRef = React.useRef(ref)
  React.useEffect(() => {
    if (mode === "api" && lastRef.current !== ref) {
      lastRef.current = ref
      setState("loading")
    }
  }, [mode, ref])

  const reload = React.useCallback(() => {
    setState("loading")
    setAttempt((n) => n + 1)
  }, [])

  const session = (readSignedIn()?.branch as string | undefined) ?? WORK_BRANCH
  const mockKey = ref && mockBranches.some((b) => b.key === ref) ? ref : mockBranches.some((b) => b.key === session) ? session : mockBranches[0].key

  const mockRows = React.useMemo<ModuleRow[]>(() => {
    const cfg = mockModules[mockKey] ?? { hiddenModules: [], hiddenTabs: [] }
    const referTo = () => {
      const other = mockBranches.find((y) => y.key !== mockKey && y.status === "open" && !!mockModules[y.key] && isOn(mockModules[y.key], "eyesDental"))
      return other ? other.name : null
    }
    return ROWS.map((id) => {
      const locked = id !== "eyesDental" && !!MODULE_FALLBACKS[id].alwaysOn
      const m = id === "eyesDental" || locked ? undefined : moduleById(id)
      const sched = scheduled.find((s) => s.branch === mockKey && s.module === id)
      return {
        id,
        locked,
        on: isOn(cfg, id),
        platformOff: false,
        openItems: OPEN_ITEMS[mockKey]?.[id] ?? 0,
        tabs: (m?.tabs ?? []).map((tb) => ({ key: tb.key, on: !cfg.hiddenTabs.includes(`${m!.id}.${tb.key}`) })),
        scheduledAt: sched ? TONIGHT : null,
        referTo: id === "eyesDental" ? referTo() : null,
      }
    })
  }, [mockModules, mockBranches, mockKey, scheduled])

  const replaceRow = React.useCallback((row: ModuleRow) => {
    setApi((s) => (s ? { ...s, rows: s.rows.map((r) => (r.id === row.id ? row : r)) } : s))
  }, [])

  const send = React.useCallback(
    async (id: RowId, call: (branchId: number) => Promise<{ data: ApiModuleRow }>): Promise<ChangeResult> => {
      if (!api) return { ok: false, kind: "failed" }
      try {
        replaceRow(toRow((await call(api.branchId)).data))
        // The menu reads the session's switches: take the new ones now, so it updates without a reload (a failed read keeps the old).
        getCurrentUser().then(
          (c) => c.modules && setSignedInModules(modulesFromApi(c.modules)),
          () => {}
        )
        return { ok: true }
      } catch (e) {
        return failure(e)
      }
    },
    [api, replaceRow]
  )

  const apiMode = mode === "api"
  const nabdi = React.useMemo(
    () =>
      apiMode
        ? { on: false, locked: true, set: () => {} }
        : { on: mockModules[mockKey]?.integrations?.nabdi !== false, locked: false, set: (on: boolean) => setIntegration(mockKey, "nabdi", on) },
    [apiMode, mockModules, mockKey]
  )
  const turnOn = React.useCallback(
    async (id: RowId): Promise<ChangeResult> => {
      if (!apiMode) {
        setModuleNow(mockKey, id, true)
        return { ok: true }
      }
      return send(id, (b) => putModule(b, toApi(id), { state: "on" } satisfies ModuleStateInput))
    },
    [apiMode, mockKey, send]
  )
  const turnOff = React.useCallback(
    async (id: RowId, when: "now" | "tonight"): Promise<ChangeResult> => {
      if (!apiMode) {
        const items = OPEN_ITEMS[mockKey]?.[id] ?? 0
        if (when === "now" && items > 0) return { ok: false, kind: "open_items", n: items }
        if (when === "now") setModuleNow(mockKey, id, false)
        else scheduleOff(mockKey, id)
        return { ok: true }
      }
      return send(id, (b) => putModule(b, toApi(id), { state: "off", when }))
    },
    [apiMode, mockKey, send]
  )
  const cancel = React.useCallback(
    async (id: RowId): Promise<ChangeResult> => {
      if (!apiMode) {
        cancelScheduled(mockKey, id)
        return { ok: true }
      }
      return send(id, (b) => cancelModuleSchedule(b, toApi(id)))
    },
    [apiMode, mockKey, send]
  )
  const tab = React.useCallback(
    async (id: RowId, key: string, on: boolean): Promise<ChangeResult> => {
      if (!apiMode) {
        setTab(mockKey, `${id}.${key}`, on)
        return { ok: true }
      }
      return send(id, (b) => putModuleTab(b, toApi(id), key, on))
    },
    [apiMode, mockKey, send]
  )

  if (!apiMode) {
    return {
      state: "ready",
      branches: mockBranches.map((b) => ({ key: b.key, name: b.name, status: b.status })),
      branch: mockKey,
      rows: mockRows,
      reload,
      nabdi,
      live: false,
      turnOn,
      turnOff,
      cancel,
      tab,
    }
  }
  return { state, branches: api?.branches ?? [], branch: api?.branch ?? ref ?? "", rows: api?.rows ?? [], reload, nabdi, live: true, turnOn, turnOff, cancel, tab }
}
