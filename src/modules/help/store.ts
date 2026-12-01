"use client"

import * as React from "react"

import { GUIDES, HELP_TODAY, MORE_GUIDES, MORE_REQUESTS, NEXT_REQUEST, REQUESTS, type Block, type Guide, type Msg, type SupportRequest } from "./data"

/**
 * Help session store: guides edited, published or deleted this session (the editor autosaves a draft), support requests
 * sent, replied to and closed, feedback and update subscriptions. sessionStorage, like the other module stores.
 */

type State = {
  guides: Record<string, Guide>
  addedGuides: Guide[]
  deletedGuides: string[]
  /** Editor drafts (autosaved), by guide id; published on Publish. */
  drafts: Record<string, { guide: Guide; savedAt: string }>
  requests: Record<string, SupportRequest>
  addedRequests: SupportRequest[]
  feedback: { target: string; helpful: boolean; reason?: string; comment?: string }[]
  statusUpdates?: { services: string[]; email: boolean; sms: boolean }
  releaseEmails?: "every" | "roles" | "monthly"
  seq: { request: number; guide: number; block: number }
}
const KEY = "ms.help.session"
const EMPTY: State = { guides: {}, addedGuides: [], deletedGuides: [], drafts: {}, requests: {}, addedRequests: [], feedback: [], seq: { request: NEXT_REQUEST, guide: 1, block: 1 } }
let state: State = EMPTY
let loaded = false
const listeners = new Set<() => void>()
function load() {
  if (loaded || typeof window === "undefined") return
  loaded = true
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) state = { ...EMPTY, ...(JSON.parse(raw) as Partial<State>) }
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
const read = () => {
  load()
  return state
}
const serverState = () => EMPTY
function useSlice<T>(select: (s: State) => T): T {
  return select(React.useSyncExternalStore(subscribe, read, serverState))
}

let gCache: { s: State; list: Guide[] } | null = null
function guidesOf(s: State) {
  if (gCache?.s === s) return gCache.list
  const list = [...s.addedGuides, ...GUIDES, ...MORE_GUIDES].filter((g) => !s.deletedGuides.includes(g.id)).map((g) => s.guides[g.id] ?? g)
  gCache = { s, list }
  return list
}
let rCache: { s: State; list: SupportRequest[] } | null = null
function requestsOf(s: State) {
  if (rCache?.s === s) return rCache.list
  const list = [...s.addedRequests, ...REQUESTS, ...MORE_REQUESTS].map((r) => s.requests[r.id] ?? r)
  rCache = { s, list }
  return list
}

export const useGuides = () => useSlice(guidesOf)
export const useGuide = (id: string) => useGuides().find((g) => g.id === id)
export const useDraft = (id: string) => useSlice((s) => s.drafts[id])
export const useRequests = () => useSlice(requestsOf)
export const useRequest = (id: string) => useRequests().find((r) => r.id === id)
export const useHelpPrefs = () => useSlice((s) => ({ status: s.statusUpdates, release: s.releaseEmails }))

const now = () => new Date().toTimeString().slice(0, 5)

/* ------------------------------------------------------------------ guides */

/** The editor's working copy: the saved draft, or the guide itself. */
export function getWorking(id: string): Guide | undefined {
  load()
  return state.drafts[id]?.guide ?? guidesOf(state).find((g) => g.id === id)
}
/** Autosave: every edit is kept as a draft ("Saved 10:42 · saves as you type"). */
export function saveDraft(g: Guide) {
  load()
  commit({ ...state, drafts: { ...state.drafts, [g.id]: { guide: g, savedAt: now() } } })
}
export function newBlockId() {
  load()
  const id = `nb${state.seq.block}`
  state = { ...state, seq: { ...state.seq, block: state.seq.block + 1 } }
  return id
}
/** A new guide starts as a draft with a heading and empty steps. */
export function createGuide(blocks: Block[], title: Guide["title"], summary: Guide["summary"]): string {
  load()
  const id = `guide-${state.seq.guide}`
  const g: Guide = {
    id,
    title,
    summary,
    blocks,
    branches: "all",
    roles: ["reception"],
    status: "draft",
    owner: "khaled",
    reviewMonths: 6,
    nextReview: "2027-05-25",
    screens: [],
    reads: 0,
    updated: HELP_TODAY,
  }
  commit({ ...state, addedGuides: [g, ...state.addedGuides], seq: { ...state.seq, guide: state.seq.guide + 1 }, drafts: { ...state.drafts, [id]: { guide: g, savedAt: now() } } })
  return id
}
/** Publish: the draft becomes the guide readers see. */
export function publishGuide(id: string) {
  load()
  const d = state.drafts[id]?.guide ?? guidesOf(state).find((g) => g.id === id)
  if (!d) return
  const g: Guide = { ...d, status: "published", updated: HELP_TODAY, publishedSince: d.publishedSince ?? HELP_TODAY }
  const drafts = { ...state.drafts }
  delete drafts[id]
  const isAdded = state.addedGuides.some((x) => x.id === id)
  commit(isAdded ? { ...state, drafts, addedGuides: state.addedGuides.map((x) => (x.id === id ? g : x)) } : { ...state, drafts, guides: { ...state.guides, [id]: g } })
}
export function deleteGuide(id: string) {
  load()
  const drafts = { ...state.drafts }
  delete drafts[id]
  commit({ ...state, drafts, deletedGuides: [...state.deletedGuides, id] })
}

/* ------------------------------------------------------------------ requests */

const getReq = (id: string) => requestsOf(read()).find((r) => r.id === id)
function saveReq(r: SupportRequest) {
  const added = state.addedRequests.some((x) => x.id === r.id)
  commit(added ? { ...state, addedRequests: state.addedRequests.map((x) => (x.id === r.id ? r : x)) } : { ...state, requests: { ...state.requests, [r.id]: r } })
}
export function replyRequest(id: string, text: string, files: string[]) {
  load()
  const r = getReq(id)
  if (!r) return
  const m: Msg = { from: "staff", name: { en: "Dr. Khaled Mansour", ar: "د. خالد منصور" }, role: { en: "Medical director · Al Noor", ar: "المدير الطبي · مجمع النور" }, initials: "KM", at: `${HELP_TODAY}T${now()}`, text: { en: text, ar: text }, files }
  saveReq({ ...r, messages: [...r.messages, m], status: r.status === "waiting" ? "inProgress" : r.status, updated: m.at })
}
export function closeRequest(id: string, rating: number, comment: string) {
  load()
  const r = getReq(id)
  if (!r) return
  const sys: Msg = { from: "system", at: `${HELP_TODAY}T${now()}`, text: { en: comment ? `Closed · ${comment}` : "Closed", ar: comment ? `انقفل · ${comment}` : "انقفل" } }
  saveReq({ ...r, status: "solved", rating, messages: [...r.messages, sys], updated: sys.at })
}
export function sendRequest(r: Omit<SupportRequest, "id">): string {
  load()
  const id = `SR-2611-${String(state.seq.request).padStart(4, "0")}`
  commit({ ...state, addedRequests: [{ ...r, id }, ...state.addedRequests], seq: { ...state.seq, request: state.seq.request + 1 } })
  return id
}
export const nextRequestId = () => `SR-2611-${String(read().seq.request).padStart(4, "0")}`

/* ------------------------------------------------------------------ feedback and updates */

export function sendFeedback(f: State["feedback"][number]) {
  load()
  commit({ ...state, feedback: [...state.feedback, f] })
}
export function setStatusUpdates(v: NonNullable<State["statusUpdates"]>) {
  load()
  commit({ ...state, statusUpdates: v })
}
export function setReleaseEmails(v: NonNullable<State["releaseEmails"]>) {
  load()
  commit({ ...state, releaseEmails: v })
}
