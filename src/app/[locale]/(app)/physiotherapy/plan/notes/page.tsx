import { setLocaleFrom } from "@/i18n/set-locale"

import { PlanNotes } from "@/modules/physiotherapy/plan/note"

/** Plan of care · Session notes. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PlanNotes />
}
