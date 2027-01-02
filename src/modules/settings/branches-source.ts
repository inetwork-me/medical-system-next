"use client"

import * as React from "react"

import { ApiError, createBranch, listBranches, patchBranch, type ApiBranchRow, type BranchPatch, type NewBranchInput } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { org } from "@/lib/org"
import { CITIES, SET_TODAY, type Branch, type BranchModules } from "./data"
import { addBranch, updateBranch, useBranches, useBranchModules, useUsers } from "./store"

/** One line of the table: the screen's Branch plus the two counts. */
export type BranchRow = Branch & { id?: number; staff: number; modulesOn: number; modulesTotal: number }

/** The rows of Modules per branch (Eyes and dental counts as one more). The API counts the ones it runs (D99); the sample build counts all. */
const MODULE_ROWS = ["dashboard", "patients", "appointments", "doctors", "clinics", "lab", "imaging", "physiotherapy", "homeCare", "billing", "sales", "pharmacy", "treasury", "stock", "records", "reports", "messages"]
const MODULE_ROWS_ALL = MODULE_ROWS.length
export function modulesOn(cfg?: BranchModules) {
  if (!cfg) return 0
  const eyes = !cfg.hiddenTabs.includes("patients.eyes") || !cfg.hiddenTabs.includes("patients.dental")
  return MODULE_ROWS.filter((m) => !cfg.hiddenModules.includes(m)).length + (eyes ? 1 : 0)
}

const bi = (en: string | null, ar: string | null) => ({ en: en ?? "", ar: ar ?? en ?? "" })

/** API row → the table's row. */
export function toRow(r: ApiBranchRow): BranchRow {
  return {
    id: r.id,
    key: r.key,
    name: bi(r.name_en, r.name_ar),
    city: CITIES.find((c) => c.en === r.city) ?? bi(r.city, r.city),
    address: bi(r.address_en, r.address_ar),
    phone: r.phone ?? "",
    status: r.status,
    main: r.is_main || undefined,
    opens: r.opens ?? undefined,
    closes: r.closes ?? undefined,
    friday: r.friday_rule,
    booking: r.show_on_booking,
    opening: r.planned_opening ?? undefined,
    staff: r.staff_count,
    modulesOn: r.modules_on,
    modulesTotal: r.modules_total,
  }
}

export type SaveResult =
  | { ok: true }
  | { ok: false; kind: "limit"; limit: number | null }
  | { ok: false; kind: "fields"; fields: Record<string, string[]> }
  | { ok: false; kind: "failed" }

function failure(e: unknown): SaveResult {
  if (e instanceof ApiError) {
    if (e.code === "branch_limit_reached") return { ok: false, kind: "limit", limit: null }
    if (e.fieldErrors) return { ok: false, kind: "fields", fields: e.fieldErrors }
  }
  return { ok: false, kind: "failed" }
}

export type AddInput = NewBranchInput & { mockKey: string }

export type BranchSource = {
  rows: BranchRow[]
  state: "loading" | "error" | "ready"
  reload: () => void
  limit: number | null
  main: BranchRow | undefined
  /** True on the real session: the API writes the audit entry, the sample build writes its own. */
  live: boolean
  add: (input: AddInput) => Promise<SaveResult>
  save: (row: BranchRow, patch: BranchPatch) => Promise<SaveResult>
}

/**
 * The branches on the page. On the real session (`api`) one GET fills the list and each save answers with the changed row, so
 * the list is never reloaded. In the sample build (`mock`) the rows come from the Settings store as before.
 */
export function useBranchSource(): BranchSource {
  const mode = useAuthMode()
  const mockBranches = useBranches()
  const mockModules = useBranchModules()
  const users = useUsers()

  const [api, setApi] = React.useState<{ rows: BranchRow[]; limit: number | null }>({ rows: [], limit: null })
  const [state, setState] = React.useState<"loading" | "error" | "ready">(mode === "api" ? "loading" : "ready")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (mode !== "api") return
    const ctl = new AbortController()
    listBranches(ctl.signal).then(
      (res) => {
        setApi({ rows: res.data.map(toRow), limit: res.meta.branch_limit })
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

  const mockRows = React.useMemo<BranchRow[]>(() => {
    const main = org().mainBranch
    const staff = (key: string) => users.filter((u) => u.status === "active" && (u.branches === "all" ? main : u.branches[0]) === key).length
    return mockBranches.map((b) => ({ ...b, staff: staff(b.key), modulesOn: modulesOn(mockModules[b.key]), modulesTotal: MODULE_ROWS_ALL + 1 }))
  }, [mockBranches, mockModules, users])

  const rows = mode === "api" ? api.rows : mockRows
  const main = rows.find((r) => r.main) ?? rows[0]

  const add = React.useCallback(
    async (input: AddInput): Promise<SaveResult> => {
      if (mode !== "api") {
        const { mockKey, name, city, address, phone, copy_hours_from, copy_modules } = input
        const src = mockBranches.find((y) => y.key === copy_hours_from)
        const c = CITIES.find((y) => y.en === city) ?? CITIES[0]
        addBranch(
          {
            key: mockKey,
            name: { en: name, ar: name },
            city: c,
            address: { en: address ?? "", ar: address ?? "" },
            phone: phone ?? "",
            status: "draft",
            opens: src?.opens,
            closes: src?.closes,
            friday: src?.friday ?? "closed",
            booking: false,
            opening: `${SET_TODAY.slice(0, 7)}-01`,
          },
          copy_modules ? main?.key : undefined
        )
        return { ok: true }
      }
      try {
        const res = await createBranch({ name: input.name, city: input.city, address: input.address, phone: input.phone, copy_hours_from: input.copy_hours_from, copy_modules: input.copy_modules })
        setApi((s) => ({ rows: [...s.rows, toRow(res.data)], limit: res.meta?.branch_limit ?? s.limit }))
        return { ok: true }
      } catch (e) {
        const r = failure(e)
        return r.ok === false && r.kind === "limit" ? { ...r, limit: api.limit } : r
      }
    },
    [mode, mockBranches, main?.key, api.limit]
  )

  const save = React.useCallback(
    async (row: BranchRow, patch: BranchPatch): Promise<SaveResult> => {
      if (mode !== "api") {
        updateBranch(row.key, {
          ...(patch.name_en !== undefined || patch.name_ar !== undefined ? { name: { en: patch.name_en ?? row.name.en, ar: patch.name_ar ?? row.name.ar } } : {}),
          ...(patch.city !== undefined ? { city: CITIES.find((y) => y.en === patch.city) ?? row.city } : {}),
          ...(patch.opens !== undefined ? { opens: patch.opens ?? undefined } : {}),
          ...(patch.closes !== undefined ? { closes: patch.closes ?? undefined } : {}),
          ...(patch.friday_rule !== undefined ? { friday: patch.friday_rule } : {}),
          ...(patch.show_on_booking !== undefined ? { booking: patch.show_on_booking } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          // Closing takes the branch off patient booking.
          ...(patch.status === "closed" ? { booking: false } : {}),
        })
        return { ok: true }
      }
      try {
        const res = await patchBranch(row.id!, patch)
        setApi((s) => ({ ...s, rows: s.rows.map((r) => (r.id === row.id ? toRow(res.data) : r)) }))
        return { ok: true }
      } catch (e) {
        return failure(e)
      }
    },
    [mode]
  )

  return { rows, state, reload, limit: api.limit, main, live: mode === "api", add, save }
}
