"use client"

import { useAuthMode } from "@/components/shell/session"
import { NewInvoicePage } from "./new-invoice"
import { NewInvoicePageLive } from "./new-invoice-live"

/** Billing · New invoice: the real page on the API session, the design's sample page in the sample build. */
export function NewInvoiceRoute() {
  return useAuthMode() === "api" ? <NewInvoicePageLive /> : <NewInvoicePage />
}
