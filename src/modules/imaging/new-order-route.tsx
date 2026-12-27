"use client"

import { useAuthMode } from "@/components/shell/session"
import { NewScanOrder } from "./new-order"
import { NewScanOrderLive } from "./new-order-live"

/** Imaging · New scan order: the real form on the API session, the design's sample form in the sample build. */
export function NewScanOrderRoute() {
  return useAuthMode() === "api" ? <NewScanOrderLive /> : <NewScanOrder />
}
