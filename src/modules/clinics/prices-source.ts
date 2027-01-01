"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import {
  addClinicService,
  exportPriceList,
  listClinics,
  listPriceList,
  saveClinicServicePrices,
  setClinicServiceActive,
  type ApiClinicService,
  type ApiPriceListRow,
  type NewClinicServiceInput,
} from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { saveBlob, stamp } from "@/lib/export/files"
import type { Bi } from "@/lib/mock/bi"
import { blankClinic, hasOtherStepLeft, type Clinic, type Payer, type Service } from "./data"
import type { ServicesSource } from "./clinic/services-source"

/**
 * The price list of all clinics on the real session (CLN-09). One GET fills the table (the API pages it; like the clinic's own
 * Services tab the page asks for 100 rows at a time and has no pager, so a long list is searched), the clinic filter and the
 * search are made on the server (search waits 100 ms, the request before it is dropped), and the clinic filter lists every clinic
 * of the branch, also one still being set up (D79). The Active switch, Edit prices and Add service call the clinic's own routes
 * (CLN-08) with the clinic of the row. Export price list asks the API for the file of the current filters. In the sample build
 * the hook does nothing and the table reads the Clinics store.
 */
export type ClinicOption = {
  key: string
  name: Bi
  /** Its set-up checklist has a step left besides the services, so a service added to it can't be booked yet (D571). */
  settingUp: boolean
}
export type PriceEntry = { clinic: Clinic; s: Service }

export type AllServicesSource = ServicesSource & {
  entries: PriceEntry[]
  /** Every clinic of the branch, for the Clinic filter and the Add service dialog. `null` until it has landed. */
  options: ClinicOption[] | null
}

const PAGE = 100
const SEARCH_WAIT = 100

const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

const toService = (a: ApiPriceListRow): Service => ({
  id: String(a.id),
  name: { en: a.name_en, ar: a.name_ar },
  code: a.code,
  minutes: a.minutes,
  prices: a.prices,
  active: a.active,
  pending: a.pending ? { prices: a.pending.prices, from: a.pending.from } : undefined,
})

const toClinic = (a: ApiPriceListRow["clinic"]): Clinic => blankClinic(String(a.id), { name: { en: a.name_en, ar: a.name_ar }, short: { en: a.name_en, ar: a.name_ar } })

export function useLiveAllServices(enabled: boolean, only: string, query: string): AllServicesSource {
  const canEdit = useHolds("clinics.service.edit")
  const clinic = only === "all" ? null : only

  const [dq, setDq] = React.useState(query)
  React.useEffect(() => {
    if (!enabled || query === dq) return
    const id = window.setTimeout(() => setDq(query), SEARCH_WAIT)
    return () => window.clearTimeout(id)
  }, [enabled, query, dq])

  const [attempt, setAttempt] = React.useState(0)
  const request = `${clinic ?? ""}|${dq.trim()}|${attempt}`
  const [data, setData] = React.useState<{ request: string; search: string; rows: ApiPriceListRow[] } | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    listPriceList({ clinic, search: dq }, PAGE, ctl.signal).then(
      (res) => {
        setFailed(null)
        setData({ request, search: dq.trim(), rows: res.data })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(request)
      }
    )
    return () => ctl.abort()
  }, [enabled, clinic, dq, request])

  // The Clinic filter: every clinic of the branch (one read, not paged on the screen; the API allows 100).
  const [options, setOptions] = React.useState<ClinicOption[] | null>(null)
  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    listClinics({ search: "", status: null, perPage: 100 }, ctl.signal).then(
      (res) => setOptions(res.data.map((c) => ({ key: String(c.id), name: { en: c.name_en, ar: c.name_ar }, settingUp: hasOtherStepLeft(c.is_new, c.checklist) }))),
      () => undefined
    )
    return () => ctl.abort()
  }, [enabled])

  const reload = React.useCallback(() => {
    setFailed(null)
    setAttempt((n) => n + 1)
  }, [])
  const entries = React.useMemo<PriceEntry[]>(() => (data ? data.rows.map((r) => ({ clinic: toClinic(r.clinic), s: toService(r) })) : []), [data])
  const clinicOf = React.useMemo(() => new Map(entries.map((e) => [e.s.id, e.clinic.key])), [entries])
  const rows = React.useMemo(() => entries.map((e) => e.s), [entries])

  const replace = React.useCallback(
    (row: ApiClinicService) =>
      setData((d) => (d ? { ...d, rows: d.rows.map((r) => (r.id === row.id ? { ...r, ...row } : r)) } : d)),
    []
  )

  const setActive = React.useCallback(
    async (service: Service, on: boolean) => {
      const key = clinicOf.get(service.id)
      if (!key) return false
      try {
        replace((await setClinicServiceActive(key, Number(service.id), on)).data)
        return true
      } catch {
        return false
      }
    },
    [clinicOf, replace]
  )

  const savePrices = React.useCallback(
    async (service: Service, prices: Record<Payer, number>, from: string) => {
      const key = clinicOf.get(service.id)
      if (!key) return null
      try {
        const row = (await saveClinicServicePrices(key, Number(service.id), prices, from)).data
        replace(row)
        return row.pending ? ("pending" as const) : ("now" as const)
      } catch {
        return null
      }
    },
    [clinicOf, replace]
  )

  const add = React.useCallback(
    async (input: NewClinicServiceInput, clinicKey?: string) => {
      if (!clinicKey) return false
      try {
        await addClinicService(clinicKey, input)
        reload()
        return true
      } catch {
        return false
      }
    },
    [reload]
  )

  return {
    live: enabled,
    rows,
    entries,
    options,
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

/**
 * The Export price list button on the real session: it needs `clinics.export` (or `.own`) and the API makes the file for the
 * page's current clinic and search, in the page's language (D33). In the sample build the page makes it from the sample list.
 */
export function usePriceExport(enabled: boolean, only: string, query: string): { live: boolean; canExport: boolean; exportXlsx: () => Promise<boolean> } {
  const locale = useLocale()
  const exp = useHolds("clinics.export")
  const expOwn = useHolds("clinics.export.own")
  const clinic = only === "all" ? null : only
  const exportXlsx = React.useCallback(async () => {
    try {
      const blob = await exportPriceList({ clinic, search: query }, locale === "ar" ? "ar" : "en")
      saveBlob(blob, `price-list-${stamp()}.xlsx`)
      return true
    } catch {
      return false
    }
  }, [clinic, query, locale])
  return { live: enabled, canExport: exp || expOwn, exportXlsx }
}
