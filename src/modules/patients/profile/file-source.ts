"use client"

import * as React from "react"

import { ApiError, getPatientFile, getPatientOverview, type ApiPatientFile, type ApiPatientOverview } from "@/lib/api"

/**
 * The patient file on the real session (PAT-03): GET /api/patients/{id} first, GET /api/patients/{id}/overview for the widgets.
 * Two requests per page view. The sample build keeps the mock store and requests nothing.
 */
export type FileState = "loading" | "notfound" | "error" | "ready"

/** A patient id is a number on the real session; anything else is not a file. */
export const isPatientId = (key: string) => /^\d{1,12}$/.test(key)

export function usePatientFile(id: string): { state: FileState; file: ApiPatientFile | null; reload: () => void } {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ id: string; attempt: number; state: "ready" | "notfound" | "error"; file?: ApiPatientFile } | null>(null)

  React.useEffect(() => {
    if (!isPatientId(id)) return
    const ctl = new AbortController()
    getPatientFile(id, ctl.signal).then(
      (res) => setGot({ id, attempt, state: "ready", file: res.data }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setGot({ id, attempt, state: e instanceof ApiError && e.status === 404 ? "notfound" : "error" })
      },
    )
    return () => ctl.abort()
  }, [id, attempt])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])

  if (!isPatientId(id)) return { state: "notfound", file: null, reload }
  if (!got || got.id !== id || got.attempt !== attempt) return { state: "loading", file: null, reload }
  return { state: got.state, file: got.file ?? null, reload }
}

export function usePatientOverview(id: string): { state: "loading" | "error" | "ready"; data: ApiPatientOverview | null; reload: () => void } {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ id: string; attempt: number; data: ApiPatientOverview | null } | null>(null)

  React.useEffect(() => {
    const ctl = new AbortController()
    getPatientOverview(id, ctl.signal).then(
      (res) => setGot({ id, attempt, data: res.data }),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ id, attempt, data: null })
      },
    )
    return () => ctl.abort()
  }, [id, attempt])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])

  if (!got || got.id !== id || got.attempt !== attempt) return { state: "loading", data: null, reload }
  return got.data ? { state: "ready", data: got.data, reload } : { state: "error", data: null, reload }
}

/** One of the file's two names for the page language. */
export const pickName = (locale: string, en: string, ar: string) => (locale === "ar" ? ar || en : en || ar)

export { dialNumber, whatsappNumber } from "./phone"
