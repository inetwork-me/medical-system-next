import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { canEnterFor, cardTests, criticalCount, firstCritical, hemolysisSensitive, numText, pendingState, pendingTests, rangeText, shownTrend, stepsOf } from "../../src/modules/labs/order/live.ts"

const result = (over = {}) => ({ key: "k", name_en: "K", name_ar: "ك", value: 5, unit: "u", decimals: 1, ref_low: 4, ref_high: 5.6, flag: null as "H" | "L" | "C" | null, delta_pct: null, previous: null, trend: null, ...over })
const test = (state: "waiting" | "analyzer" | "draft" | "validate" | "released" | "cancelled", over = {}) => ({
  code: state, name_en: state, name_ar: state, state, due_at: null, waiting_sample: false, withheld: false, resulted_at: "2026-11-16T10:00:00+03:00", instrument: null, results: [result()], ...over,
})

describe("Lab order results", () => {
  it("writes values and ranges with the decimals of the analyte", () => {
    assert.equal(numText(8.4, 1), "8.4")
    assert.equal(numText(170, 0), "170")
    assert.equal(numText(null, 1), "—")
    assert.equal(rangeText(result()), "4.0–5.6")
    assert.equal(rangeText(result({ ref_low: null, ref_high: 170, decimals: 0 })), "< 170")
    assert.equal(rangeText(result({ ref_low: 45, ref_high: null, decimals: 0 })), "> 45")
    assert.equal(rangeText(result({ ref_low: 0, ref_high: 5 })), "0.0–5.0")
    assert.equal(rangeText(result({ ref_low: null, ref_high: null })), "—")
  })

  it("shows the arrow only on a flagged value", () => {
    assert.equal(shownTrend({ flag: "H", trend: "up" }), "up")
    assert.equal(shownTrend({ flag: null, trend: "up" }), null)
  })

  it("splits the tests into cards and pending, and drops a cancelled one", () => {
    const o = { tests: [test("validate"), test("validate", { withheld: true, results: [] }), test("released"), test("draft"), test("waiting"), test("cancelled")] }
    assert.deepEqual(cardTests(o).map((t) => t.state), ["validate", "released"])
    assert.deepEqual(pendingTests(o).map((t) => t.state), ["validate", "draft", "waiting"])
  })

  it("names the state of a pending test", () => {
    assert.equal(pendingState(test("draft", { waiting_sample: true })), "collect")
    assert.equal(pendingState(test("draft")), "draft")
    assert.equal(pendingState(test("analyzer")), "analyzer")
    assert.equal(pendingState(test("waiting")), "waiting")
    // Not released, and not for this reader: it does not say that a result is there.
    assert.equal(pendingState(test("validate", { withheld: true })), "waiting")
    // The front desk and the pharmacy: the status only, also after the release.
    const status = test("released", { withheld: true, results: [] })
    assert.deepEqual([cardTests({ tests: [status] }).length, pendingTests({ tests: [status] }).length, pendingState(status)], [0, 1, "released"])
    assert.equal(criticalCount({ tests: [status] }), 0)
    assert.deepEqual([canEnterFor(test("draft")), canEnterFor(test("waiting")), canEnterFor(test("analyzer", { waiting_sample: true }))], [true, false, false])
  })

  it("asks for a call within 30 minutes of the first critical value that is not released", () => {
    const critical = [result({ flag: "C" })]
    const at = (iso: string) => new Date(iso).getTime()
    const o = { tests: [test("released", { results: critical }), test("validate", { results: critical })] }
    assert.equal(criticalCount(o), 2)
    const c = firstCritical(o, at("2026-11-16T10:30:00+03:00"))
    assert.deepEqual([c?.callBy, c?.overdue], [at("2026-11-16T10:30:00+03:00"), false])
    assert.equal(firstCritical(o, at("2026-11-16T10:30:01+03:00"))?.overdue, true)
    assert.equal(firstCritical({ tests: [test("released", { results: critical })] }, 0), null)
    assert.equal(firstCritical({ tests: [test("validate")] }, 0), null)
  })

  it("suggests a new sample for potassium only", () => {
    assert.deepEqual(["Potassium", "potassium (K)", "K+", "HbA1c", "Ketones"].map((name_en) => hemolysisSensitive({ name_en })), [true, true, true, false, false])
  })

  it("makes the first step without a time the current one", () => {
    const steps = { ordered: "a", collected: "b", received: null, resulted: "c", validated: null, released: null }
    assert.deepEqual(stepsOf({ steps }).map((s) => s.state), ["done", "done", "now", "todo", "todo", "todo"])
    const all = { ordered: "a", collected: "b", received: "c", resulted: "d", validated: "e", released: "f" }
    assert.ok(stepsOf({ steps: all }).every((s) => s.state === "done"))
  })
})
