"use client"

import { useAuthMode } from "@/components/shell/session"
import { NewPlan } from "./new-plan"
import { NewPlanLive } from "./new-plan-live"

/** Physiotherapy · New plan of care: the branch's real patients, treatments and therapists on the API session, the design's sample form in the sample build. */
export function NewPlanRoute() {
  return useAuthMode() === "api" ? <NewPlanLive /> : <NewPlan />
}
