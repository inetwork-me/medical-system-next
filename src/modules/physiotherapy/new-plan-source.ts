"use client"

import * as React from "react"

import { getPhysioPlanOptions, quotePhysioPlan, searchPhysioDiagnoses, searchPhysioPlanPatients, type ApiPhysioPlanOptions, type ApiPhysioPlanQuote, type ApiPhysioTherapistTime } from "@/lib/api"

/** Data of the New plan of care form on the real API: the options once, one small server search per picker, one quote per change of patient, treatments or frequency. */

export type LookupState = "loading" | "ready" | "error"

const aborted = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

/** A picker's answer to the typed text (at most 20 rows), asked 250 ms after the last key. */
export function useLookup<T>(run: (q: string, signal: AbortSignal) => Promise<T>, q: string) {
  const term = q.trim()
  const [got, setGot] = React.useState<{ key: string; res: T | null; failed: boolean } | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const key = `${term}#${attempt}`

  React.useEffect(() => {
    const ctl = new AbortController()
    const timer = setTimeout(
      () => {
        run(term, ctl.signal).then(
          (res) => setGot({ key, res, failed: false }),
          (e) => {
            if (!aborted(e)) setGot((old) => ({ key, res: old?.res ?? null, failed: true }))
          }
        )
      },
      term === "" ? 0 : 250
    )
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [term, key, run])

  const retry = React.useCallback(() => setAttempt((n) => n + 1), [])
  const state: LookupState = !got || got.key !== key ? "loading" : got.failed ? "error" : "ready"
  // While the next answer is on its way the last one stays, so the picker does not flicker.
  return { state, res: got?.res ?? null, retry }
}

export const usePlanPatients = (q: string) => useLookup(searchPhysioPlanPatients, q)
export const usePlanDiagnoses = (q: string) => useLookup(searchPhysioDiagnoses, q)

/** The treatments and the therapists with their first free time. `setTherapists` takes the fresh times of a refused save. */
export function usePlanOptions() {
  const [data, setData] = React.useState<ApiPhysioPlanOptions | null>(null)
  const [failedAt, setFailedAt] = React.useState(-1)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioPlanOptions(ctl.signal).then(
      (res) => setData(res.data),
      (e) => {
        if (!aborted(e)) setFailedAt(attempt)
      }
    )
    return () => ctl.abort()
  }, [attempt])

  const retry = React.useCallback(() => setAttempt((n) => n + 1), [])
  const setTherapists = React.useCallback((therapists: ApiPhysioTherapistTime[]) => setData((d) => (d ? { ...d, therapists } : d)), [])
  const state: LookupState = data ? "ready" : failedAt === attempt ? "error" : "loading"
  return { data, state, retry, setTherapists }
}

/** Conditions, payer and money. `quote` is null until the answer for exactly these choices is here, so no amount of an earlier choice is shown. */
export function usePlanQuote(patientId: number | null, serviceIds: number[], perWeek: 2 | 3) {
  const ids = serviceIds.join(",")
  const [attempt, setAttempt] = React.useState(0)
  const key = `${patientId ?? ""}#${ids}#${perWeek}#${attempt}`
  const [got, setGot] = React.useState<{ key: string; patientId: number; quote: ApiPhysioPlanQuote | null } | null>(null)

  React.useEffect(() => {
    if (patientId === null) return
    const ctl = new AbortController()
    quotePhysioPlan({ patient_id: patientId, service_ids: ids ? ids.split(",").map(Number) : [], per_week: perWeek }, ctl.signal).then(
      (res) => setGot({ key, patientId, quote: res.data }),
      (e) => {
        if (!aborted(e)) setGot({ key, patientId, quote: null })
      }
    )
    return () => ctl.abort()
  }, [patientId, ids, perWeek, key])

  const retry = React.useCallback(() => setAttempt((n) => n + 1), [])
  const current = got?.key === key
  return {
    quote: current ? got.quote : null,
    failed: current && got.quote === null,
    /** The patient's own part stays while the treatments change. */
    known: got && got.patientId === patientId ? got.quote : null,
    retry,
  }
}
