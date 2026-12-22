/*
 * The pure parts of a saved report on the real session (REP-07): the page's id, the Share dialog's fixed groups and the API roles
 * they stand for, and the list the dialog sends. No React and no imports, so the unit tests run them as they are.
 */

type ApiShareRole = "director" | "reception" | "finance" | "doctor"
type ShareGroup = "clinicManagers" | "frontOffice" | "financeTeam" | "doctors"
type Access = "view" | "edit"

/** The Share dialog's four fixed groups and the role each one shares with (a Settings table for them is a UI request). */
export const SHARE_GROUPS: Record<ShareGroup, ApiShareRole> = {
  clinicManagers: "director",
  frontOffice: "reception",
  financeTeam: "finance",
  doctors: "doctor",
}

/** The dialog's group for an API role, or undefined for a role the dialog does not list. */
export function groupOfRole(role: string): ShareGroup | undefined {
  return (Object.keys(SHARE_GROUPS) as ShareGroup[]).find((g) => SHARE_GROUPS[g] === role)
}

/** `?id=12` → 12; anything else (empty, a sample id, zero, a fraction) → null, and the page shows "not found". */
export function reportIdOf(raw: string | null): number | null {
  if (!raw || !/^[1-9]\d{0,9}$/.test(raw)) return null
  return Number(raw)
}

/** A line of the Share dialog: a fixed group or a person (a user id as text), with what they may do. */
export type LiveShareLine = { kind: "role"; group: ShareGroup; access: Access } | { kind: "person"; id: string; access: Access }

/** The list the API takes: the owner is never sent (they always edit), and a line is sent once. */
export function shareInputs(lines: LiveShareLine[], ownerId: number | null): { kind: "role" | "person"; target: string; access: Access }[] {
  const seen = new Set<string>()
  const out: { kind: "role" | "person"; target: string; access: Access }[] = []
  for (const l of lines) {
    if (l.kind === "person" && ownerId !== null && l.id === String(ownerId)) continue
    const target = l.kind === "role" ? SHARE_GROUPS[l.group] : l.id
    const key = `${l.kind}:${target}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ kind: l.kind, target, access: l.access })
  }
  return out
}

