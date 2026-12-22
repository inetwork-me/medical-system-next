import { tabsOfRole, type RecViewRole } from "./tabs-by-role.ts"

/**
 * Which Medical records tabs an API session opens (D52, REC-01).
 *  - Overview and Visits are on the API: their own named permissions decide (records.overview.view, records.visit.view).
 *  - Requests (records.request.view) and the Access log (records.access.view) are on the API too: their named permissions decide.
 *  - Visit notes is on the API too (REC-06): records.note.view decides.
 *  - The other tabs (Documents, Chart completion) have no page on the API yet. A tab shows only when
 *    BOTH the matrix cell its actions need is held (Documents and Chart completion: create or edit; an `.own` grant counts) AND the design's role matrix gives it to one of the user's roles, so a role never sees a
 *    tab the design hides from it. A role the design does not know gets none of these tabs.
 */
export const LIVE_TAB_ORDER = ["overview", "visits", "notes", "documents", "requests", "completion", "access"] as const

const BUILT = ["overview", "visits", "notes", "documents", "requests", "completion", "access"]

/** The design role a session role name stands for (admin and director are the demo "lead": every tab). */
const DESIGN_ROLE: Record<string, RecViewRole> = { doctor: "doctor", nurse: "nurse", records: "records", privacy: "privacy", reception: "reception", admin: "lead", director: "lead" }

export function recordsTabsFor(held: readonly string[], roles: readonly string[] = []): string[] {
  const has = (name: string) => held.includes(name)
  const byDesign = new Set(roles.flatMap((r) => (DESIGN_ROLE[r] ? tabsOfRole(DESIGN_ROLE[r]) : [])))
  const ok: Record<(typeof LIVE_TAB_ORDER)[number], boolean> = {
    overview: has("records.overview.view"),
    visits: has("records.visit.view"),
    notes: has("records.note.view"),
    documents: (has("records.document.view") && (has("records.note.view") || has("records.request.view"))) || has("records.prescription.view"),
    requests: has("records.request.view"),
    completion: has("records.completion.view"),
    access: has("records.access.view"),
  }
  return LIVE_TAB_ORDER.filter((k) => ok[k] && (BUILT.includes(k) || byDesign.has(k)))
}
