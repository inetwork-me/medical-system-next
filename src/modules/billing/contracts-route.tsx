"use client"

import { useAuthMode } from "@/components/shell/session"
import { ContractsTabLive } from "./contracts-live"
import { ContractsTab } from "./tabs"

/** Billing · Contracts: the group's real contracts on the API session, the design's sample contracts in the sample build. */
export function ContractsRoute() {
  return useAuthMode() === "api" ? <ContractsTabLive /> : <ContractsTab />
}
