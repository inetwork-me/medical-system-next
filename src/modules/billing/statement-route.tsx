"use client"

import { useAuthMode } from "@/components/shell/session"
import { StatementPage } from "./statement"
import { StatementPageLive } from "./statement-live"

/** Billing · Patient statement: the real page on the API session, the design's sample page in the sample build. */
export function StatementRoute() {
  return useAuthMode() === "api" ? <StatementPageLive /> : <StatementPage />
}
