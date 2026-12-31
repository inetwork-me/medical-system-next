"use client"

import * as React from "react"

import { ApiError, getPatientMedical, type ApiMedication, type ApiPatientMedical } from "@/lib/api"

/**
 * The Medical tab on the real session (PAT-07): GET /api/patients/{id}/medical, one request for the whole tab (allergies,
 * diagnoses, medications, vitals, the latest released lab results). A prescription saved from the dialog
 * is added to the top of the loaded list, so the tab needs no second request.
 */
type Got = { key: string; status: "ready" | "forbidden" | "error"; res: ApiPatientMedical | null }

export type MedicalState = {
  status: "loading" | "error" | "forbidden" | "ready"
  data: ApiPatientMedical["data"] | null
  canPrescribe: boolean
  /** The user may open lab orders, so the labs card shows. */
  labsAvailable: boolean
  reload: () => void
  /** Put a just-saved medication first in the list. */
  added: (m: ApiMedication) => void
}

export function usePatientMedical(id: string): MedicalState {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)
  const [extra, setExtra] = React.useState<{ key: string; rows: ApiMedication[] }>({ key: "", rows: [] })
  const key = `${id}|${attempt}`

  React.useEffect(() => {
    const ctl = new AbortController()
    getPatientMedical(id, ctl.signal).then(
      (res) => setGot({ key, status: "ready", res }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setGot({ key, status: e instanceof ApiError && e.status === 403 ? "forbidden" : "error", res: null })
      },
    )
    return () => ctl.abort()
  }, [id, key])

  const current = got?.key === key ? got : null
  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])
  const added = React.useCallback((m: ApiMedication) => setExtra((x) => ({ key, rows: [m, ...(x.key === key ? x.rows : [])] })), [key])

  const data = current?.res ? { ...current.res.data, medications: [...(extra.key === key ? extra.rows : []), ...current.res.data.medications] } : null
  return { status: current ? current.status : "loading", data, canPrescribe: current?.res?.meta.can_prescribe ?? false, labsAvailable: current?.res?.meta.labs_available ?? false, reload, added }
}
