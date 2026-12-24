import type { ApiOrderPage, ApiOrderPageTest, ApiOrderResult, ApiOrderStep } from "@/lib/api"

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

/** Values can be entered: on the analyzer or a draft, with its sample in. */
export const canEnterFor = (t: Pick<ApiOrderPageTest, "state" | "waiting_sample">) => (t.state === "analyzer" || t.state === "draft") && !t.waiting_sample

export const criticalCount = (o: Pick<ApiOrderPage, "tests">) => cardTests(o).reduce((n, t) => n + t.results.filter((r) => r.flag === "C").length, 0)

/** Minutes the doctor must be told within, from the result. */
export const CALL_WITHIN_MIN = 30

/**
 * The critical value the banner names: the first one that waits for its release. A released one was called in before the release,
 * so it never comes back as "call now".
 */
export function firstCritical(o: Pick<ApiOrderPage, "tests">, now: number): { result: ApiOrderResult; callBy: number; overdue: boolean } | null {
  for (const t of cardTests(o)) {
    const result = t.state === "validate" ? t.results.find((r) => r.flag === "C") : undefined
    if (!result || !t.resulted_at) continue
    const callBy = new Date(t.resulted_at).getTime() + CALL_WITHIN_MIN * 60_000
    return { result, callBy, overdue: now > callBy }
  }
  return null
}

/** The six steps with their time; the first one without a time is the current one. */
export function stepsOf(o: Pick<ApiOrderPage, "steps">): { key: ApiOrderStep; at: string | null; state: "done" | "now" | "todo" }[] {
  const now = ORDER_STEPS.findIndex((k) => !o.steps[k])
  return ORDER_STEPS.map((key, i) => ({ key, at: o.steps[key], state: now === -1 || i < now ? "done" : i === now ? "now" : "todo" }))
}

/** Potassium rises when the sample is damaged, so the banner suggests a new one. The clinic writes its own tests: matched by name. */
export const hemolysisSensitive = (r: Pick<ApiOrderResult, "name_en">) => /^(serum )?potassium\b|^k\+?$/i.test(r.name_en.trim())
