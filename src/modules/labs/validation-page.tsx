"use client"

import { useAuthMode } from "@/components/shell/session"
import { ResultsToValidate } from "./validation"
import { ResultsToValidateLive } from "./validation-live"

/** Lab · Results to validate: the real page on the API session, the design's sample page in the sample build. */
export function ResultsPage() {
  return useAuthMode() === "api" ? <ResultsToValidateLive /> : <ResultsToValidate />
}
