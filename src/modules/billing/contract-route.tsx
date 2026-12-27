"use client"

import { useAuthMode } from "@/components/shell/session"
import { ContractPageLive } from "./contract-live"
import { ContractPage } from "./contract-page"

/** Billing · Contract: the group's real contract on the API session, the design's sample contract in the sample build. */
export function ContractRoute() {
  return useAuthMode() === "api" ? <ContractPageLive /> : <ContractPage />
}
