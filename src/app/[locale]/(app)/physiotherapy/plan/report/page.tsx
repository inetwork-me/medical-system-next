import { setLocaleFrom } from "@/i18n/set-locale"

import { SampleTab } from "@/modules/physiotherapy/plan/frame-route"
import { PlanReport } from "@/modules/physiotherapy/plan/report"

/** Plan of care · Progress report. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <SampleTab>
      <PlanReport />
    </SampleTab>
  )
}
