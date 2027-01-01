"use client"

import * as React from "react"

import { ApiError, getClinic, getClinicOverview, type ApiClinicOverview, type ApiClinicPage } from "@/lib/api"
import { ICON_NAMES, type IconName } from "@/components/ds/icon"
import { useAuthMode } from "@/components/shell/session"
import { blankClinic, type Clinic, type TileTone } from "../data"
import { useClinic } from "../store"

/**
 * The clinic of the clinic page (CLN-03). On the real session (`api`) the page reads GET /api/clinics/{id} first and draws the
 * tabs when it lands; the cards read GET /api/clinics/{id}/overview. In the sample build (`mock`) the clinic comes from the
 * Clinics store as before and nothing is requested.
 */
export type PageState = "loading" | "notfound" | "error" | "ready"

const TONES: TileTone[] = ["info", "accent", "success", "destructive", "warning", "muted"]
const toIcon = (v: string): IconName => ((ICON_NAMES as string[]).includes(v) ? (v as IconName) : "hospital")
const toTone = (v: string): TileTone => ((TONES as string[]).includes(v) ? (v as TileTone) : "info")

/** The API clinic as the clinic page's `Clinic` shape. What the API has no source for yet stays empty (D49 covers it on the cards). */
export function fromApi(a: ApiClinicPage): Clinic {
  const note = a.pause_note ? { en: a.pause_note, ar: a.pause_note } : undefined
  // A Home care clinic: its Nabdi specialty is Home healthcare. It lists today's visits, its people are staff, and it has no rooms.
  const homecare = a.specialty?.code === "HHC"
  const clinic = blankClinic(String(a.id), {
    name: { en: a.name_en, ar: a.name_ar },
    short: { en: a.name_en, ar: a.name_ar },
    specialty: a.specialty ? { en: a.specialty.name_en, ar: a.specialty.name_ar } : { en: "", ar: "" },
    specialtyCode: a.specialty?.code ?? null,
    icon: toIcon(a.icon),
    tone: toTone(a.tone),
    floor: a.floor ?? 0,
    wing: a.wing ?? "",
    ext: a.ext ?? "",
    branch: { en: a.branch.name_en, ar: a.branch.name_ar },
    ages: a.ages_from !== null && a.ages_to !== null ? [a.ages_from, a.ages_to] : null,
    status: a.status,
    pausedFrom: a.paused_from ?? undefined,
    pausedUntil: a.paused_until ?? undefined,
    pauseNote: note,
    closesAt: a.closes_at ?? "",
    openNow: a.open_now,
    doctorCount: a.doctors,
    roomCount: a.rooms ?? 0,
    isNew: a.is_new,
    live: { checklist: a.checklist, doctors: a.doctors, rooms: a.rooms, headId: a.head?.id ?? null, pickedHeadId: a.head?.id ?? a.next_head?.id ?? null, floor: a.floor, wing: a.wing, homeOff: a.home_visits_off },
    kind: homecare ? "homecare" : "clinic",
    hasRooms: !homecare,
    visitTypes: homecare ? ["home"] : ["inPerson", "telehealth", ...(a.offers_home_visits ? (["home"] as const) : [])],
    whatsapp: a.whatsapp ?? "",
    specialtyTools: { eyes: a.eyes_tool, dental: a.dental_tool },
  })
  return { ...clinic, rules: { ...clinic.rules, online: a.online_booking, walkIns: a.walk_ins } }
}

/** A clinic id is a number on the real session; anything else is not a clinic. */
const isId = (key: string) => /^\d{1,12}$/.test(key)

export function useClinicPage(key: string): { state: PageState; clinic: Clinic | undefined; live: boolean; reload: () => void } {
  const live = useAuthMode() === "api"
  const sample = useClinic(key)
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ key: string; attempt: number; state: "ready" | "notfound" | "error"; clinic?: Clinic } | null>(null)

  React.useEffect(() => {
    if (!live || !isId(key)) return
    const ctl = new AbortController()
    getClinic(key, ctl.signal).then(
      (res) => setGot({ key, attempt, state: "ready", clinic: fromApi(res.data) }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setGot({ key, attempt, state: e instanceof ApiError && e.status === 404 ? "notfound" : "error" })
      }
    )
    return () => ctl.abort()
  }, [live, key, attempt])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])

  if (!live) return { state: sample ? "ready" : "notfound", clinic: sample, live, reload }
  if (!isId(key)) return { state: "notfound", clinic: undefined, live, reload }
  if (!got || got.key !== key || got.attempt !== attempt) return { state: "loading", clinic: undefined, live, reload }
  return { state: got.state, clinic: got.clinic, live, reload }
}

/** The Overview cards on the real session: one request, one answer. `null` data while it is on its way or after it failed. */
export function useClinicOverview(key: string, enabled: boolean): { state: "loading" | "error" | "ready"; data: ApiClinicOverview | null; reload: () => void } {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ key: string; attempt: number; data: ApiClinicOverview | null } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    getClinicOverview(key, ctl.signal).then(
      (res) => setGot({ key, attempt, data: res.data }),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ key, attempt, data: null })
      }
    )
    return () => ctl.abort()
  }, [enabled, key, attempt])

  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])

  if (!got || got.key !== key || got.attempt !== attempt) return { state: "loading", data: null, reload }
  return got.data ? { state: "ready", data: got.data, reload } : { state: "error", data: null, reload }
}
