"use client"

import * as React from "react"

import { getOpenStockOrders } from "@/lib/api"
import { readSignedIn } from "@/lib/permissions"

/** The number on the Purchasing tab, kept for a minute and for one sign-in, so moving between the Stock tabs does not ask each time. */
const KEEP_MS = 60_000
let kept: { session: string; at: number; open: number } | null = null
const listeners = new Set<() => void>()

const session = () => readSignedIn()?.at ?? ""
const read = () => (kept && kept.session === session() ? kept.open : undefined)
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** The Purchasing page knows the number from its own list. */
export function keepOpenOrders(open: number) {
  kept = { session: session(), at: Date.now(), open }
  for (const l of listeners) l()
}

/** Reads the number again after an order was sent from another tab or page. A failure keeps the old number. */
export function refreshOpenOrders() {
  getOpenStockOrders().then(
    (res) => keepOpenOrders(res.data.open),
    () => {}
  )
}

/** Asks only when `ask` is set and the kept number is old. Undefined while it is not known: the tab then shows no number. */
export function useOpenOrders(ask: boolean): number | undefined {
  const open = React.useSyncExternalStore(subscribe, read, () => undefined)
  React.useEffect(() => {
    if (!ask || (read() !== undefined && kept && Date.now() - kept.at < KEEP_MS)) return
    const c = new AbortController()
    getOpenStockOrders(c.signal).then(
      (res) => {
        if (!c.signal.aborted) keepOpenOrders(res.data.open)
      },
      () => {} // A tab without its number is still usable.
    )
    return () => c.abort()
  }, [ask])
  return open
}
