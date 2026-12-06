"use client"

import * as React from "react"

import { registerSeries } from "@/lib/integrations/pacs"
import { BASE_CATALOG, ORDERS } from "./data"
import type { Step } from "./machine"
import type { CatalogExam, ImagingOrder } from "./types"

/**
 * Imaging session store: today's orders with this session's changes (checked in, scanned, reported, calls logged,
 * signed, sent, new orders) and the catalog's Active switches and added exams. Kept in sessionStorage like the
 * other module stores; the status machine (machine.ts) decides every change, the store only applies it.
 */
type State = { edits: Record<string, ImagingOrder>; added: ImagingOrder[]; active: Record<string, boolean>; catalog: CatalogExam[] }

const KEY = "ms.imaging.session"
let state: State = { edits: {}, added: [], active: {}, catalog: [] }
let loaded = false
const listeners = new Set<() => void>()
let cache: { state: State; list: ImagingOrder[] } | null = null

function load() {
  if (loaded || typeof window === "undefined") return
  loaded = true
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) state = { ...state, ...(JSON.parse(raw) as Partial<State>) }
  } catch {}
}
function commit(next: State) {
  state = next
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {}
  for (const l of listeners) l()
}
function subscribe(l: () => void) {
  load()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
function list(): ImagingOrder[] {
  load()
  if (cache?.state === state) return cache.list
  const all = [...state.added, ...ORDERS].map((o) => state.edits[o.id] ?? o)
  // The PACS adapter's mock answers from the exams' series (lib/integrations/pacs.ts).
  for (const o of all) for (const e of o.exams) registerSeries(e.id, e.series)
  cache = { state, list: all }
  return all
}
const serverList = () => ORDERS

/** Today's imaging orders with this session's changes. */
export function useImagingOrders(): ImagingOrder[] {
  return React.useSyncExternalStore(subscribe, list, serverList)
}
export function useImagingOrder(id: string): ImagingOrder | undefined {
  return useImagingOrders().find((o) => o.id === id)
}
export function getImagingOrder(id: string): ImagingOrder | undefined {
  return list().find((o) => o.id === id)
}

/** Apply a status-machine step to an order; returns the step so the caller can show a refusal. */
export function applyStep(id: string, run: (o: ImagingOrder) => Step): Step {
  const cur = list().find((o) => o.id === id)
  if (!cur) return { ok: false, reason: "empty" }
  const step = run(cur)
  if (step.ok) {
    const added = state.added.some((o) => o.id === id)
    commit(added ? { ...state, added: state.added.map((o) => (o.id === id ? step.order : o)) } : { ...state, edits: { ...state.edits, [id]: step.order } })
  }
  return step
}

/** Next order number (IMG-0143 after the sample day's IMG-0142). */
export function nextOrderNo() {
  const max = Math.max(...list().map((o) => Number(o.id.replace(/\D/g, ""))))
  return `IMG-${String(max + 1).padStart(4, "0")}`
}
/** Next scan-queue ticket (C-11 after C-10). */
export function nextTicket() {
  const max = Math.max(0, ...list().map((o) => (o.ticket ? Number(o.ticket.replace(/\D/g, "")) : 0)))
  return `C-${String(max + 1).padStart(2, "0")}`
}
export function addOrder(o: ImagingOrder) {
  load()
  commit({ ...state, added: [o, ...state.added] })
}

/* ---------------------------------------------------------------- catalog */

let catalogCache: { state: State; list: CatalogExam[] } | null = null
function catalog(): CatalogExam[] {
  load()
  if (catalogCache?.state === state) return catalogCache.list
  const all = [...BASE_CATALOG, ...state.catalog].map((c) => (c.code in state.active ? { ...c, active: state.active[c.code] } : c))
  catalogCache = { state, list: all }
  return all
}
/** The exam catalog with this session's Active switches and added exams (inactive exams can't be ordered). */
export function useImagingCatalog(): CatalogExam[] {
  return React.useSyncExternalStore(subscribe, catalog, () => BASE_CATALOG)
}
export function setExamActive(code: string, active: boolean) {
  load()
  commit({ ...state, active: { ...state.active, [code]: active } })
}
export function addCatalogExam(c: CatalogExam) {
  load()
  commit({ ...state, catalog: [...state.catalog.filter((x) => x.code !== c.code), c] })
}
export const catalogExam = (code: string) => catalog().find((c) => c.code === code)
