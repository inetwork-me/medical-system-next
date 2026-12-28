import { setLocaleFrom } from "@/i18n/set-locale"

import { SampleTab } from "@/modules/physiotherapy/plan/frame-route"
import { PlanNotes } from "@/modules/physiotherapy/plan/note"

/** Plan of care · Session notes. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <SampleTab>
      <PlanNotes />
    </SampleTab>
  )
}
