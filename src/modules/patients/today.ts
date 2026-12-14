"use client"

import { useAuthMode } from "@/components/shell/session"
import { TODAY } from "./data"

/** The day the birth date picker counts from: the real date on the real session, the design's fixed date in the sample build. */
export function useBirthToday(): string {
  const api = useAuthMode() === "api"
  if (!api) return TODAY
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
