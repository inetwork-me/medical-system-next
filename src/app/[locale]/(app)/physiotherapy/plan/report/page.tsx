import { setLocaleFrom } from "@/i18n/set-locale"

import { PlanReportRoute } from "@/modules/physiotherapy/plan/report-route"
import { planMetadata } from "../title"

export const generateMetadata = planMetadata

/** Plan of care · Progress report. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PlanReportRoute />
}
