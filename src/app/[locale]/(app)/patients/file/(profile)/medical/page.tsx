import { setLocaleFrom } from "@/i18n/set-locale"
import { MedicalRoute } from "@/modules/patients/profile/route"

/** Patients · Patient page · Medical. */
export default async function PatientMedicalPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <MedicalRoute />
}
