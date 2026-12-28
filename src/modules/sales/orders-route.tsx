"use client"

import { useAuthMode } from "@/components/shell/session"
import { OrdersTab } from "./orders"
import { SalesOrdersLive } from "./orders-live"

/** Sales · Orders: the orders of the branch of the session on the API, the design's sample orders in the sample build. */
export function SalesOrdersRoute() {
  return useAuthMode() === "api" ? <SalesOrdersLive /> : <OrdersTab />
}
