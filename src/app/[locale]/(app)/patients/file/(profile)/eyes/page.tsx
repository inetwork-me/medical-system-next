import { setLocaleFrom } from "@/i18n/set-locale"
import { notFound } from "next/navigation"

import { isTabEnabled } from "@/lib/modules"
import { EyesRoute } from "@/modules/patients/specialties/eyes-tab-route"

/** Patients · Patient page · Eyes (a record tab the branch can switch off: patients.eyes). */
export default async function PatientEyesPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  if (!isTabEnabled("patients", "eyes")) notFound()
  return <EyesRoute />
}
