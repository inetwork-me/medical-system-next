/** Small rules of the Reception list page (REC-05), kept apart from the screen so they can be tested. */

/** Patients per page of the list. */
export const RECEPTION_PAGE = 6

/** The most rows one request may ask for (the API's own limit is 50); a whole number of pages. */
const RELOAD_MAX = 48

/** How many rows to ask for when the list reloads in place: the pages on the screen. */
export const reloadSize = (shown: number) => Math.min(RELOAD_MAX, Math.max(1, Math.ceil(shown / RECEPTION_PAGE)) * RECEPTION_PAGE)

/** Adds the next page; a patient already on the screen (the list moved between two requests) is not shown twice. */
export function appendRows<T extends { patient: { id: number } }>(rows: T[], next: T[]): T[] {
  const have = new Set(rows.map((r) => r.patient.id))
  return [...rows, ...next.filter((r) => !have.has(r.patient.id))]
}

/** The list in the link: its id, null for the newest one, "bad" when the value is not an id. */
export const taskFromParam = (value: string | null): number | null | "bad" => (!value ? null : /^\d{1,15}$/.test(value) ? Number(value) : "bad")

/** "0554182290" or "+966554182290" as "055 418 2290"; any other number as it is. */
export function localMobile(mobile: string | null): string {
  if (!mobile) return "—"
  const digits = mobile.replace(/[\s-]/g, "").replace(/^(\+966|00966|966)/, "0")
  return /^05\d{8}$/.test(digits) ? `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}` : mobile
}
