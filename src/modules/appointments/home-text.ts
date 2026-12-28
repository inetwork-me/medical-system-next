"use client"

import { useTranslations } from "next-intl"

import { ApiError } from "@/lib/api"
import { useHcLive } from "@/modules/home-care/live-text"

/** "Home visit · Al Malqa" under a home visit; undefined for the others. */
export function useHomeSub() {
  const t = useTranslations("appointments.home")
  return (a: { home: { district: string } | null }) => (a.home ? t("sub", { district: a.home.district }) : undefined)
}

/** What a refused step or change of a home visit says; null for an error the user can only try again. */
export function useHomeRefusal() {
  const t = useTranslations("appointments.home")
  const te = useTranslations("appointments.ov.errors")
  const { t: hc, tl, refusal } = useHcLive()
  return (e: unknown): string | null => {
    if (!(e instanceof ApiError)) return null
    if (e.reason === "home_travel") return t("buffer")
    if (e.reason === "home_not_today") return tl("req.refused.notToday")
    if (e.reason === "home_at_patient" || e.reason === "home_visit") return te("status")
    // A nurse or therapist has no ambulance: the visit they are on ends first.
    if (e.reason === "homecare_visit_runs") return hc("flows.visit.steps.finish.title")
    return refusal(e)
  }
}
