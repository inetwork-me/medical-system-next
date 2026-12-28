"use client"

import { useAuthMode } from "@/components/shell/session"
import { PlanFrame } from "./frame"
import { PlanFrameLive, PlanTabOff } from "./frame-live"

/** The frame of the five plan tabs: the real plan on the API session, the design's sample plan in the sample build. */
export function PlanFrameRoute({ children }: { children: React.ReactNode }) {
  return useAuthMode() === "api" ? <PlanFrameLive>{children}</PlanFrameLive> : <PlanFrame>{children}</PlanFrame>
}

/** A tab that is not on the API yet: the real plan above it, never the sample tab. */
export function SampleTab({ children }: { children: React.ReactNode }) {
  return useAuthMode() === "api" ? <PlanTabOff /> : children
}
