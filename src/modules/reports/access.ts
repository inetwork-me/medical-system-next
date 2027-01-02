"use client"

import * as React from "react"

import { useAuthMode } from "@/components/shell/session"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { repCan, reportsTabsFor, repTabs, type RepAction } from "./roles"
import { useRepRole } from "./store"

/**
 * What the signed-in user may open and do in Reports. On the real session (REP-01) it follows the API's named permissions:
 * `reports.dashboard.view` opens the page, `reports.operations.view` the Operations, Clinical and Doctors areas,
 * `reports.finance.view` the Finance area, `reports.report.create` New report, `reports.report.export` Export and
 * `reports.return.view` the Official returns tab, `reports.report.view` the Library tab, `reports.schedule.view` the Schedules tab and
 * `reports.schedule.create` Schedule, New schedule, Edit, Fix and Send now. The API is the control; this only hides what would be refused. In the sample build
 * the demo role and the permission matrix decide, as before.
 */
export const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

export type RepAccess = { live: boolean; tabs: string[]; can: (action: RepAction) => boolean }

export function useRepAccess(): RepAccess {
  const live = useAuthMode() === "api"
  const role = useRepRole()
  const held = React.useSyncExternalStore(
    subscribeSignedIn,
    () => reportsTabsFor(holdsPermission).join(","),
    () => ""
  )
  const create = useHolds("reports.report.create")
  const exp = useHolds("reports.report.export")
  const returns = useHolds("reports.return.view")
  const schedule = useHolds("reports.schedule.create")

  return React.useMemo<RepAccess>(() => {
    if (!live) return { live, tabs: repTabs(role), can: (a) => repCan(role, a) }
    return {
      live,
      tabs: held ? held.split(",") : [],
      can: (a) => (a === "build" ? create : a === "export" ? exp : a === "returns" ? returns : a === "schedule" ? schedule : repCan(role, a)),
    }
  }, [live, role, held, create, exp, returns, schedule])
}
