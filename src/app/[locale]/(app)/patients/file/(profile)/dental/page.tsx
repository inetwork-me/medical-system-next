import { setLocaleFrom } from "@/i18n/set-locale"
import { notFound } from "next/navigation"

import { isTabEnabled } from "@/lib/modules"
import { DentalRoute } from "@/modules/patients/specialties/dental-tab-route"

/** Patients · Patient page · Dental (a record tab the branch can switch off: patients.dental). */
export default async function PatientDentalPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  if (!isTabEnabled("patients", "dental")) notFound()
  return <DentalRoute />
}
