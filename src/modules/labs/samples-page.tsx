"use client"

import { useAuthMode } from "@/components/shell/session"
import { Samples } from "./samples"
import { SamplesLive } from "./samples-live"

/** Lab · Samples: the real page on the API session, the design's sample page in the sample build. */
export function SamplesPage() {
  return useAuthMode() === "api" ? <SamplesLive /> : <Samples />
}
