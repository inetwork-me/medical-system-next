"use client"

import { useAuthMode } from "@/components/shell/session"
import { VouchersTab } from "./vouchers"
import { VouchersTabLive } from "./vouchers-live"

/** Treasury · Vouchers: the branch's real vouchers on the API session, the design's sample vouchers in the sample build. */
export function VouchersRoute() {
  return useAuthMode() === "api" ? <VouchersTabLive /> : <VouchersTab />
}
