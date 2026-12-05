"use client"

import * as React from "react"

import {
  addClinicDoctor,
  listClinicDoctorCandidates,
  listClinicDoctors,
  removeClinicDoctor,
  restoreClinicDoctor,
  type ApiClinicDoctor,
  type ApiClinicDoctorCandidate,
  type NewClinicDoctorInput,
} from "@/lib/api"

/**
 * The doctors of one clinic on the real session (CLN-06): one GET fills the table, Add doctor is one POST, Remove one DELETE and
 * Undo one POST. The Add dialog asks for the doctors who are in no clinic yet only when it opens. In the sample build the page
 * keeps reading the Clinics store and nothing here runs.
 */

/* The count in the "Doctors · n" tab follows what this page last saw, so an add or a remove shows there at once. */
const counts = new Map<string, number>()
const listeners = new Set<() => void>()

function setCount(key: string, n: number) {
  if (counts.get(key) === n) return
  counts.set(key, n)
  listeners.forEach((l) => l())
}

/** The doctor count the tab shows: the one this page last saw, else the clinic's own. */
export function useDoctorCount(key: string, fallback: number): number {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => counts.get(key) ?? fallback,
    () => fallback
  )
}

/** Leaving the clinic page forgets the count, so the next visit starts from the clinic as the API sends it (used by the frame only). */
export function useForgetDoctorCount(key: string) {
  React.useEffect(() => () => void counts.delete(key), [key])
}

const byName = (a: ApiClinicDoctor, b: ApiClinicDoctor) => a.name_en.localeCompare(b.name_en) || a.id - b.id

export type ClinicDoctorsState = {
  state: "loading" | "error" | "ready"
  rows: ApiClinicDoctor[]
  reload: () => void
  /** False when the request failed (the list stays as it was). */
  remove: (doctor: ApiClinicDoctor) => Promise<boolean>
  undo: (doctor: ApiClinicDoctor) => Promise<boolean>
  add: (input: NewClinicDoctorInput) => Promise<boolean>
}

export function useClinicDoctors(key: string, enabled: boolean): ClinicDoctorsState {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ key: string; attempt: number; rows: ApiClinicDoctor[] | null } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    listClinicDoctors(key, ctl.signal).then(
      (res) => setGot({ key, attempt, rows: res.data }),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ key, attempt, rows: null })
      }
    )
    return () => ctl.abort()
  }, [enabled, key, attempt])

  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])

  const rows = React.useMemo(() => (got && got.key === key && got.rows ? got.rows : []), [got, key])
  const ready = !!got && got.key === key && !!got.rows
  // Every change below goes through the latest rows, so an Undo that comes later does not bring back an old list.
  const change = React.useCallback((fn: (rows: ApiClinicDoctor[]) => ApiClinicDoctor[]) => setGot((g) => (g && g.rows ? { ...g, rows: fn(g.rows) } : g)), [])

  React.useEffect(() => {
    if (ready) setCount(key, rows.length)
  }, [ready, key, rows.length])

  const remove = React.useCallback(
    async (doctor: ApiClinicDoctor) => {
      try {
        await removeClinicDoctor(key, doctor.id)
        change((r) => r.filter((x) => x.id !== doctor.id))
        return true
      } catch {
        return false
      }
    },
    [key, change]
  )

  const undo = React.useCallback(
    async (doctor: ApiClinicDoctor) => {
      try {
        const back = (await restoreClinicDoctor(key, doctor.id)).data
        change((r) => [...r.filter((x) => x.id !== back.id), back].sort(byName))
        return true
      } catch {
        return false
      }
    },
    [key, change]
  )

  const add = React.useCallback(
    async (input: NewClinicDoctorInput) => {
      try {
        const row = (await addClinicDoctor(key, input)).data
        change((r) => [...r.filter((x) => x.id !== row.id), row].sort(byName))
        return true
      } catch {
        return false
      }
    },
    [key, change]
  )

  if (!got || got.key !== key) return { state: "loading", rows: [], reload, remove, undo, add }
  if (!got.rows) return { state: "error", rows: [], reload, remove, undo, add }
  return { state: "ready", rows, reload, remove, undo, add }
}

/** The doctors the Add doctor dialog offers: the branch's active doctors who are in no clinic yet. */
export function useDoctorCandidates(key: string, enabled: boolean): { state: "loading" | "error" | "ready"; rows: ApiClinicDoctorCandidate[]; reload: () => void } {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; rows: ApiClinicDoctorCandidate[] | null } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    listClinicDoctorCandidates(key, ctl.signal).then(
      (res) => setGot({ attempt, rows: res.data }),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ attempt, rows: null })
      }
    )
    return () => ctl.abort()
  }, [enabled, key, attempt])

  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])

  if (!got || got.attempt !== attempt) return { state: "loading", rows: [], reload }
  if (!got.rows) return { state: "error", rows: [], reload }
  return { state: "ready", rows: got.rows, reload }
}
