import { setLocaleFrom } from "@/i18n/set-locale"
import { FilesRoute } from "@/modules/patients/profile/route"

/** Patients · Patient page · Files. */
export default async function PatientFilesPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <FilesRoute />
}
