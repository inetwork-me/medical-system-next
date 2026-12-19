import { setLocaleFrom } from "@/i18n/set-locale"
import { PaymentsRoute } from "@/modules/patients/profile/route"

/** Patients · Patient page · Payments. */
export default async function PatientPaymentsPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PaymentsRoute />
}
