/*
 * The pure parts of the Doctors dashboard on the real session (REP-05): the initials in the table and the chart's top doctors.
 * No React and no imports, so the unit tests run them as they are.
 */

const TITLES = new Set(["dr", "dr.", "د", "د.", "prof", "prof.", "أ.د", "أ.د."])

/** Two letters for the round badge: the first letters of the first and last names, without a title ("Dr. Ahmed Zaki" → "AZ"). */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "" && !TITLES.has(w.toLowerCase()))
  if (words.length === 0) return ""
  const first = Array.from(words[0])[0] ?? ""
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : ""
  return (first + last).toUpperCase()
}

/** The chart's bars: the doctors with visits in the period, most first, at most `n` (the API sends the table most visits first). */
export function topByVisits<T extends { visits: number }>(rows: readonly T[], n = 5): T[] {
  return rows.filter((r) => r.visits > 0).slice(0, n)
}
