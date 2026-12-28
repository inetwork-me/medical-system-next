"use client"

import { useAuthMode } from "@/components/shell/session"
import { SalesOrderLive } from "./order-live"
import { OrderPage } from "./orders"

/** Sales · one order: from the API in the branch of the session, the design's sample order in the sample build. */
export function SalesOrderRoute() {
  return useAuthMode() === "api" ? <SalesOrderLive /> : <OrderPage />
}
