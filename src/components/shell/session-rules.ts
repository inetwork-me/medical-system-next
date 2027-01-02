import type { BranchConfig } from "@/config/branches"
import { API_OFF_MODULES, API_OFF_TABS, type ModuleId } from "@/config/modules"
import type { CurrentUser } from "@/lib/api"
import { modulesFromApi, moduleToApi, PERM_ACTIONS, seesOnlyHomeCareRequests, type Access, type ModuleGrants, type SignedIn } from "@/lib/permissions"
import { ROW_MODULES, SETTINGS_PERMS } from "@/modules/settings/roles-data"
import { closedTabsFor } from "./tab-access"

/** What opens each Home care tab, the same as its API route: one of these is enough. A tab without any of them is hidden (D2, D513). */
const HOME_CARE_TABS: Record<string, string[]> = {
  "homeCare.map": ["homecare.view"],
  "homeCare.ambulances": ["homecare.view", "homecare.view.own"],
  "homeCare.requests": ["homecare.view", "homecare.requests.view"],
  "homeCare.history": ["homecare.view"],
}
export const closedHomeCareTabs = (held: string[] | undefined) => (held ? Object.keys(HOME_CARE_TABS).filter((k) => !HOME_CARE_TABS[k].some((p) => held.includes(p))) : [])

/** The permission snapshot of GET /api/user: the access the app enforces on a real session. */
export function signedInFrom(cur: CurrentUser): SignedIn {
  // D52: a module moves to the API's permissions when its first page is on the API, and every module and Settings section
  // now is. So the access comes only from the grants the session holds, never from the role name: a Settings section is
  // settings.<section>.edit or .view (Audit log has view only); a module action is <module>.<action> for all branches or
  // <module>.<action>.own for the own branch. Patients, Appointments, Doctors and Clinics follow the same rule as Records,
  // Lab and the others, so super-admin (every permission) and module-job roles see the modules their grants open.
  const held = new Set(cur.user.permissions)
  const access: Access = { modules: {}, settings: {} }
  for (const section of SETTINGS_PERMS) {
    const grant = held.has(`settings.${section}.edit`) ? "edit" : held.has(`settings.${section}.view`) ? "view" : undefined
    if (grant) access.settings[section] = grant
  }
  for (const mod of ROW_MODULES) {
    const grants: ModuleGrants = {}
    for (const action of PERM_ACTIONS) {
      if (held.has(`${moduleToApi(mod)}.${action}`)) grants[action] = "all"
      else if (held.has(`${moduleToApi(mod)}.${action}.own`)) grants[action] = "own"
    }
    if (Object.keys(grants).length > 0) access.modules[mod] = grants
  }
  // D513: reception opens Home care for its Requests tab only; PermissionsGate hides the other tabs.
  if (seesOnlyHomeCareRequests(held)) access.modules.homeCare = { ...access.modules.homeCare, view: "own" }
  return { user: String(cur.user.id), roles: cur.user.roles, access, at: new Date().toISOString(), held: cur.user.permissions, modules: cur.modules ? modulesFromApi(cur.modules) : undefined, calendar: cur.calendar, helpOpen: cur.help_open === true }
}

/**
 * The modules and tabs a real session shows: the API's answer for the session branch. D99: the modules that are not built yet stay off
 * on the API (the sample build shows them), so no sample data looks real; their tabs too. Imaging, Treasury, Physiotherapy, Pharmacy,
 * Home care, Stock and Sales start off at every branch, so they stay off when the switches are not known.
 */
export function sessionBranchConfig(signed: SignedIn): BranchConfig {
  const live = signed.modules
  const off: ModuleId[] = live ? (live.hiddenModules as ModuleId[]) : ["physiotherapy", "imaging", "treasury", "stock", "pharmacy", "homeCare", "sales"]
  return {
    hiddenModules: [...new Set([...off, ...API_OFF_MODULES])],
    hiddenTabs: [...(live?.hiddenTabs ?? []), ...API_OFF_TABS, ...closedHomeCareTabs(signed.held)],
    closedTabs: closedTabsFor(signed.held ?? [], signed.roles),
    integrations: { nabdi: false },
  }
}
