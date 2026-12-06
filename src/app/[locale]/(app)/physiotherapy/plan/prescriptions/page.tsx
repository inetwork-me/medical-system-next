import { setLocaleFrom } from "@/i18n/set-locale"

import { PlanPrescriptions } from "@/modules/physiotherapy/plan/prescriptions"

/** Plan of care · Prescriptions. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PlanPrescriptions />
}
