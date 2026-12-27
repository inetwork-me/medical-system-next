"use client"

import { useAuthMode } from "@/components/shell/session"
import { NewContractPage } from "./new-contract"
import { NewContractLive } from "./new-contract-live"

/** Billing · New contract: the group's templates, people and companies on the API session, the design's samples in the sample build. */
export function NewContractRoute() {
  return useAuthMode() === "api" ? <NewContractLive /> : <NewContractPage />
}
