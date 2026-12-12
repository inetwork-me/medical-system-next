/**
 * Which Medical records tabs a set of named permissions opens (D52, REC-01). Overview and Visits have their own named permissions.
 * The tabs whose pages are not on the API yet follow the matrix cell their actions need (Visit notes: create; Documents and Chart
 * completion: create or edit; Requests: edit; Access log: export) until their stories name a permission. An `.own` grant opens the
 * tab too (the rows are cut to the branch in the API). A tab switched off for the branch stays hidden on top of this.
 */
export const LIVE_TAB_ORDER = ["overview", "visits", "notes", "documents", "requests", "completion", "access"] as const

export function recordsTabsFor(held: readonly string[]): string[] {
  const has = (name: string) => held.includes(name)
  const cell = (action: string) => has(`records.${action}`) || has(`records.${action}.own`)
  const ok: Record<(typeof LIVE_TAB_ORDER)[number], boolean> = {
    overview: has("records.overview.view"),
    visits: has("records.visit.view"),
    notes: cell("create"),
    documents: cell("create") || cell("edit"),
    requests: cell("edit"),
    completion: cell("create") || cell("edit"),
    access: cell("export"),
  }
  return LIVE_TAB_ORDER.filter((k) => ok[k])
}
