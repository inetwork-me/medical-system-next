"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { getCurrentUser, getPublicHospital, onSessionEnded, setForbiddenHandler, type CurrentUser } from "@/lib/api"
import type { AuthMode } from "@/lib/auth-mode"
import type { ModuleId } from "@/config/modules"
import { NAV_BADGES, SESSION_USER } from "@/lib/mock/shell"
import { brandingFromApi, NO_BRANDING } from "@/lib/hospital-branding"
import { setOrgBranding } from "@/lib/org"
import { clearSignedIn, modulesFromApi, moduleToApi, PERM_ACTIONS, readSignedIn, seesOnlyHomeCareRequests, subscribeSignedIn, writeSignedIn, type Access, type ModuleGrants } from "@/lib/permissions"
import { toSessionUser, type SessionUser } from "@/lib/session-user"
import { ROW_MODULES, SETTINGS_PERMS } from "@/modules/settings/roles-data"
import { EmptyState, LoadingState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"

const Ctx = React.createContext<SessionUser>(SESSION_USER)
const ModeCtx = React.createContext<AuthMode>("mock")

/** `api` when the shell runs on the real session; `mock` for the sample build (and outside the app shell). */
export const useAuthMode = () => React.useContext(ModeCtx)

/**
 * Sample data in the shell (patients, notifications, count pills) shows in `mock` mode only. In `api` mode those modules
 * are not built yet, so their controls stay visible and switched off (D49) instead of showing made-up numbers as real.
 */
export const useSampleData = () => useAuthMode() === "mock"

/** Is Help & support switched on? Always in the sample build; on a real session when the API says our articles are ready (HLP-12, D448). */
export function useHelpOpen() {
  const sample = useSampleData()
  const open = React.useSyncExternalStore(
    subscribeSignedIn,
    () => readSignedIn()?.helpOpen === true,
    () => false
  )
  return sample || open
}

/** Count pills and dots on Appointments and Messages: the sample numbers in `mock` mode, none in `api` mode (their modules are not built yet). */
export const useNavBadges = (): Partial<Record<ModuleId, number>> => (useSampleData() ? NAV_BADGES : NO_BADGES)
const NO_BADGES: Partial<Record<ModuleId, number>> = {}

/** The signed-in user the shell shows: the API's answer in `api` mode, the design's sample user in `mock` mode. */
export const useSessionUser = () => React.useContext(Ctx)

/**
 * Loads GET /api/user once per page load in `api` mode and feeds name, role and branch to the shell. The access the app
 * enforces is built from the named permissions the session holds (D52), so a role the front-end matrix does not know
 * (super-admin, a role added on the Roles screen) gets what the API gave it; the API remains the control. A 403 anywhere
 * reloads this once (the client calls the handler). A 401 sends the user to sign in.
 * In `mock` mode it does nothing and the sample user stays.
 */
export function SessionProvider({ mode, children }: { mode: AuthMode; children: React.ReactNode }) {
  if (mode === "mock") {
    return (
      <ModeCtx.Provider value="mock">
        <Ctx.Provider value={SESSION_USER}>{children}</Ctx.Provider>
      </ModeCtx.Provider>
    )
  }
  return (
    <ModeCtx.Provider value="api">
      <ApiSession>{children}</ApiSession>
    </ModeCtx.Provider>
  )
}

/** GET /api/user, and take the permission snapshot the app enforces (the grants the session holds). */
async function fetchSession(): Promise<SessionUser> {
  // D103: the hospital's name and logo come from the server, with the user. A failed answer leaves them blank, never the sample hospital.
  const [cur, hospital]: [CurrentUser, Awaited<ReturnType<typeof getPublicHospital>> | null] = await Promise.all([
    getCurrentUser(),
    getPublicHospital().catch(() => null),
  ])
  setOrgBranding(hospital ? brandingFromApi(hospital.data) : NO_BRANDING)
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
  writeSignedIn({ user: String(cur.user.id), roles: cur.user.roles, access, at: new Date().toISOString(), held: cur.user.permissions, modules: cur.modules ? modulesFromApi(cur.modules) : undefined, calendar: cur.calendar, helpOpen: cur.help_open === true })
  return toSessionUser(cur)
}

function ApiSession({ children }: { children: React.ReactNode }) {
  const t = useTranslations("shell.session")
  const tc = useTranslations("common.actions")
  const [user, setUser] = React.useState<SessionUser | null>(null)
  const [failed, setFailed] = React.useState(false)

  // A 401 has already sent the user to sign in; any other failure shows the retry state.
  const load = React.useCallback(() => {
    fetchSession().then(setUser, () => setFailed(true))
  }, [])

  React.useEffect(() => {
    load()
    // A 403 anywhere reloads who the user is once (permissions may have changed); a failed reload keeps what is shown.
    setForbiddenHandler(() => fetchSession().then(setUser))
    const off = onSessionEnded(() => {
      clearSignedIn()
      setUser(null)
    })
    return () => {
      setForbiddenHandler(null)
      off()
    }
  }, [load])

  if (!user) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-4">
        {failed ? (
          <EmptyState
            icon="danger"
            title={t("error")}
            actions={
              <Button
                onClick={() => {
                  setFailed(false)
                  load()
                }}
              >
                {tc("tryAgain")}
              </Button>
            }
          />
        ) : (
          <LoadingState title={t("loading")} className="w-full max-w-sm" />
        )}
      </div>
    )
  }
  return <Ctx.Provider value={user}>{children}</Ctx.Provider>
}
