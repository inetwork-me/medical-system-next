"use client"

import * as React from "react"

import { ApiError, getPatientBilling, type ApiPatientBilling } from "@/lib/api"

/**
 * The Payments tab on the real session (PAT-06): GET /api/patients/{id}/billing, one request per page view. It gives the four tiles,
 * the invoice the banner collects on and a page of invoices, so the tab needs no second request. `reload` fetches again after a
 * payment without blanking the screen.
 */
export type PaymentsState = {
  status: "loading" | "error" | "denied" | "ready"
  data: ApiPatientBilling | null
  reload: () => void
}

type Got = { key: string; status: "ready" | "error" | "denied"; data: ApiPatientBilling | null }

export function usePatientPayments(id: string, page: number): PaymentsState {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)
  // The last good answer of this patient: it stays on screen while a reload is in flight.
  const [shown, setShown] = React.useState<{ id: string; data: ApiPatientBilling } | null>(null)
  const key = `${id}|${page}|${attempt}`

  React.useEffect(() => {
    const ctl = new AbortController()
    getPatientBilling(id, page, ctl.signal).then(
      (res) => {
        setShown({ id, data: res })
        setGot({ key, status: "ready", data: res })
      },
      (e: unknown) => {
        if (ctl.signal.aborted) return
        setGot({ key, status: e instanceof ApiError && e.status === 403 ? "denied" : "error", data: null })
      },
    )
    return () => ctl.abort()
  }, [id, page, key])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  const current = got?.key === key ? got : null
  const keep = shown?.id === id ? shown.data : null

  return {
    status: current ? current.status : keep ? "ready" : "loading",
    data: current ? current.data : keep,
    reload,
  }
}
