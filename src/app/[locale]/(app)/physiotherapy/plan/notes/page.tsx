import { setLocaleFrom } from "@/i18n/set-locale"

import { PlanNotesRoute } from "@/modules/physiotherapy/plan/notes-route"
import { planMetadata } from "../title"

export const generateMetadata = planMetadata

/** Plan of care · Session notes. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PlanNotesRoute />
}
