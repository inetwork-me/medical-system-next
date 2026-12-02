"use client"

import * as React from "react"

/**
 * Home visits settings, per branch (Settings › Branches › Home visits, v13.0): on/off, the service area (radius from the
 * branch), fee bands, the travel buffer kept around each home visit, the arrival window text, and which staff and
 * services may be booked at home. Kept for the session like the other settings; Appointments reads it.
 * Off for a branch → Visit type offers only In person · Telehealth there, and nothing else changes.
 */

export type FeeBand = { maxKm: number; fee: number }
export type HomeVisitSettings = {
  enabled: boolean
  radiusKm: number
  feeBands: FeeBand[]
  bufferMin: number
  /** Minutes: "we arrive within 30 min of the time". */
  arrivalMin: number
  staff: string[]
  services: string[]
}

export const DEFAULT_HOME_VISITS: HomeVisitSettings = {
  enabled: true,
  radiusKm: 30,
  feeBands: [
    { maxKm: 15, fee: 150 },
    { maxKm: 30, fee: 250 },
  ],
  bufferMin: 30,
  arrivalMin: 30,
  staff: ["nh", "pt"],
  services: ["flu-adult", "flu-child", "physio"],
}

/** The branch Appointments books for (the signed-in user's working branch). */
export const HOME_VISITS_BRANCH = "olaya"

type State = Record<string, HomeVisitSettings>
const KEY = "ms.homeVisits"
let state: State = {}
let loaded = false
const listeners = new Set<() => void>()
function load() {
  if (loaded || typeof window === "undefined") return
  loaded = true
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) state = JSON.parse(raw) as State
  } catch {}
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
const EMPTY: State = {}

export const homeVisitsFor = (branch = HOME_VISITS_BRANCH): HomeVisitSettings => ({ ...DEFAULT_HOME_VISITS, ...read()[branch] })
export function useHomeVisits(branch = HOME_VISITS_BRANCH): HomeVisitSettings {
  const s = React.useSyncExternalStore(subscribe, read, () => EMPTY)
  return React.useMemo(() => ({ ...DEFAULT_HOME_VISITS, ...s[branch] }), [s, branch])
}
export function setHomeVisits(branch: string, patch: Partial<HomeVisitSettings>) {
  state = { ...read(), [branch]: { ...homeVisitsFor(branch), ...patch } }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {}
  for (const l of listeners) l()
}

/** The fee for a distance: the first band that covers it; null when it's outside the service area. */
export function feeFor(km: number, s: HomeVisitSettings): number | null {
  if (km > s.radiusKm) return null
  const band = [...s.feeBands].sort((a, b) => a.maxKm - b.maxKm).find((b) => km <= b.maxKm)
  return band ? band.fee : null
}
