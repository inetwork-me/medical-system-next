import { setLocaleFrom } from "@/i18n/set-locale"

import { PlanFood } from "@/modules/physiotherapy/plan/food"

/** Plan of care · Food plan. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PlanFood />
}
