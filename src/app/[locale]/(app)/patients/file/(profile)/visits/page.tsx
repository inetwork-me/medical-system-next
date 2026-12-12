import { setLocaleFrom } from "@/i18n/set-locale"
import { VisitsRoute } from "@/modules/patients/profile/route"

/** Patients · Patient page · Visits. */
export default async function PatientVisitsPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <VisitsRoute />
}
