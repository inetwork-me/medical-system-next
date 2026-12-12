"use client"

import * as React from "react"

import { listPatientFiles, type ApiFileGroup, type ApiPatientFileRow, type ApiPatientFiles } from "@/lib/api"

/**
 * The Files tab on the real session (PAT-10): GET /api/patients/{id}/files, one request per chip or page. The chip numbers and
 * the size describe the whole file, so they stay on screen while a chip or a page reloads.
 */
export const FILES_PER_PAGE = 20

type Meta = ApiPatientFiles["meta"]
type Got = { key: string; status: "ready" | "error"; rows: ApiPatientFileRow[]; meta: Meta | null }

export type FilesState = {
  status: "loading" | "error" | "ready"
  rows: ApiPatientFileRow[]
  total: number
  lastPage: number
  counts: Meta["counts"] | null
  bytes: number
  canUpload: boolean
  reload: () => void
}

export function usePatientFiles(id: string, group: ApiFileGroup, page: number): FilesState {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)
  const [base, setBase] = React.useState<{ id: string; counts: Meta["counts"]; bytes: number; canUpload: boolean } | null>(null)
  const key = `${id}|${group}|${page}|${attempt}`

  React.useEffect(() => {
    const ctl = new AbortController()
    listPatientFiles(id, group, page, FILES_PER_PAGE, ctl.signal).then(
      (res) => {
        setBase({ id, counts: res.meta.counts, bytes: res.meta.bytes, canUpload: res.meta.can_upload })
        setGot({ key, status: "ready", rows: res.data, meta: res.meta })
      },
      (e: unknown) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ key, status: "error", rows: [], meta: null })
      },
    )
    return () => ctl.abort()
  }, [id, group, page, key])

  const current = got?.key === key ? got : null
  const own = base?.id === id ? base : null
  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])

  return {
    status: current ? current.status : "loading",
    rows: current?.rows ?? [],
    total: current?.meta?.total ?? 0,
    lastPage: current?.meta?.last_page ?? 1,
    counts: own?.counts ?? null,
    bytes: own?.bytes ?? 0,
    canUpload: own?.canUpload ?? false,
    reload,
  }
}
