"use client"

import { useSearchParams } from "next/navigation"

import { useAuthMode } from "@/components/shell/session"
import { NewAppointment } from "./new-appointment"
import { NewAppointmentLive } from "./new-appointment-live"

/**
 * New appointment route: ?patient=MRN&doctor=az&date=2026-11-18 prefill the form (read in the browser). On the real session
 * `doctor` is the doctor's id and the form runs on the API; the sample build keeps the design's mock form.
 */
export function NewAppointmentPage() {
  const sp = useSearchParams()
  const mode = useAuthMode()
  const date = sp.get("date")
  const initial = { patient: sp.get("patient") ?? undefined, doctor: sp.get("doctor") ?? undefined, date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined }
  return mode === "api" ? <NewAppointmentLive initial={initial} /> : <NewAppointment initial={{ ...initial, clinic: sp.get("clinic") ?? undefined }} />
}
