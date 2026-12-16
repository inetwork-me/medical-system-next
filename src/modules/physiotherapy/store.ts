"use client"

import * as React from "react"

import { BASE_EXERCISES, FOOD_PLANS, FOOD_TEMPLATES, HOME_PROGRAMS, PLANS, REPORTS, SESSIONS } from "./data"
import type { Step } from "./machine"
import type { Exercise, FoodPlan, FoodPlanTemplate, HomeProgram, PlanOfCare, ProgressReport, Session } from "./types"

/**
 * Physiotherapy session store: today's sessions and the plans of care with this session's changes (checked in,
 * started, notes, missed, red flags, reports), the exercise library and food templates (Active switches, added items),
 * and what was sent to the patient (channel + Nabdi app). Kept in sessionStorage like the other module stores; machine.ts decides every
 * change, the store only applies it.
 */
type State = {
  sessions: Record<string, Session>
  addedSessions: Session[]
  plans: Record<string, PlanOfCare>
  addedPlans: PlanOfCare[]
  exActive: Record<string, boolean>
  exAdded: Exercise[]
  fpActive: Record<string, boolean>
  fpAdded: FoodPlanTemplate[]
  reports: Record<string, ProgressReport>
  programs: Record<string, Partial<HomeProgram>>
  foods: Record<string, Partial<FoodPlan>>
}

const KEY = "ms.physio.session"
const EMPTY: State = { sessions: {}, addedSessions: [], plans: {}, addedPlans: [], exActive: {}, exAdded: [], fpActive: {}, fpAdded: [], reports: {}, programs: {}, foods: {} }
let state: State = EMPTY
let loaded = false
const listeners = new Set<() => void>()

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
/** A selector cached on the state object, so useSyncExternalStore gets a stable snapshot. */
function memo<T>(fn: (s: State) => T) {
  let cache: { s: State; v: T } | null = null
  return () => {
    load()
    if (cache?.s !== state) cache = { s: state, v: fn(state) }
    return cache.v
  }
}

const sessionsOf = memo((s) => [...SESSIONS, ...s.addedSessions].map((x) => s.sessions[x.id] ?? x))
const plansOf = memo((s) => [...s.addedPlans, ...PLANS].map((p) => s.plans[p.id] ?? p))
const exercisesOf = memo((s) => [...BASE_EXERCISES, ...s.exAdded].map((e) => (e.code in s.exActive ? { ...e, active: s.exActive[e.code] } : e)))
const templatesOf = memo((s) => [...FOOD_TEMPLATES, ...s.fpAdded].map((x) => (x.code in s.fpActive ? { ...x, active: s.fpActive[x.code] } : x)))
const reportsOf = memo((s) => ({ ...REPORTS, ...s.reports }))
const programsOf = memo((s) => Object.fromEntries([...new Set([...Object.keys(HOME_PROGRAMS), ...Object.keys(s.programs)])].map((k) => [k, { ...HOME_PROGRAMS[k], ...s.programs[k] } as HomeProgram])))
const foodsOf = memo((s) => Object.fromEntries([...new Set([...Object.keys(FOOD_PLANS), ...Object.keys(s.foods)])].map((k) => [k, { ...FOOD_PLANS[k], ...s.foods[k] } as FoodPlan])))

const use = <T>(get: () => T, server: () => T) => React.useSyncExternalStore(subscribe, get, server)
const serverSessions = () => SESSIONS
const serverPlans = () => PLANS
const serverEx = () => BASE_EXERCISES
const serverTpl = () => FOOD_TEMPLATES
const serverReports = () => REPORTS
const serverPrograms = () => HOME_PROGRAMS
const serverFoods = () => FOOD_PLANS

/** Today's sessions (and yesterday's unwritten notes) with this session's changes, in the day list's order. */
export const useSessions = () => use(sessionsOf, serverSessions)
export const usePlans = () => use(plansOf, serverPlans)
export const usePlan = (id: string) => usePlans().find((p) => p.id === id)
export const useExercises = () => use(exercisesOf, serverEx)
export const useTemplates = () => use(templatesOf, serverTpl)
export const useReports = () => use(reportsOf, serverReports)
export const usePrograms = () => use(programsOf, serverPrograms)
export const useFoods = () => use(foodsOf, serverFoods)

export const getSession = (id: string) => sessionsOf().find((s) => s.id === id)
export const getPlan = (id: string) => plansOf().find((p) => p.id === id)
/** The plan's latest session (today's, or the one still waiting for its note). */
export const latestSession = (list: Session[], planId: string) =>
  list.filter((s) => s.planId === planId && s.status !== "cancelled").sort((a, z) => z.n - a.n)[0]

function putSession(next: Session, s: State): State {
  return s.addedSessions.some((x) => x.id === next.id) ? { ...s, addedSessions: s.addedSessions.map((x) => (x.id === next.id ? next : x)) } : { ...s, sessions: { ...s.sessions, [next.id]: next } }
}
function putPlan(next: PlanOfCare, s: State): State {
  return s.addedPlans.some((x) => x.id === next.id) ? { ...s, addedPlans: s.addedPlans.map((x) => (x.id === next.id ? next : x)) } : { ...s, plans: { ...s.plans, [next.id]: next } }
}

export function applySession(id: string, run: (s: Session) => Step<Session>): Step<Session> {
  const cur = getSession(id)
  if (!cur) return { ok: false, reason: "empty" }
  const step = run(cur)
  if (step.ok) commit(putSession(step.value, state))
  return step
}
export function applyPlan(id: string, run: (p: PlanOfCare) => Step<PlanOfCare>): Step<PlanOfCare> {
  const cur = getPlan(id)
  if (!cur) return { ok: false, reason: "empty" }
  const step = run(cur)
  if (step.ok) commit(putPlan(step.value, state))
  return step
}
/** A step that changes a session and its plan together (start session, red flag). */
export function applyBoth(sessionId: string, run: (s: Session, p: PlanOfCare) => Step<{ session: Session; plan: PlanOfCare }>) {
  const s = getSession(sessionId)
  const p = s ? getPlan(s.planId) : undefined
  if (!s || !p) return { ok: false as const, reason: "empty" as const }
  const step = run(s, p)
  if (step.ok) commit(putPlan(step.value.plan, putSession(step.value.session, state)))
  return step
}

export function addPlan(p: PlanOfCare, sessions: Session[]) {
  load()
  commit({ ...state, addedPlans: [p, ...state.addedPlans], addedSessions: [...state.addedSessions, ...sessions] })
}
/** Next plan number (PT-0245 after the sample day's PT-0244). */
export function nextPlanNo() {
  const max = Math.max(...plansOf().map((p) => Number(p.id.replace(/\D/g, ""))))
  return `PT-${String(max + 1).padStart(4, "0")}`
}
/** Next waiting-room ticket (C-11 after C-10). */
export function nextTicket() {
  const max = Math.max(0, ...sessionsOf().map((s) => (s.ticket ? Number(s.ticket.replace(/\D/g, "")) : 0)))
  return `C-${String(max + 1).padStart(2, "0")}`
}

export function setExerciseActive(code: string, active: boolean) {
  load()
  commit({ ...state, exActive: { ...state.exActive, [code]: active } })
}
export function addExercise(e: Exercise) {
  load()
  commit({ ...state, exAdded: [...state.exAdded.filter((x) => x.code !== e.code), e] })
}
export function setTemplateActive(code: string, active: boolean) {
  load()
  commit({ ...state, fpActive: { ...state.fpActive, [code]: active } })
}
export function addTemplate(x: FoodPlanTemplate) {
  load()
  commit({ ...state, fpAdded: [...state.fpAdded.filter((y) => y.code !== x.code), x] })
}
export function putReport(r: ProgressReport) {
  load()
  commit({ ...state, reports: { ...state.reports, [r.planId]: r } })
}
export function putProgram(planId: string, patch: Partial<HomeProgram>) {
  load()
  commit({ ...state, programs: { ...state.programs, [planId]: { ...state.programs[planId], ...patch } } })
}
export function putFood(planId: string, patch: Partial<FoodPlan>) {
  load()
  commit({ ...state, foods: { ...state.foods, [planId]: { ...state.foods[planId], ...patch } } })
}
