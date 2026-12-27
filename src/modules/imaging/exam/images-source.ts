"use client"

import * as React from "react"

import { ApiError, getImagingOrderPage, getImagingPaper, getImagingPrepPage } from "@/lib/api"

/** Data of the order page on the real API. Nothing of it is kept in the browser. */

/** A v4 key for one signature, addendum or send; `randomUUID` exists on https and localhost only. */
export function newKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

type Problem = "missing" | "forbidden" | "failed"
type Loaded<T> = { key: string; page: T | null; problem: Problem | null }
const problemOf = (e: unknown): Problem => (e instanceof ApiError && e.status === 404 ? "missing" : e instanceof ApiError && e.status === 403 ? "forbidden" : "failed")

/** The order of `?no=`. `retry` starts over after a failed read; `reload` reads again after a change and keeps the page on the screen meanwhile. */
function useOrderRead<T>(read: (no: string, signal?: AbortSignal) => Promise<{ data: T }>, no: string, wanted: boolean) {
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<Loaded<T> | null>(null)
  const key = `${no}|${attempt}`
  const keyRef = React.useRef(key)
  React.useEffect(() => {
    keyRef.current = key
    if (!wanted || !no) return
    const ctl = new AbortController()
    read(no, ctl.signal).then(
      (res) => setData({ key, page: res.data, problem: null }),
      (e) => {
        if (!ctl.signal.aborted) setData({ key, page: null, problem: problemOf(e) })
      }
    )
    return () => ctl.abort()
  }, [read, no, wanted, key])

  const reload = React.useCallback(async (): Promise<T | null> => {
    const asked = keyRef.current
    try {
      const res = await read(no)
      if (keyRef.current !== asked) return null
      setData({ key: asked, page: res.data, problem: null })
      return res.data
    } catch {
      // The page would show what was true before the change: read it again from the start.
      if (keyRef.current === asked) setAttempt((n) => n + 1)
      return null
    }
  }, [read, no])

  const current = data?.key === key ? data : null
  return { page: current?.page ?? null, problem: no ? (current?.problem ?? null) : ("missing" as const), retry: () => setAttempt((n) => n + 1), reload }
}

/** Images & findings (IMG-06). */
export const useImagingOrderPage = (no: string, wanted: boolean) => useOrderRead(getImagingOrderPage, no, wanted)

/** Prep & scan (IMG-07). */
export const useImagingPrepPage = (no: string, wanted: boolean) => useOrderRead(getImagingPrepPage, no, wanted)

/** Printed report (IMG-09). */
export const useImagingPaper = (no: string, wanted: boolean) => useOrderRead(getImagingPaper, no, wanted)
