import { activeModule, isModuleEnabled, moduleTabs, tabForPath } from "@/lib/modules"
import { can, sectionGrant } from "@/lib/permissions"
import type { PermAction } from "./logic"

/**
 * Is a step's page closed to this session? A module page follows the navigation's own rule (module on, View held, its tab among
 * the tabs the person gets); a Settings page follows the grant of its section.
 */
export function pageLocked(route: string, action: PermAction): boolean {
  const path = route.split("?")[0]
  const [root, section] = path.split("/").filter(Boolean)
  if (root === "settings") {
    const grant = sectionGrant(section ?? "overview")
    return action === "view" ? grant === null : grant !== "edit"
  }
  const m = activeModule(path)
  if (!m) return false
  if (!isModuleEnabled(m.id) || !can(m.id, "view")) return true
  const tab = tabForPath(m, path)
  return !!tab && !moduleTabs(m).some((t) => t.key === tab.key)
}
