import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ApiOrderEntry, ApiOrderPageTube } from "../../src/lib/api/lab-order-page.ts"
import { canEnterFor, cardTests, countFlags, criticalCount, entryDelta, entryFlag, entryTest, firstCritical, hemolysisSensitive, numText, parseEntry, pendingState, pendingTests, raisedIn, rangeText, rejectTubeOf, releaseParts, shownTrend, stepsOf, uncalledCriticals } from "../../src/modules/labs/order/live.ts"

const result = (over = {}) => ({ key: "k", name_en: "K", name_ar: "ك", value: 5, unit: "u", decimals: 1, ref_low: 4, ref_high: 5.6, flag: null as "H" | "L" | "C" | null, delta_pct: null, previous: null, called_at: null as string | null, trend: null, ...over })
const test = (state: "waiting" | "analyzer" | "draft" | "validate" | "released" | "cancelled", over = {}) => ({
  code: state, name_en: state, name_ar: state, state, due_at: null, waiting_sample: false, withheld: false, resulted_at: "2026-11-16T10:00:00+03:00", instrument: null, results: [result()], entry: null as ApiOrderEntry | null, ...over,
})

const field = { key: "k", name_en: "K", name_ar: "ك", unit: "u", decimals: 1, ref_low: 4, ref_high: 5.6, crit_low: 2.5, crit_high: 15, delta_pct: 30, previous: null, value: null, manual: false, instrument: null }
const form = (fields = 1): ApiOrderEntry => ({ tube: { no: 1, type: "gold", barcode: "S2611160001-01" }, comment: null, analytes: Array.from({ length: fields }, () => field) })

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
    assert.deepEqual([canEnterFor(test("draft")), canEnterFor(test("waiting", { entry: form() }))], [false, true])
  })

  it("opens the test of the address, else the first one with fields", () => {
    const tests = [test("waiting", { code: "TXT", entry: form(0) }), test("draft", { code: "A", entry: form() }), test("analyzer", { code: "B", entry: form() }), test("validate", { code: "C" })]
    assert.equal(entryTest(tests, "B")?.code, "B")
    assert.equal(entryTest(tests, "TXT")?.code, "TXT")
    // Submitted already, unknown or not named.
    assert.deepEqual([entryTest(tests, "C")?.code, entryTest(tests, null)?.code], ["A", "A"])
    assert.equal(entryTest(tests.slice(0, 1), null)?.code, "TXT")
    assert.equal(entryTest([test("released")], "released"), null)
  })

  it("reads a typed value and refuses what is not a number", () => {
    assert.deepEqual(["182", " 7,4 ", "-1.5", ".5", "5.", "0", ""].map(parseEntry), [182, 7.4, -1.5, 0.5, 5, 0, null])
    assert.deepEqual(["1.2.3", "1,234.5", "-", ".", "5-6", "1.23456", "12345678901"].map(parseEntry), ["bad", "bad", "bad", "bad", "bad", "bad", "bad"])
  })

  it("flags a value while typing as the API does", () => {
    const a = { ref_low: 4, ref_high: 5.6, crit_low: 2.5, crit_high: 15 }
    assert.deepEqual([2.4, 2.5, 3.9, 4, 5.6, 5.7, 15, 15.1, null].map((v) => entryFlag(a, v)), ["C", "L", "L", null, null, "H", "H", "C", null])
    assert.equal(entryFlag({ ...a, ref_low: null, ref_high: null }, 14), null)
    const d = { previous: { value: 5, date: null }, delta_pct: 30 }
    assert.deepEqual([8, 6.5, 6.6, 3.1, null].map((v) => entryDelta(d, v)), [60, null, 32, -38, null])
    assert.deepEqual([entryDelta({ ...d, delta_pct: null }, 9), entryDelta({ ...d, previous: null }, 9), entryDelta({ ...d, previous: { value: 0, date: null } }, 9)], [null, null, null])
  })

  it("asks for a call within 30 minutes of the first critical value nobody has called in", () => {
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

  it("moves the banner to the next critical value after a call", () => {
    const o = (first: string | null, second: string | null) => ({ tests: [test("validate", { results: [result({ key: "a", flag: "C", called_at: first }), result({ key: "h", flag: "H" }), result({ key: "b", flag: "C", called_at: second })] })] })
    const at = "2026-11-16T10:12:00+03:00"
    assert.deepEqual(uncalledCriticals(o(null, null)).map((x) => x.result.key), ["a", "b"])
    assert.equal(firstCritical(o(at, null), 0)?.result.key, "b")
    assert.equal(firstCritical(o(at, at), 0), null)
  })

  it("splits an order into what is released now and later", () => {
    const o = { tests: [test("validate"), test("released"), test("analyzer"), test("waiting"), test("cancelled")] }
    const p = releaseParts(o)
    assert.deepEqual([p.ready.map((t) => t.state), p.later.map((t) => t.state), p.done, p.total], [["validate"], ["analyzer", "waiting"], 2, 4])
    assert.deepEqual(countFlags([test("validate", { results: [result({ flag: "C" }), result({ flag: "H" }), result({ flag: "H" }), result()] })]), { C: 1, H: 2, L: 0 })
  })

  it("rejects the tube with the raised potassium, else the first one in the lab", () => {
    const tube = (no: number, state: ApiOrderPageTube["state"], tests: string[]): ApiOrderPageTube => ({ no, type: "gold", state, recollect_of: null, barcode: `S2611160101-0${no}`, tests, collected_at: null, received_at: null, volume_ml: null, rack: null, reject_reason: null, collected_by: null })
    const tests = (flag: "C" | "H" | "L", value: number) => [test("validate", { code: "CBC" }), test("validate", { code: "K", results: [result({ name_en: "Potassium", flag, value })] })]
    const tubes = [tube(1, "rejected", ["K"]), tube(2, "received", ["CBC"]), tube(3, "received", ["K"])]
    assert.equal(rejectTubeOf({ tests: tests("C", 7), tubes })?.no, 3)
    assert.equal(raisedIn({ tests: tests("H", 6) }, tubes[2])?.name_en, "Potassium")
    // A low potassium is not from a damaged sample.
    assert.equal(rejectTubeOf({ tests: tests("C", 2), tubes })?.no, 2)
    assert.equal(rejectTubeOf({ tests: [], tubes: tubes.slice(0, 1) }), null)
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
