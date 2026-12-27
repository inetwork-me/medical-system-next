"use client"

import * as React from "react"

import { listPatientAddresses, type ApiPatientAddress } from "@/lib/api"

/** The saved addresses of the picked patient, and the ones added here. */
export function useAddresses(patient: number | null) {
  const [found, setFound] = React.useState<{ patient: number; rows: ApiPatientAddress[]; failed: boolean } | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (patient === null) return
    const c = new AbortController()
    listPatientAddresses(patient, c.signal).then(
      (res) => {
        if (!c.signal.aborted) setFound({ patient, rows: res.data, failed: false })
      },
      () => {
        if (!c.signal.aborted) setFound({ patient, rows: [], failed: true })
      }
    )
    return () => c.abort()
  }, [patient, tick])
  const mine = found !== null && found.patient === patient ? found : null
  return {
    state: patient === null ? "none" : mine === null ? "loading" : mine.failed ? "error" : "ready",
    rows: mine?.rows ?? [],
    add: (a: ApiPatientAddress) => setFound((old) => (old ? { ...old, failed: false, rows: [...old.rows, a] } : old)),
    retry: () => {
      setFound(null)
      setTick((n) => n + 1)
    },
  } as const
}
