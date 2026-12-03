"use client"

import * as React from "react"

import {
  getCredentialTiles,
  listCredentials,
  onSessionEnded,
  type ApiCredentialRow,
  type ApiCredentialTiles,
} from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import type { Bi } from "@/lib/mock/bi"
import { RENEWAL_WINDOW, credBucket, credStatus, daysUntil, type CredBucket, type CredentialType } from "./data"
import { useDoctors } from "./store"

/** One row of the board, from the API or from the sample roster. `doctor` is the id the Renew and Remind calls use. */
export type BoardRow = {
  doctor: string
  initials: string
  name: Bi
  type: CredentialType
  number: string
  expires: string
  days: number
}

export type BoardTiles = { counts: Record<CredBucket, number>; blocked: number; doctors: number }

export type CredentialsBoardSource = {
  /** True on the real session. */
  live: boolean
  rows: BoardRow[]
  tiles: BoardTiles | null
  state: "loading" | "error" | "ready"
  /** Read the tiles and the board again (after a renewal). */
  reload: () => void
}

/** The board is read in pages of 100 until it is complete (a branch has few rows due; the server still pages). */
const PAGE = 100

const rowOf = (r: ApiCredentialRow): BoardRow => ({
  doctor: String(r.doctor_id),
  initials: r.initials,
  name: { en: r.name_en, ar: r.name_ar },
  type: r.type,
  number: r.number,
  expires: r.expires,
  days: r.days,
})

const tilesOf = (t: ApiCredentialTiles): BoardTiles => ({
  counts: { expired: t.expired, d30: t.d30, d60: t.d60, valid: t.valid },
  blocked: t.blocked_doctors,
  doctors: t.doctors,
})

const useHolds = (names: string[]) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => names.some((n) => holdsPermission(n)),
    () => false
  )

/** Renew and Remind need doctors edit; Export needs doctors export (the API checks them too). */
export function useCredentialRights(): { canRenew: boolean; canExport: boolean } {
  const live = useAuthMode() === "api"
  const edit = useHolds(["doctors.edit", "doctors.edit.own"])
  const exp = useHolds(["doctors.export", "doctors.export.own"])
  // The sample build has no real session: nothing is hidden there.
  return { canRenew: !live || edit, canExport: !live || exp }
}

/**
 * The credentials board. On the real session two GETs fill the four tiles and the "Renewals due" rows (sorted by expiry, read in
 * pages of 100); in the sample build both come from the Doctors store.
 */
export function useCredentialsBoard(): CredentialsBoardSource {
  const live = useAuthMode() === "api"
  const mockDoctors = useDoctors()
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<{ rows: BoardRow[]; tiles: BoardTiles } | null>(null)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    const run = async () => {
      const [tiles, first] = await Promise.all([getCredentialTiles(ctl.signal), listCredentials(1, PAGE, ctl.signal)])
      let rows = first.data
      for (let page = 2; page <= first.meta.last_page; page++) rows = rows.concat((await listCredentials(page, PAGE, ctl.signal)).data)
      setFailed(false)
      setData({ rows: rows.map(rowOf), tiles: tilesOf(tiles.data) })
    }
    run().catch((e) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(true)
    })
    const off = onSessionEnded(() => setData(null))
    return () => {
      ctl.abort()
      off()
    }
  }, [live, attempt])

  const reload = React.useCallback(() => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }, [])

  const mock = React.useMemo(() => {
    const doctors = mockDoctors.filter((d) => d.active)
    const all = doctors.flatMap((d) => d.credentials.map((c) => ({ d, c })))
    const count = (k: CredBucket) => all.filter((r) => credBucket(r.c) === k).length
    const rows: BoardRow[] = all
      .filter((r) => daysUntil(r.c.expires) <= RENEWAL_WINDOW)
      .sort((a, z) => a.c.expires.localeCompare(z.c.expires))
      .map((r) => ({ doctor: r.d.key, initials: r.d.initials, name: r.d.name, type: r.c.type, number: r.c.number, expires: r.c.expires, days: daysUntil(r.c.expires) }))
    const blocked = new Set(all.filter((r) => credBucket(r.c) === "expired").map((r) => r.d.key)).size
    const tiles: BoardTiles = { counts: { expired: count("expired"), d30: count("d30"), d60: count("d60"), valid: count("valid") }, blocked, doctors: doctors.length }
    return { rows, tiles }
  }, [mockDoctors])

  if (!live) return { live, rows: mock.rows, tiles: mock.tiles, state: "ready", reload }
  return { live, rows: data?.rows ?? [], tiles: data?.tiles ?? null, state: failed ? "error" : data ? "ready" : "loading", reload }
}

/** Status of a row for the badge: expired, due (up to 45 days), soon (up to 60) or valid. */
export const rowStatus = (days: number): ReturnType<typeof credStatus> => (days < 0 ? "expired" : days <= 45 ? "due" : days <= 60 ? "soon" : "valid")
