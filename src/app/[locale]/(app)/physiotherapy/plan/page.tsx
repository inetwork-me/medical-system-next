import { setLocaleFrom } from "@/i18n/set-locale"

import { PlanAssessmentRoute } from "@/modules/physiotherapy/plan/assessment-route"
import { planMetadata } from "./title"

export const generateMetadata = planMetadata

/** Plan of care · Assessment. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PlanAssessmentRoute />
}
