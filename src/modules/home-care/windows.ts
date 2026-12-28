import type { ApiHomecareRequestLookups } from "@/lib/api"
import { fieldDay } from "./live-text"

/** The end of a one-hour window: "10:00" gives "11:00". */
export const nextHour = (from: string) => `${String((Number(from.slice(0, 2)) + 1) % 24).padStart(2, "0")}:${from.slice(3)}`

/** The starts of the windows of a day: the clinic's hours, without the ones that have ended. `clock` is the clinic's clock now, "14:05". */
export function openWindows(meta: ApiHomecareRequestLookups["meta"], date: string, today: string, clock: string): string[] {
  if (date < today || meta.closed.includes(date)) return []
  return (meta.week[String(fieldDay(date).getDay())] ?? []).filter((w) => date !== today || w === "23:00" || nextHour(w) > clock)
}
