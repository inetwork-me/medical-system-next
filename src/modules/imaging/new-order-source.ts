"use client"

import * as React from "react"

import {
  checkImagingOrder,
  pickImagingExams,
  searchImagingDiagnoses,
  searchImagingOrderPatients,
  type ApiImagingModality,
  type ApiImagingOrderCheck,
  type ApiImagingOrderExamPick,
} from "@/lib/api"

/** Data of the New scan order form on the real API: one small server search per picker, and one check per change of patient or exams. */

export type LookupState = "loading" | "ready" | "error"

const aborted = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

type Got<T> = { key: string; res: T | null; failed: boolean }

/** A picker's answer to the typed text (at most 20 rows), asked 250 ms after the last key. */
function useLookup<T>(run: (q: string, signal: AbortSignal) => Promise<T>, q: string, scope = "") {
  const term = q.trim()
  const [got, setGot] = React.useState<Got<T> | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const key = `${scope}#${term}#${attempt}`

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

export const usePatientLookup = (q: string) => useLookup(searchImagingOrderPatients, q)
export const useDiagnosisLookup = (q: string) => useLookup(searchImagingDiagnoses, q)

/** The exams of one type; the answer also says which scanners the branch has and whether prices are shown. */
export function useExamLookup(type: ApiImagingModality, q: string) {
  const run = React.useCallback((term: string, signal: AbortSignal): Promise<ApiImagingOrderExamPick> => pickImagingExams(type, term, signal), [type])
  return useLookup(run, q, type)
}

/**
 * Conditions, limits and money of the picked patient and exams. `check` is null until the answer for exactly this patient and these exams is here, so
 * no amount or warning of an earlier choice is shown.
 */
export function useOrderCheck(patientId: number | null, examIds: number[]) {
  const ids = examIds.join(",")
  const [attempt, setAttempt] = React.useState(0)
  const key = `${patientId ?? ""}#${ids}#${attempt}`
  const [got, setGot] = React.useState<{ key: string; patientId: number; check: ApiImagingOrderCheck | null } | null>(null)

  React.useEffect(() => {
    if (patientId === null) return
    const ctl = new AbortController()
    checkImagingOrder({ patient_id: patientId, exam_ids: ids ? ids.split(",").map(Number) : [] }, ctl.signal).then(
      (res) => setGot({ key, patientId, check: res.data }),
      (e) => {
        if (!aborted(e)) setGot({ key, patientId, check: null })
      }
    )
    return () => ctl.abort()
  }, [patientId, ids, key])

  const retry = React.useCallback(() => setAttempt((n) => n + 1), [])
  const current = got?.key === key
  return {
    check: current ? got.check : null,
    failed: current && got.check === null,
    /** The conditions are of the patient, not of the exams: they stay while the exams change. */
    conditions: got && got.patientId === patientId ? (got.check?.conditions ?? []) : [],
    retry,
  }
}
