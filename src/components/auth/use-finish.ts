"use client"

import { useLocale } from "next-intl"

import { safeNext } from "@/lib/safe-next"
import { resetTours } from "@/components/tour/tour"

/**
 * After a real sign-in: a full page load of `next`, or of the start page saved in My account, in the current language. The cookie is already set; a
 * full load drops every in-memory sign-in step (temp tokens) and any stale client cache of a protected page.
 */
export function useFinishSignIn(next?: string) {
  const locale = useLocale()
  return () => {
    // A new sign-in shows the page tours again.
    resetTours()
    const go = (path: string) => window.location.replace(`/${locale}${path}`)
    const asked = safeNext(next)
    if (asked) return go(asked)
    // The rules load only now, so the sign-in page stays light. Any failure: Dashboard.
    void import("./landing").then((m) => m.landingPath()).then(go, () => go("/dashboard"))
  }
}
