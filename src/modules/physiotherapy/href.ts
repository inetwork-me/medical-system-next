/**
 * Physiotherapy routes. The plan is a query param (`/physiotherapy/plan?no=PT-0242`) so the app also runs as a static
 * export, like the Imaging exam pages.
 */
export type PlanTab = "assessment" | "notes" | "prescriptions" | "food" | "report"
export const PLAN_TABS: PlanTab[] = ["assessment", "notes", "prescriptions", "food", "report"]

/** `session`: the session whose note opens (`PT-0242-03`), on the notes tab. */
export function planHref(no: string, tab: PlanTab = "assessment", session?: string) {
  const base = tab === "assessment" ? "/physiotherapy/plan" : `/physiotherapy/plan/${tab}`
  return `${base}?no=${encodeURIComponent(no)}${session ? `&session=${encodeURIComponent(session)}` : ""}`
}

export const PHYSIO_HREF = "/physiotherapy"
export const NEW_PLAN_HREF = "/physiotherapy/new"
export const PLANS_HREF = "/physiotherapy/plans"
