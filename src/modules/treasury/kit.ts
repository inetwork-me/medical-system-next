"use client"

import * as React from "react"

/**
 * Session store kit for Treasury (one per area: shifts, cash, checks). The design's records plus this session's changes,
 * kept in sessionStorage like the other module stores; components read slices with useSyncExternalStore.
 */
export function sessionStore<S extends object>(key: string, empty: S) {
  let state: S = empty
  let loaded = false
  const listeners = new Set<() => void>()
  const load = () => {
    if (loaded || typeof window === "undefined") return
    loaded = true
    try {
      const raw = sessionStorage.getItem(key)
      if (raw) state = { ...empty, ...(JSON.parse(raw) as Partial<S>) }
    } catch {}
  }
  const read = () => {
    load()
    return state
  }
  const commit = (next: S) => {
    state = next
    try {
      sessionStorage.setItem(key, JSON.stringify(state))
    } catch {}
    for (const l of listeners) l()
  }
  const subscribe = (l: () => void) => {
    load()
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }
  const server = () => empty
  function useSlice<T>(select: (s: S) => T): T {
    return select(React.useSyncExternalStore(subscribe, read, server))
  }
  return { read, commit, useSlice }
}

/** Seed list with this session's edits (by id) and additions on top; memoised per state so slices stay stable. */
export function merged<S, T>(base: T[], key: (x: T) => string, edits: (s: S) => Record<string, T>, added: (s: S) => T[]) {
  let cache: { s: S; list: T[] } | null = null
  return (s: S) => {
    if (cache?.s === s) return cache.list
    const e = edits(s)
    const list = [...added(s), ...base].map((x) => e[key(x)] ?? x)
    cache = { s, list }
    return list
  }
}

/** The time new records carry: now, but never before the design's 12:15 (the seed day runs to then). */
export const clock = () => {
  const real = new Date().toTimeString().slice(0, 5)
  return real < "12:15" ? "12:15" : real
}
