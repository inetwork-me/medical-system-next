import { setLocaleFrom } from "@/i18n/set-locale"

import { PlanPrescriptionsRoute } from "@/modules/physiotherapy/plan/prescriptions-route"

/** Plan of care · Prescriptions. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PlanPrescriptionsRoute />
}
