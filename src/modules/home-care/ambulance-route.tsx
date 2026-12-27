"use client"

import { useAuthMode } from "@/components/shell/session"
import { AmbulanceLive } from "./ambulance-live"
import { AmbulancePage } from "./ambulance-page"

/** Home care · Ambulance: the day of a real ambulance on the API session, the design's sample ambulance in the sample build. */
export function AmbulanceRoute() {
  return useAuthMode() === "api" ? <AmbulanceLive /> : <AmbulancePage />
}
