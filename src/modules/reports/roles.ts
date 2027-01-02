import { can, type PermAction } from "@/lib/permissions"

/**
 * Reports permissions (brief §4):
 * - managers see their area dashboards (Operations, Clinical, Doctors);
 * - finance sees Finance;
 * - the medical director signs off official returns (and sees every area);
 * - report owners edit their reports; anyone with Reports can build their own private reports.
 * "lead" is the demo role: every permission (switchable in the dev stories).
 */
export type RepRole = "manager" | "finance" | "director" | "lead"

export const REP_ROLES: RepRole[] = ["lead", "manager", "finance", "director"]

export type RepAction = "build" | "schedule" | "export" | "share" | "returns" | "signOff"

const MATRIX: Record<Exclude<RepRole, "lead">, RepAction[]> = {
  manager: ["build", "schedule", "export", "share"],
  finance: ["build", "schedule", "export", "share", "returns"],
  director: ["build", "schedule", "export", "share", "returns", "signOff"],
}

/** The permission-matrix action each reports action needs (Settings › Roles and access); the module role narrows it further. */
const PERM: Record<RepAction, PermAction> = {
  build: "create",
  schedule: "create",
  returns: "approve",
  signOff: "approve",
  export: "export",
  share: "export",
}

export function repCan(role: RepRole, action: RepAction): boolean {
  if (!can("reports", PERM[action])) return false
  if (role === "lead") return true
  return MATRIX[role].includes(action)
}

/** Which module tabs a role sees (branch-hidden tabs stay hidden on top of this). */
export function repTabs(role: RepRole): string[] {
  switch (role) {
    case "manager":
      return ["overview", "operations", "clinical", "doctors", "library", "schedules"]
    case "finance":
      return ["overview", "finance", "library", "schedules", "returns"]
    default:
      return ["overview", "operations", "finance", "clinical", "doctors", "library", "schedules", "returns"]
  }
}

/**
 * The tabs a session on the API may open: Overview follows the dashboard permission, Operations, Clinical and Doctors the operations
 * one, and Finance, Library, Schedules and Official returns each their own.
 */
export function reportsTabsFor(holds: (permission: string) => boolean): string[] {
  const operations = holds("reports.operations.view")
  const tabs: string[] = []
  if (holds("reports.dashboard.view")) tabs.push("overview")
  if (operations) tabs.push("operations")
  if (holds("reports.finance.view")) tabs.push("finance")
  if (operations) tabs.push("clinical", "doctors")
  if (holds("reports.report.view")) tabs.push("library")
  if (holds("reports.schedule.view")) tabs.push("schedules")
  if (holds("reports.return.view")) tabs.push("returns")
  return tabs
}
