"use client"

import { useAuthMode } from "@/components/shell/session"
import { InvoicePage } from "./invoice-page"
import { InvoicePageLive } from "./invoice-live"

/** Billing · Invoice: the real page on the API session, the design's sample page in the sample build. */
export function InvoiceRoute() {
  return useAuthMode() === "api" ? <InvoicePageLive /> : <InvoicePage />
}
