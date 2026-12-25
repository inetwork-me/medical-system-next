"use client"

import { useHolds } from "./access"
import { returnHref } from "./href"
import { returnFrom } from "./returns-live"

/** The return a Medical records page was opened from (REP-11): its link, or null when there is none or the user may not see returns. */
export function useBackToReturn(from: string | null | undefined): string | null {
  const may = useHolds("reports.return.view")
  const id = returnFrom(from)
  return may && id !== null ? returnHref(String(id)) : null
}
