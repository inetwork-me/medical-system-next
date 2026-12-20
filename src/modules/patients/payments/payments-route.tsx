"use client"

import { useAuthMode } from "@/components/shell/session"
import { PaymentsLive } from "./payments-live"
import { PaymentsKpis, TransactionsCard } from "./payments-tab"

/** Patients · Payments: the real page on the API session, the design's sample page in the sample build. */
export function PaymentsRoute() {
  if (useAuthMode() === "api") return <PaymentsLive />
  return (
    <>
      <PaymentsKpis />
      <TransactionsCard />
    </>
  )
}
