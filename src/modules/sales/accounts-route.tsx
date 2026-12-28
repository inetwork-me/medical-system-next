"use client"

import { useAuthMode } from "@/components/shell/session"
import { AccountPageLive } from "./account-live"
import { AccountPage, AccountsTab } from "./accounts"
import { AccountsTabLive } from "./accounts-live"

/** Sales · Business accounts: the companies of the group on the API, the design's sample companies in the sample build. */
export function SalesAccountsRoute() {
  return useAuthMode() === "api" ? <AccountsTabLive /> : <AccountsTab />
}

/** Sales · one business account (`?id=`): from the API on a real session, the design's sample company in the sample build. */
export function SalesAccountRoute() {
  return useAuthMode() === "api" ? <AccountPageLive /> : <AccountPage />
}
