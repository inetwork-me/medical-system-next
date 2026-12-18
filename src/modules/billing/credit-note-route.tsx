"use client"

import { useAuthMode } from "@/components/shell/session"
import { CreditNotePage } from "./credit-note"
import { CreditNotePageLive } from "./credit-note-live"

/** Billing · Credit note: the real page on the API session, the design's sample page in the sample build. */
export function CreditNoteRoute() {
  return useAuthMode() === "api" ? <CreditNotePageLive /> : <CreditNotePage />
}
