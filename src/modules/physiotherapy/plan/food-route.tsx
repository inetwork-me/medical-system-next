"use client"

import { useAuthMode } from "@/components/shell/session"
import { PlanFood } from "./food"
import { PlanFoodLive } from "./food-live"

/** Plan of care · Food plan: the real food plan on the API session, the design's sample in the sample build. */
export function PlanFoodRoute() {
  return useAuthMode() === "api" ? <PlanFoodLive /> : <PlanFood />
}
