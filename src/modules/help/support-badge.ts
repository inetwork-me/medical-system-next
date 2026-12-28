"use client"

import * as React from "react"

import { countOpenSupportRequests, onSessionEnded } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"

/** The number on the "Support requests" tab of a real session: kept for a minute, and set by the list itself when that page is open. */
const KEEP_MS = 60_000
let open = 0
let at = 0
const listeners = new Set<() => void>()

export function setOpenSupportRequests(n: number) {
  open = n
  at = Date.now()
  for (const l of listeners) l()
}
if (typeof window !== "undefined")
  onSessionEnded(() => {
    open = 0
    at = 0
  })

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** `ask` is false where the page brings the number itself, and in the sample build. */
export function useOpenSupportRequests(ask: boolean): number {
  React.useEffect(() => {
    if (!ask || Date.now() - at < KEEP_MS || !(holdsPermission("help.requests.view.own") || holdsPermission("help.requests.view"))) return
    // Taken before the answer, so two pages in a row ask once. A failed read leaves the tab without a number.
    at = Date.now()
    countOpenSupportRequests().then(
      (r) => setOpenSupportRequests(r.data.open),
      () => (at = 0)
    )
  }, [ask])
  return React.useSyncExternalStore(
    subscribe,
    () => open,
    () => 0
  )
}
