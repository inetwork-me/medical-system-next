"use client"

import { useAuthMode } from "@/components/shell/session"
import { FoodPlans } from "./food-plans"
import { FoodPlansLive } from "./food-plans-live"

/** Physiotherapy · Food plans: the group's real templates on the API session, the design's sample templates in the sample build. */
export function FoodPlansRoute() {
  return useAuthMode() === "api" ? <FoodPlansLive /> : <FoodPlans />
}
