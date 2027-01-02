"use client"

import { useAuthMode } from "@/components/shell/session"
import { clinicToday } from "@/lib/calendar"
import { TODAY } from "./data"

/** The day the birth date picker counts from: the clinic's day on the real session, the design's fixed date in the sample build. */
export function useBirthToday(): string {
  const api = useAuthMode() === "api"
  return api ? clinicToday() : TODAY
}
