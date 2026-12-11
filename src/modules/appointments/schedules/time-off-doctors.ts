import { loadAll } from "../../doctors/load-all.ts"

/** A doctor the Add time off field offers. */
export type TimeOffDoctor = { id: number; name_en: string; name_ar: string; own: boolean; clinic: { name_en: string; name_ar: string } | null }

type DoctorRow = { id: number; name_en: string; name_ar: string; mine: boolean; clinic: { name_en: string; name_ar: string } | null }

/**
 * Every doctor of the branch for the Add time off field, not only the rows the Schedules page has shown so far (the page is paged,
 * D84). Someone who may not approve gets their own row only.
 */
export async function loadTimeOffDoctors(page: (n: number) => Promise<{ data: DoctorRow[]; meta: { last_page: number } }>, canApprove: boolean): Promise<TimeOffDoctor[]> {
  const all = await loadAll(page)
  const rows = all.map((d) => ({ id: d.id, name_en: d.name_en, name_ar: d.name_ar, own: d.mine, clinic: d.clinic }))
  return canApprove ? rows : rows.filter((d) => d.own)
}
