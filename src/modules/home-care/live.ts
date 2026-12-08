"use client"

import * as React from "react"

import { registerRoute, subscribe, type GpsFix } from "@/lib/integrations/gps"
import { AMBULANCES, HC_NOW } from "./data"
import { gpsOn } from "./rules"

/**
 * The live GPS feed for Home care (one per page load): registers today's routes with the GPS adapter, follows every unit
 * with GPS on, and keeps the demo clock — 10:52 when the page opened, plus the time the feed has run (10 s a tick).
 */

type Live = { fixes: Record<string, GpsFix>; now: number; ticks: number }
let live: Live = { fixes: {}, now: HC_NOW, ticks: 0 }
let started = 0
const listeners = new Set<() => void>()

function start() {
  if (started || typeof window === "undefined") return
  started = Date.now()
  for (const u of AMBULANCES) {
    registerRoute(u.id, u.route ?? [u.home], { speed: u.speed ?? 0, off: !gpsOn(u) })
  }
  for (const u of AMBULANCES) {
    subscribe(u.id, (fix) => {
      const at = fix ? Date.parse(fix.updatedAt) : Date.now()
      const ticks = Math.round((at - started) / 10_000)
      live = { fixes: { ...live.fixes, [u.id]: fix }, now: HC_NOW + Math.max(0, ticks) / 6, ticks: Math.max(live.ticks, ticks) }
      for (const l of listeners) l()
    })
  }
}

function sub(l: () => void) {
  start()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const SERVER: Live = { fixes: {}, now: HC_NOW, ticks: 0 }

/** `{ fixes, now, ticks }`: the latest fix per unit (null = GPS off) and the demo clock in minutes (fractional). */
export function useLive(): Live {
  return React.useSyncExternalStore(
    sub,
    () => live,
    () => SERVER
  )
}
