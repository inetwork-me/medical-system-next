"use client"

import * as React from "react"

import { NAV_BADGES } from "@/lib/mock/shell"
import { isModuleEnabled } from "@/lib/modules"
import { useWaitingCount } from "@/modules/home-care/store"

/**
 * Nav counts / dots for the sidebar, rail and bottom nav. Most are the shell's mock figures; Home care's is live (v16.0):
 * the requests waiting to be assigned today, so it drops as the dispatcher assigns them (and shows nothing when 0 or off).
 */
export function useNavBadges(): Partial<Record<keyof typeof NAV_BADGES | string, number>> {
  const waiting = useWaitingCount()
  const on = isModuleEnabled("homeCare")
  return React.useMemo(() => ({ ...NAV_BADGES, homeCare: on && waiting > 0 ? waiting : undefined }), [on, waiting])
}
