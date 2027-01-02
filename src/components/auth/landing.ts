import { sessionBranchConfig, signedInFrom } from "@/components/shell/session-rules"
import { setBranchGate } from "@/config/branches"
import { getAccount, getCurrentUser } from "@/lib/api"
import { startPageFor } from "@/lib/modules"
import { setGate } from "@/lib/permissions"

/** Sign-in waits no longer than this for the start page. */
const WAIT_MS = 3000

/**
 * Where a new session starts (D576): the start page saved in My account, or the first tab of its module the user may open, or
 * Dashboard. The user is asked for only when another page than Dashboard is saved. The caller loads the page in full afterwards, so
 * the access set here lasts for this answer only.
 */
export async function landingPath(): Promise<string> {
  const signal = AbortSignal.timeout(WAIT_MS)
  const saved = (await getAccount(signal)).data.preferences.start_page
  if (!saved || saved === "/dashboard") return "/dashboard"
  const signed = signedInFrom(await getCurrentUser(signal))
  setGate(signed.access)
  setBranchGate(sessionBranchConfig(signed))
  return startPageFor(saved)
}
