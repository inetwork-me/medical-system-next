"use client"

import { useAuthMode } from "@/components/shell/session"
import { Scanners } from "./scanners"
import { ScannersLive } from "./scanners-live"

/** Imaging · Scanners: on the API for a real sign-in, on the sample day in the sample build. */
export function ScannersRoute() {
  return useAuthMode() === "api" ? <ScannersLive /> : <Scanners />
}
