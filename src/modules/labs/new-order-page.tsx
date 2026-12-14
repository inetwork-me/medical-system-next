"use client"

import { useAuthMode } from "@/components/shell/session"
import { NewLabOrder } from "./new-order"
import { NewLabOrderLive } from "./new-order-live"

/** Lab · New lab order: the real form on the API session, the design's sample form in the sample build. */
export function NewLabOrderPage() {
  return useAuthMode() === "api" ? <NewLabOrderLive /> : <NewLabOrder />
}
