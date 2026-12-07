import type { ApiAwayKind, ApiAwayRow } from "@/lib/api/doctor-leave"

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay()

/** Adds days to a YYYY-MM-DD day (no time zone: the day is the key). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The week on the board: the Sunday on or before today, then Monday to Thursday (the clinic week, D10). */
export function weekOf(today: string): string[] {
  const sunday = addDays(today, -weekdayOf(today))
  return [0, 1, 2, 3, 4].map((n) => addDays(sunday, n))
}

export type AwayRow = { id: number; doctor: ApiAwayRow["doctor"]; cells: (ApiAwayKind | null)[] }

/** One row per doctor with a cell per day of the week, most days away first (then by doctor, so the order is steady). */
export function awayRows(away: ApiAwayRow[], week: string[]): AwayRow[] {
  const byDoctor = new Map<number, AwayRow>()
  for (const l of away) {
    const row = byDoctor.get(l.doctor.id) ?? { id: l.doctor.id, doctor: l.doctor, cells: week.map(() => null as ApiAwayKind | null) }
    week.forEach((day, i) => {
      if (l.from <= day && l.to >= day) row.cells[i] = l.kind
    })
    byDoctor.set(l.doctor.id, row)
  }
  return [...byDoctor.values()]
    .filter((r) => r.cells.some(Boolean))
    .sort((a, z) => z.cells.filter(Boolean).length - a.cells.filter(Boolean).length || a.doctor.id - z.doctor.id)
}
