import { setLocaleFrom } from "@/i18n/set-locale"
import { ActivityRoute } from "@/modules/patients/profile/route"

/** Patients · Patient page · Activity. */
export default async function PatientActivityPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <ActivityRoute />
}
