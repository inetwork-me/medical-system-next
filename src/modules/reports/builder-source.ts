"use client"

import * as React from "react"

import { getBuilderCatalog, getBuilderReport, onSessionEnded, previewReport, type ApiBuilderCatalog, type ApiBuilderPreview, type ApiBuilderReport } from "@/lib/api"
import type { BuilderCfg } from "./builder-data"
import { definitionOf, previewKey } from "./builder-live"
import { failureOf } from "./report-failure"

/**
 * The report builder on the real session (REP-08): the catalog (asked once and kept until the session ends), the report being edited,
 * and the preview, asked 300 ms after the last change with the answer before it left on screen meanwhile. Nothing is asked while
 * `enabled` is false (a role that cannot build).
 */
const DEBOUNCE_MS = 300
const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

/* ------------------------------------------------------------------ catalog */

type CatalogSnap = { data: ApiBuilderCatalog | null; failed: boolean }
let catalog: CatalogSnap = { data: null, failed: false }
let loading = false
const listeners = new Set<() => void>()
const publish = (next: CatalogSnap) => {
  catalog = next
  for (const l of listeners) l()
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

function loadCatalog() {
  if (loading || catalog.data) return
  loading = true
  getBuilderCatalog().then(
    (res) => {
      loading = false
      publish({ data: res.data, failed: false })
    },
    () => {
      loading = false
      publish({ data: null, failed: true })
    }
  )
}

export function useBuilderCatalog(enabled: boolean): CatalogSnap & { reload: () => void } {
  const snap = React.useSyncExternalStore(
    subscribe,
    () => catalog,
    () => catalog
  )
  React.useEffect(() => {
    if (!enabled) return
    loadCatalog()
    return onSessionEnded(() => {
      loading = false
      publish({ data: null, failed: false })
    })
  }, [enabled])
  const reload = React.useCallback(() => {
    publish({ data: null, failed: false })
    loadCatalog()
  }, [])
  return { ...snap, reload }
}

/* ------------------------------------------------------------------ the report being edited */

export type LiveDefinition = { state: "loading" | "error" | "missing" | "denied" | "ready"; data: ApiBuilderReport | null; reload: () => void }

export function useBuilderReport(id: number | null, enabled: boolean): LiveDefinition {
  const [attempt, setAttempt] = React.useState(0)
  const key = `${id}|${attempt}`
  const [got, setGot] = React.useState<{ key: string; data: ApiBuilderReport } | { key: string; failed: "error" | "missing" | "denied" } | null>(null)

  React.useEffect(() => {
    if (id === null || !enabled) return
    const ctl = new AbortController()
    getBuilderReport(id, ctl.signal).then(
      (res) => setGot({ key, data: res.data }),
      (e) => {
        if (!isAbort(e)) setGot({ key, failed: failureOf(e) })
      }
    )
    return () => ctl.abort()
  }, [id, enabled, key])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  if (!got || got.key !== key) return { state: "loading", data: null, reload }
  return "failed" in got ? { state: got.failed, data: null, reload } : { state: "ready", data: got.data, reload }
}

/* ------------------------------------------------------------------ preview */

/** The last good answer keeps the settings it was asked with: a figure is never drawn in another measure's unit. */
export type ShownPreview = { cfg: BuilderCfg; data: ApiBuilderPreview }
export type LivePreview = {
  state: "loading" | "error" | "ready"
  shown: ShownPreview | null
  running: boolean
  /** Runs now, without the wait; the rows and the seconds it took, or null when it failed or a change came in between. */
  run: () => Promise<{ rows: number; seconds: number } | null>
}

export function useBuilderPreview(cfg: BuilderCfg, runs: boolean): LivePreview {
  const body = definitionOf(cfg)
  const key = runs ? previewKey(body) : null
  const [got, setGot] = React.useState<(ShownPreview & { key: string }) | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [running, setRunning] = React.useState(false)
  // One request at a time: a newer one stops the one before it, so an older answer never lands on a newer one.
  const stop = React.useRef<(() => void) | null>(null)
  const opened = React.useRef(false)
  const cancel = React.useCallback(() => {
    stop.current?.()
    stop.current = null
  }, [])

  const ask = (k: string, signal: AbortSignal) =>
    previewReport(body, signal).then(
      (res) => {
        setGot({ key: k, cfg, data: res.data })
        setFailed(null)
        return res.data
      },
      (e) => {
        if (!isAbort(e)) setFailed(k)
        return null
      }
    )

  React.useEffect(() => {
    cancel()
    if (key === null) return
    const ctl = new AbortController()
    const timer = setTimeout(
      () => {
        opened.current = true
        void ask(key, ctl.signal)
      },
      opened.current ? DEBOUNCE_MS : 0
    )
    stop.current = () => {
      clearTimeout(timer)
      ctl.abort()
    }
    return cancel
    // The key stands for every setting that changes the figures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, cancel])

  const run = async () => {
    if (key === null) return null
    cancel()
    const ctl = new AbortController()
    stop.current = () => ctl.abort()
    setRunning(true)
    setFailed(null)
    const started = performance.now()
    const data = await ask(key, ctl.signal)
    setRunning(false)
    return data && { rows: data.table_total, seconds: (performance.now() - started) / 1000 }
  }

  // Settings that cannot run ask nothing, so there is nothing to wait for.
  const state = key === null ? "ready" : failed === key ? "error" : got?.key === key && !running ? "ready" : "loading"
  return { state, shown: got, running, run }
}
