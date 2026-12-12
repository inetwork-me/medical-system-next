/** The Medical records tabs each design role sees (brief §4). The mock role matrix and the API tabs (live-tabs-rules.ts) both read it. */
export type RecViewRole = "doctor" | "nurse" | "records" | "privacy" | "reception" | "lead"

export function tabsOfRole(role: RecViewRole): string[] {
  switch (role) {
    case "doctor":
      return ["overview", "visits", "notes", "documents", "completion"]
    case "nurse":
      return ["notes"]
    case "records":
      return ["overview", "visits", "documents", "requests", "completion"]
    case "privacy":
      return ["overview", "access"]
    case "reception":
      return ["visits"]
    default:
      return ["overview", "visits", "notes", "documents", "requests", "completion", "access"]
  }
}
