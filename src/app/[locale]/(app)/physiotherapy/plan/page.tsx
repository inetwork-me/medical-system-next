import { setLocaleFrom } from "@/i18n/set-locale"

import { PlanAssessment } from "@/modules/physiotherapy/plan/assessment"

/** Plan of care · Assessment. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PlanAssessment />
}
