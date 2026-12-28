"use client"

import { useAuthMode } from "@/components/shell/session"
import { PlanPrescriptions } from "./prescriptions"
import { PlanPrescriptionsLive } from "./prescriptions-live"

/** Plan of care · Prescriptions: the real home program on the API session, the design's sample in the sample build. */
export function PlanPrescriptionsRoute() {
  return useAuthMode() === "api" ? <PlanPrescriptionsLive /> : <PlanPrescriptions />
}
