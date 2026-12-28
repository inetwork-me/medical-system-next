"use client"

import { useAuthMode } from "@/components/shell/session"
import { LedgerTabLive } from "./ledger-live"
import { LedgerTab } from "./ledger-tab"

/** Treasury · Ledger: the hospital's real ledger on the API session, the design's sample ledger in the sample build. */
export function LedgerRoute() {
  return useAuthMode() === "api" ? <LedgerTabLive /> : <LedgerTab />
}
