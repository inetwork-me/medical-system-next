"use client"

import { useAuthMode } from "@/components/shell/session"
import { InvoicesTabLive } from "./invoices-live"
import { InvoicesTab } from "./tabs"

/** Billing · Invoices: the real list on the API session, the design's sample list in the sample build. */
export function InvoicesRoute() {
  return useAuthMode() === "api" ? <InvoicesTabLive /> : <InvoicesTab />
}
