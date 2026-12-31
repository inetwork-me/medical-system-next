/*
 * The pure parts of the Operations dashboard on the real session (REP-02): the server's day, the filter ranges and the chart's axis.
 * No React and no imports, so the unit tests run them as they are.
 */

type Period = "today" | "week" | "month" | "custom"
type Ranged = { period: Period; from: string; to: string; compare: boolean; branch: string; clinic: string; doctor: string; payer: string }

const TZ = "Asia/Riyadh"

function addDays(iso: string, n: number): string {
  return new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n)).toISOString().slice(0, 10)
}

/** The filters scope that runs on the API; the other dashboards keep the sample filters until their pages are built. */
export const LIVE_SCOPE = "operations"

/** Every dashboard whose filters run on the API (REP-02 Operations, REP-03 Finance, REP-04 Clinical, REP-05 Doctors) and the report builder (REP-08). */
export const LIVE_SCOPES: readonly string[] = [LIVE_SCOPE, "finance", "clinical", "doctors", "builder"]

/** Whether a filters scope runs on the API: those pages and every saved report ("report:12", REP-07). */
export function isLiveScope(scope: string | undefined): boolean {
  return scope !== undefined && (LIVE_SCOPES.includes(scope) || scope.startsWith("report:"))
}

/** Today in Riyadh, as YYYY-MM-DD (the server's day). */
export function liveToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}

let defaults: { today: string; value: Ranged } | null = null

/** The filters a page opens with on the real session: this month so far against the month before, in the user's own branch. */
export function liveDefaults(): Ranged {
  const today = liveToday()
  if (!defaults || defaults.today !== today) {
    defaults = {
      today,
      value: {
        period: "month",
        from: `${today.slice(0, 8)}01`,
        to: today,
        compare: true,
        branch: "session",
        clinic: "all",
        doctor: "all",
        payer: "all",
      },
    }
  }
  return defaults.value
}

/** The range a preset stands for on the server's day; Custom keeps the dates typed. */
export function liveRangeOf(p: Period, custom: { from: string; to: string }, today: string = liveToday()): { from: string; to: string } {
  if (p === "today") return { from: today, to: today }
  if (p === "week") return { from: addDays(today, -6), to: today }
  if (p === "month") return { from: `${today.slice(0, 8)}01`, to: today }
  return custom
}

/** Filters kept in the session: a preset (today, this week, this month) follows today's date, so a page left open overnight moves on. */
export function liveFilters(f: Ranged): Ranged {
  if (f.period === "custom") return f
  const r = liveRangeOf(f.period, f)
  return r.from === f.from && r.to === f.to ? f : { ...f, ...r }
}

const STEPS = [1, 2, 5, 10, 25, 50, 100, 125, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000]

/** The chart's top value and its ticks, in whole visits, from the busiest day. No visits at all keeps 0 to 500, as drawn. */
export function chartScale(values: number[]): { max: number; ticks: number[] } {
  const top = Math.max(0, ...values)
  const step = top === 0 ? 125 : (STEPS.find((x) => x * 4 >= top) ?? Math.ceil(top / 4))
  return { max: step * 4, ticks: [0, step, step * 2, step * 3, step * 4] }
}
