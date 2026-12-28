import { moduleById } from "@/config/modules"
import { holdsPermission } from "@/lib/permissions"

/** The Pharmacy tab shows prescriptions, so it needs both permissions, as the API asks. */
export const seesPrescriptions = () => holdsPermission("sales.prescriptions.view") && holdsPermission("records.prescription.view")

/** The tabs of Sales the signed-in session may open, from the permissions it holds. */
export const salesSessionTabs = () => (moduleById("sales").tabs ?? []).map((t) => t.key).filter((k) => k !== "pharmacy" || seesPrescriptions())
