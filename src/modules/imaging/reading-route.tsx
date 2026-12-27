"use client"

import { useAuthMode } from "@/components/shell/session"
import { Reading } from "./reading"
import { ReadingLive } from "./reading-live"

/** Imaging · Reading: on the API for a real sign-in, on the sample day in the sample build. */
export function ReadingRoute() {
  return useAuthMode() === "api" ? <ReadingLive /> : <Reading />
}
