import { setLocaleFrom } from "@/i18n/set-locale"
import { OverviewRoute } from "@/modules/patients/profile/route"

/** Patients · Patient page (Overview). */
export default async function PatientOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <OverviewRoute />
}
