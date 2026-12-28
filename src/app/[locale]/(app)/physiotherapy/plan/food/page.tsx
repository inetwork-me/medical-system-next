import { setLocaleFrom } from "@/i18n/set-locale"

import { PlanFoodRoute } from "@/modules/physiotherapy/plan/food-route"

/** Plan of care · Food plan. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PlanFoodRoute />
}
