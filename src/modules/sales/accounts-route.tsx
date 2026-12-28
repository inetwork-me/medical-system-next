"use client"

import { useAuthMode } from "@/components/shell/session"
import { AccountsTab } from "./accounts"
import { AccountsTabLive } from "./accounts-live"

/** Sales · Business accounts: the companies of the group on the API, the design's sample companies in the sample build. */
export function SalesAccountsRoute() {
  return useAuthMode() === "api" ? <AccountsTabLive /> : <AccountsTab />
}
