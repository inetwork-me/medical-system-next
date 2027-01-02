"use client"

import * as React from "react"

import {
  addClinicService,
  listClinicServices,
  saveClinicServicePrices,
  setClinicServiceActive,
  type ApiClinicService,
  type NewClinicServiceInput,
} from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import type { Clinic, Payer, Service } from "../data"

/**
 * The services of one clinic on the real session (CLN-08). One GET fills the table (the API pages it; the page asks for 100 at
 * a time and has no pager, a long list is searched), search waits 100 ms and the request before it is dropped, the Active
 * switch is one PATCH, Edit prices one PUT and Add service one POST. In the sample build (the clinic has no `live` part) the
 * hook does nothing and the table reads the Clinics store as before.
 */
export type ServicesSource = {
  /** True when the clinic came from the API. */
  live: boolean
  rows: Service[]
  state: "loading" | "error" | "ready"
  /** A new search is on its way; the old rows stay on screen until it lands. */
  busy: boolean
  /** The search the rows on screen answer; the one just typed may still be on its way. */
  searched: string
  reload: () => void
  /** May add a service, switch it and edit its prices (`clinics.service.edit`). */
  canEdit: boolean
  /** False when the request failed (the switch stays where it was). */
  setActive: (service: Service, on: boolean) => Promise<boolean>
  /** `now` when the new prices are in force, `pending` when they start later, `null` when the request failed. */
  savePrices: (service: Service, prices: Record<Payer, number>, from: string) => Promise<"now" | "pending" | null>
  /** The all-clinics list passes the clinic the service goes to; a clinic's own tab ignores it. */
  add: (input: NewClinicServiceInput, clinicKey?: string) => Promise<boolean>
}

/** Rows asked for in one page. */
const PAGE = 100
/** Debounce of the search box before it asks the API. */
const SEARCH_WAIT = 100

const toService = (a: ApiClinicService): Service => ({
  id: String(a.id),
  name: { en: a.name_en, ar: a.name_ar },
  code: a.code,
  minutes: a.minutes,
  prices: a.prices,
  active: a.active,
  pending: a.pending ? { prices: a.pending.prices, from: a.pending.from } : undefined,
})

const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

export function useLiveServices(clinic: Clinic | undefined, query: string): ServicesSource {
  const live = !!clinic?.live
  const key = clinic?.key ?? ""
  const canEdit = useHolds("clinics.service.edit")

  const [dq, setDq] = React.useState(query)
  React.useEffect(() => {
    if (!live || query === dq) return
    const id = window.setTimeout(() => setDq(query), SEARCH_WAIT)
    return () => window.clearTimeout(id)
  }, [live, query, dq])

  const [attempt, setAttempt] = React.useState(0)
  const request = `${key}|${dq.trim()}|${attempt}`
  const [data, setData] = React.useState<{ request: string; search: string; rows: ApiClinicService[] } | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    listClinicServices(key, dq, PAGE, ctl.signal).then(
      (res) => {
        setFailed(null)
        setData({ request, search: dq.trim(), rows: res.data })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(request)
      }
    )
    return () => ctl.abort()
  }, [live, key, dq, request])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  const rows = React.useMemo(() => (data ? data.rows.map(toService) : []), [data])

  const replace = React.useCallback((row: ApiClinicService) => setData((d) => (d ? { ...d, rows: d.rows.map((r) => (r.id === row.id ? row : r)) } : d)), [])

  const setActive = React.useCallback(
    async (service: Service, on: boolean) => {
      try {
        replace((await setClinicServiceActive(key, Number(service.id), on)).data)
        return true
      } catch {
        return false
      }
    },
    [key, replace]
  )

  const savePrices = React.useCallback(
    async (service: Service, prices: Record<Payer, number>, from: string) => {
      try {
        const row = (await saveClinicServicePrices(key, Number(service.id), prices, from)).data
        replace(row)
        return row.pending ? ("pending" as const) : ("now" as const)
      } catch {
        return null
      }
    },
    [key, replace]
  )

  const add = React.useCallback(
    async (input: NewClinicServiceInput) => {
      try {
        await addClinicService(key, input)
        reload()
        return true
      } catch {
        return false
      }
    },
    [key, reload]
  )

  return {
    live,
    rows,
    state: failed === request ? "error" : data ? "ready" : "loading",
    busy: !!data && data.request !== request && failed !== request,
    searched: data?.search ?? "",
    reload,
    canEdit,
    setActive,
    savePrices,
    add,
  }
}
