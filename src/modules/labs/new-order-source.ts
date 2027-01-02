"use client"

import * as React from "react"

import { listLabPanels, pickLabTests, searchDiagnoses, searchLabOrderPatients, type ApiDiagnosis, type ApiLabOrderPatient, type ApiLabOrderTest, type ApiLabPanel } from "@/lib/api"

/** Data of the New lab order form on the real API: one small server search per picker, panels once per visit. */

export type LookupState = "loading" | "ready" | "error"

const aborted = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

type Got<T> = { key: string; state: "ready" | "error"; rows: T[] }

/** A picker's list: the server's answer to the typed text (at most 20 rows), asked 250 ms after the last key. */
function useLookup<T>(run: (q: string, signal: AbortSignal) => Promise<{ data: T[] }>, q: string) {
  const term = q.trim()
  const [got, setGot] = React.useState<Got<T> | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const key = `${term}#${attempt}`

  React.useEffect(() => {
    const ctl = new AbortController()
    const timer = setTimeout(
      () => {
        run(term, ctl.signal).then(
          (res) => setGot({ key, state: "ready", rows: res.data }),
          (e) => {
            if (!aborted(e)) setGot({ key, state: "error", rows: [] })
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
  const state: LookupState = !got || got.key !== key ? "loading" : got.state
  // While the next answer is on its way the last list stays, so the picker does not flicker.
  return { state, rows: got?.rows ?? [], retry }
}

export const usePatientLookup = (q: string) => useLookup<ApiLabOrderPatient>(searchLabOrderPatients, q)
export const useTestLookup = (q: string) => useLookup<ApiLabOrderTest>(pickLabTests, q)
export const useDiagnosisLookup = (q: string) => useLookup<ApiDiagnosis>(searchDiagnoses, q)

/** The ready panels, loaded once when the form opens, and whether the user is a doctor of this branch (null until known). */
export function useLabPanels() {
  const [panels, setPanels] = React.useState<ApiLabPanel[]>([])
  const [isDoctor, setIsDoctor] = React.useState<boolean | null>(null)
  const [state, setState] = React.useState<LookupState>("loading")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    listLabPanels(ctl.signal).then(
      (res) => {
        setPanels(res.data)
        setIsDoctor(res.meta?.is_doctor ?? null)
        setState("ready")
      },
      (e) => {
        if (!aborted(e)) setState("error")
      }
    )
    return () => ctl.abort()
  }, [attempt])

  const retry = React.useCallback(() => {
    setState("loading")
    setAttempt((n) => n + 1)
  }, [])
  return { panels, isDoctor, state, retry }
}
