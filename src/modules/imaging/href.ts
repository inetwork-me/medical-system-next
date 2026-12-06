/**
 * Imaging routes. The order is a query param (`/imaging/exam?no=IMG-0142`) so the app also runs as a static export,
 * like the Lab order pages. Write report adds the exam (`&exam=IMG-0142-03`).
 */
export type ExamPageKey = "images" | "write" | "prep" | "report"

export function examHref(no: string, page: ExamPageKey = "images", query?: Record<string, string | undefined>) {
  const base = page === "images" ? "/imaging/exam" : `/imaging/exam/${page}`
  const q = new URLSearchParams({ no, ...Object.fromEntries(Object.entries(query ?? {}).filter(([, v]) => v !== undefined) as [string, string][]) })
  return `${base}?${q.toString()}`
}

export const IMAGING_HREF = "/imaging"
export const NEW_SCAN_HREF = "/imaging/new"
