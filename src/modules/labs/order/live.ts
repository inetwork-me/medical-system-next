import type { ApiEntryAnalyte, ApiOrderEntry, ApiOrderPage, ApiOrderPageTest, ApiOrderPageTube, ApiOrderResult, ApiOrderStep, ApiResultFlag } from "@/lib/api"

/* Lab order page on the API: pure helpers over the order the API sends. */

export const ORDER_STEPS: ApiOrderStep[] = ["ordered", "collected", "received", "resulted", "validated", "released"]

/** A number with the decimals of its analyte; "—" without a value. */
export const numText = (v: number | null, decimals: number) => (v === null ? "—" : v.toFixed(decimals))

/** "4.0–5.6", "< 170", "> 45"; "—" when no range matches the patient. */
export function rangeText(r: Pick<ApiOrderResult, "ref_low" | "ref_high" | "decimals">) {
  const f = (v: number) => v.toFixed(r.decimals)
  if (r.ref_low !== null && r.ref_high !== null) return `${f(r.ref_low)}–${f(r.ref_high)}`
  if (r.ref_high !== null) return `< ${f(r.ref_high)}`
  if (r.ref_low !== null) return `> ${f(r.ref_low)}`
  return "—"
}

/** The arrow against the previous value shows only on a flagged value. */
export const shownTrend = (r: Pick<ApiOrderResult, "flag" | "trend">) => (r.flag ? r.trend : null)

/** Submitted or released, and readable: a card. */
export const hasCard = (t: Pick<ApiOrderPageTest, "state" | "withheld">) => (t.state === "validate" || t.state === "released") && !t.withheld

export const cardTests = (o: Pick<ApiOrderPage, "tests">) => o.tests.filter(hasCard)

/** Everything else: still going on, or not for this reader (status only). A test cancelled with its sample is neither. */
export const pendingTests = (o: Pick<ApiOrderPage, "tests">) => o.tests.filter((t) => !hasCard(t) && t.state !== "cancelled")

/** The state text of a test without a card. A released one whose values are not for this reader says so. A result that is not released yet reads as "in queue" to a reader who may not see it. */
export function pendingState(t: Pick<ApiOrderPageTest, "state" | "waiting_sample">): "released" | "collect" | "draft" | "analyzer" | "waiting" {
  if (t.state === "released") return "released"
  if (t.waiting_sample) return "collect"
  return t.state === "draft" || t.state === "analyzer" ? t.state : "waiting"
}

/** Values can be entered now: the API sends the form with the test. */
export const canEnterFor = (t: Pick<ApiOrderPageTest, "entry">) => t.entry !== null

/** The test of the entry page: the one of the address when it is open, else the first one with fields, else any open one. */
export function entryTest<T extends Pick<ApiOrderPageTest, "code" | "entry">>(tests: T[], want: string | null): (T & { entry: ApiOrderEntry }) | null {
  const open = tests.filter((t): t is T & { entry: ApiOrderEntry } => t.entry !== null)
  return open.find((t) => t.code === want) ?? open.find((t) => t.entry.analytes.length > 0) ?? open[0] ?? null
}

/** What was typed: null when empty, "bad" when it is not a number the API takes (up to four decimals). A comma reads as the decimal point. */
export function parseEntry(v: string): number | null | "bad" {
  const s = v.trim().replace(",", ".")
  if (!s) return null
  return /^-?(\d{1,9}(\.\d{0,4})?|\.\d{1,4})$/.test(s) ? Number(s) : "bad"
}

/** The flag while typing, by the rule of the API: critical first, then low or high. The limits themselves are normal. */
export function entryFlag(a: Pick<ApiEntryAnalyte, "ref_low" | "ref_high" | "crit_low" | "crit_high">, v: number | null): ApiResultFlag | null {
  if (v === null) return null
  if ((a.crit_low !== null && v < a.crit_low) || (a.crit_high !== null && v > a.crit_high)) return "C"
  if (a.ref_low !== null && v < a.ref_low) return "L"
  return a.ref_high !== null && v > a.ref_high ? "H" : null
}

/** The change from the previous value in whole percent, only when it is over the limit of the analyte. */
export function entryDelta(a: Pick<ApiEntryAnalyte, "previous" | "delta_pct">, v: number | null): number | null {
  if (v === null || !a.previous || a.previous.value === 0 || !a.delta_pct) return null
  // Six decimals, as the API: 6.6 after 5 is 32%, not 31.99…%.
  const pct = Number((((v - a.previous.value) / a.previous.value) * 100).toFixed(6))
  return Math.abs(pct) > a.delta_pct ? Math.trunc(pct) : null
}

export const criticalCount = (o: Pick<ApiOrderPage, "tests">) => cardTests(o).reduce((n, t) => n + t.results.filter((r) => r.flag === "C").length, 0)

/** Minutes the doctor must be told within, from the result. */
export const CALL_WITHIN_MIN = 30

/** The submitted critical values nobody has called in, in the order of the page. A released one was called in before the release. */
export const uncalledCriticals = (o: Pick<ApiOrderPage, "tests">): { test: ApiOrderPageTest; result: ApiOrderResult; resultedAt: string }[] =>
  cardTests(o).flatMap((test) => {
    const at = test.resulted_at
    return test.state === "validate" && at ? test.results.filter((r) => r.flag === "C" && !r.called_at).map((result) => ({ test, result, resultedAt: at })) : []
  })

/** When a value that came out at this time must be called in, in milliseconds. */
export const callByOf = (resultedAt: string) => new Date(resultedAt).getTime() + CALL_WITHIN_MIN * 60_000

/** The critical value the banner names: the first one not called in. After its call the next one shows. */
export function firstCritical(o: Pick<ApiOrderPage, "tests">, now: number): { result: ApiOrderResult; callBy: number; overdue: boolean } | null {
  const first = uncalledCriticals(o)[0]
  if (!first) return null
  const callBy = callByOf(first.resultedAt)
  return { result: first.result, callBy, overdue: now > callBy }
}

/** What Validate and release covers: the submitted tests, the ones released later, and how many of all are done. A cancelled test is none. */
export function releaseParts(o: Pick<ApiOrderPage, "tests">) {
  const tests = o.tests.filter((t) => t.state !== "cancelled")
  const ready = tests.filter((t) => t.state === "validate")
  return { ready, later: tests.filter((t) => t.state !== "validate" && t.state !== "released"), done: tests.length - tests.filter((t) => t.state !== "validate" && t.state !== "released").length, total: tests.length }
}

/** How many critical, high and low values these tests have. */
export function countFlags(tests: Pick<ApiOrderPageTest, "results">[]): Record<ApiResultFlag, number> {
  const c = { C: 0, H: 0, L: 0 }
  for (const t of tests) for (const r of t.results) if (r.flag) c[r.flag]++
  return c
}

const REJECTABLE = ["collected", "received", "analyzer"]

/** A raised value of this tube that a damaged sample can cause. */
export const raisedIn = (o: Pick<ApiOrderPage, "tests">, tube: Pick<ApiOrderPageTube, "tests">) =>
  cardTests(o)
    .filter((t) => tube.tests.includes(t.code) && t.state !== "released")
    .flatMap((t) => t.results)
    .find((r) => hemolysisSensitive(r) && (r.flag === "H" || (r.flag === "C" && r.value !== null && r.ref_high !== null && r.value > r.ref_high)))

/** The tube Reject sample is about: the one with a raised value that a damaged sample can cause, else the first one in the lab. */
export function rejectTubeOf(o: Pick<ApiOrderPage, "tests" | "tubes">): ApiOrderPageTube | null {
  const live = o.tubes.filter((x) => REJECTABLE.includes(x.state))
  return live.find((x) => raisedIn(o, x)) ?? live[0] ?? null
}

/** A tube as its badge names it: in the lab with every test submitted or released reads as resulted. */
export type ShownTubeState = ApiOrderPageTube["state"]
export function shownTubeState(o: Pick<ApiOrderPage, "tests">, tube: Pick<ApiOrderPageTube, "state" | "tests">): ShownTubeState {
  if (tube.state !== "received" && tube.state !== "analyzer") return tube.state
  const tests = o.tests.filter((t) => tube.tests.includes(t.code) && t.state !== "cancelled")
  return tests.length > 0 && tests.every((t) => t.state === "validate" || t.state === "released") ? "resulted" : tube.state
}

/** The six steps with their time; the first one without a time is the current one. */
export function stepsOf(o: Pick<ApiOrderPage, "steps">): { key: ApiOrderStep; at: string | null; state: "done" | "now" | "todo" }[] {
  const now = ORDER_STEPS.findIndex((k) => !o.steps[k])
  return ORDER_STEPS.map((key, i) => ({ key, at: o.steps[key], state: now === -1 || i < now ? "done" : i === now ? "now" : "todo" }))
}

/** Potassium rises when the sample is damaged, so the banner suggests a new one. The clinic writes its own tests: matched by name. */
export const hemolysisSensitive = (r: Pick<ApiOrderResult, "name_en">) => /^(serum )?potassium\b|^k\+?$/i.test(r.name_en.trim())
