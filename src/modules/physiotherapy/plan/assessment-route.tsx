"use client"

import { useAuthMode } from "@/components/shell/session"
import { PlanAssessment } from "./assessment"
import { PlanAssessmentLive } from "./assessment-live"

/** Plan of care · Assessment & progress: real measures on the API session, the design's sample in the sample build. */
export function PlanAssessmentRoute() {
  return useAuthMode() === "api" ? <PlanAssessmentLive /> : <PlanAssessment />
}
