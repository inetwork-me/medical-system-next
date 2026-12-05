"use client"

import * as React from "react"

import { ApiError, getDoctorCredentials, onSessionEnded, type DoctorCredentialsTab } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import type { Bi } from "@/lib/mock/bi"
import { useClinics } from "@/modules/clinics/store"
import { cmeOf, daysUntil, privilegesOf, type CredentialType, type Grade } from "../data"
import { scanUrls } from "../renew-dialog"
import { useDoctor } from "../store"

/** One licence or certificate of the tab, from the API or from the sample roster. `days` is negative once expired. */
export type TabCredential = {
  type: CredentialType
  number: string
  issuer: Bi
  expires: string
  days: number
  /** The scan can be opened: the API stores it (live), or it was uploaded this session (sample). */
  hasFile: boolean
  /** Sample build only: the object URL of the scan uploaded this session. */
  fileUrl?: string
}

export type TabView = {
  key: string
  name: Bi
  female: boolean
  grade: Grade
  credentials: TabCredential[]
  cme: { cycle: string; required: number; courses: { name: Bi; hours: number }[] }
  privileges: { name: Bi; status: "approved" | "underReview" }[]
}

export type CredentialTabSource = {
  /** True on the real session. */
  live: boolean
  state: "loading" | "error" | "missing" | "ready"
  view: TabView | null
  reload: () => void
}

const ORDER: CredentialType[] = ["scfhs", "moh", "bls", "pals", "acls", "malpractice"]
const byOrder = (a: { type: CredentialType }, z: { type: CredentialType }) => ORDER.indexOf(a.type) - ORDER.indexOf(z.type)

const viewOf = (t: DoctorCredentialsTab): TabView => ({
  key: String(t.doctor.id),
  name: { en: t.doctor.name_en, ar: t.doctor.name_ar },
  female: t.doctor.female,
  grade: t.doctor.grade,
  credentials: t.credentials.map((c) => ({
    type: c.type,
    number: c.number,
    issuer: { en: c.issuer_en ?? "", ar: c.issuer_ar ?? c.issuer_en ?? "" },
    expires: c.expires,
    days: c.days,
    hasFile: c.has_file,
  })),
  cme: { cycle: String(t.cme.cycle), required: t.cme.required, courses: t.cme.courses.map((c) => ({ name: { en: c.name_en, ar: c.name_ar }, hours: c.hours })) },
  privileges: t.privileges.map((p) => ({ name: { en: p.name_en, ar: p.name_ar }, status: p.status === "approved" ? "approved" : "underReview" })),
})

/**
 * The Credentials tab of one doctor. On the real session one GET fills the licences, the CME cycle and the privileges;
 * in the sample build everything comes from the Doctors store.
 */
export function useDoctorCredentialTab(key: string): CredentialTabSource {
  const live = useAuthMode() === "api"
  const mock = useDoctor(key)
  const clinics = useClinics()
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<TabView | null>(null)
  const [failed, setFailed] = React.useState<"error" | "missing" | null>(null)
  const id = /^\d+$/.test(key) ? Number(key) : null

  React.useEffect(() => {
    if (!live) return
    if (id === null) return
    const ctl = new AbortController()
    getDoctorCredentials(id, ctl.signal)
      .then((r) => {
        setFailed(null)
        setData(viewOf(r.data))
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setFailed(e instanceof ApiError && e.status === 404 ? "missing" : "error")
      })
    const off = onSessionEnded(() => setData(null))
    return () => {
      ctl.abort()
      off()
    }
  }, [live, id, attempt])

  const reload = React.useCallback(() => {
    setFailed(null)
    setAttempt((n) => n + 1)
  }, [])

  const sample = React.useMemo<TabView | null>(() => {
    if (!mock) return null
    const cme = cmeOf(mock)
    const specialty = clinics.find((c) => c.key === mock.clinic)?.specialty ?? { en: "Medicine", ar: "الطب" }
    return {
      key: mock.key,
      name: mock.name,
      female: mock.female,
      grade: mock.grade,
      credentials: [...mock.credentials].sort(byOrder).map((c) => {
        const fileUrl = c.fileName ? scanUrls.get(c.fileName) : undefined
        return { type: c.type, number: c.number, issuer: c.issuer, expires: c.expires, days: daysUntil(c.expires), hasFile: !!fileUrl, fileUrl }
      }),
      cme: { cycle: cme.cycle, required: cme.required, courses: cme.courses },
      privileges: privilegesOf(mock, specialty),
    }
  }, [mock, clinics])

  if (!live) return { live, state: sample ? "ready" : "missing", view: sample, reload }
  if (id === null) return { live, state: "missing", view: null, reload }
  return { live, state: failed ?? (data ? "ready" : "loading"), view: failed ? null : data, reload }
}
