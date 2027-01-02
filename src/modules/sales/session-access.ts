import { moduleById } from "@/config/modules"
import { holdsPermission } from "@/lib/permissions"

/** The Pharmacy tab shows prescriptions, so it needs both permissions, as the API asks. */
export const seesPrescriptions = (holds: (permission: string) => boolean = holdsPermission) => holds("sales.prescriptions.view") && holds("records.prescription.view")

/** The tabs of Sales a session with these permissions may open. */
export const salesTabsFor = (holds: (permission: string) => boolean) => (moduleById("sales").tabs ?? []).map((t) => t.key).filter((k) => k !== "pharmacy" || seesPrescriptions(holds))

/** The same for the signed-in session. */
export const salesSessionTabs = () => salesTabsFor(holdsPermission)
