import { MODULES, TAB_PERMISSIONS, type ModuleId } from "@/config/modules"
import { billingTabs } from "@/modules/billing/insurers-rules"
import { messagesTabsFor } from "@/modules/messages/roles"
import { patientsTabsFor } from "@/modules/patients/tabs-rules"
import { recordsTabsFor } from "@/modules/records/live-tabs-rules"
import { reportsTabsFor } from "@/modules/reports/roles"
import { salesTabsFor } from "@/modules/sales/session-access"

/**
 * The module tabs a real session may not open ("<module>.<tab>"): their pages show "no access", so the navigation leaves them
 * out. Each module's rule is the one its pages use, so the menu and the page always agree.
 */
export function closedTabsFor(held: readonly string[], roles: readonly string[] = []): string[] {
  const names = new Set(held)
  const holds = (name: string) => names.has(name)
  const open: Partial<Record<ModuleId, readonly string[]>> = {
    patients: patientsTabsFor(holds),
    records: recordsTabsFor(held, roles),
    billing: billingTabs(holds),
    sales: salesTabsFor(holds),
    reports: reportsTabsFor(holds),
    messages: messagesTabsFor(holds),
  }
  const byModule = MODULES.flatMap((m) => {
    const may = open[m.id]
    return may ? (m.tabs ?? []).filter((t) => !may.includes(t.key)).map((t) => `${m.id}.${t.key}`) : []
  })
  const byPermission = Object.entries(TAB_PERMISSIONS).flatMap(([tab, name]) => (holds(name) ? [] : [tab]))
  return [...byModule, ...byPermission]
}
