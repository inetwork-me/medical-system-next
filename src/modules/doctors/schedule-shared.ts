"use client"

import { useTranslations } from "next-intl"

import type { ApiError, ApiSettingsRefusal } from "@/lib/api"
import { clinicToday } from "@/lib/calendar"

/** The clinic's day as yyyy-mm-dd. */
export const todayIso = () => clinicToday()

const refusalText = (t: ReturnType<typeof useTranslations<"doctors.scheduleTab">>, r: ApiSettingsRefusal) =>
  t.has(`refusal.${r.reason}` as never) ? t(`refusal.${r.reason}` as never, r.params as never) : t("saveFailedText")

/** The wording of a refused write, in the user's language (the API's message is English and is never shown). */
export function useWriteError() {
  const t = useTranslations("doctors.scheduleTab")
  return (e: ApiError): string => {
    if (e.code === "stale_appointment") return t("stale")
    if (e.code === "slot_taken") return t("slotTaken")
    if (e.code === "forbidden") return t("forbidden")
    if (e.code === "settings_refused" && e.refusal) return refusalText(t, e.refusal)
    return t("saveFailedText")
  }
}
