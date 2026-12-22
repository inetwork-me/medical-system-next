import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { createReportExport, getReportsOperations } from "../../src/lib/api/reports.ts"
import { chartScale, liveFilters, liveRangeOf, liveToday } from "../../src/modules/reports/operations-range.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function stub(body: unknown, status = 200): { urls: string[]; bodies: string[] } {
  const seen = { urls: [] as string[], bodies: [] as string[] }
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.urls.push(url)
    seen.bodies.push(String(init?.body ?? ""))
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

const FILTERS = { from: "2026-12-01", to: "2026-12-10", period: "month", compare: true, branch: "session", clinic: "all", doctor: "all", payer: "all" } as const

describe("reports operations api", () => {
  it("sends the filters the bar holds as one query", async () => {
    const seen = stub({ data: {} })
    await getReportsOperations({ ...FILTERS, clinic: "5", compare: false })
    assert.equal(seen.urls.length, 1)
    const url = new URL(seen.urls[0], "http://x.test")
    assert.equal(url.pathname, "/api/reports/dashboards/operations")
    assert.deepEqual(Object.fromEntries(url.searchParams), { from: "2026-12-01", to: "2026-12-10", period: "month", compare: "0", branch: "session", clinic: "5", doctor: "all", payer: "all" })
  })

  it("asks for an export with the dialog's choices and gets the queued row", async () => {
    const seen = stub({ data: { id: 7, dashboard: "operations", format: "csv", status: "queued", file_name: null } })
    const res = await createReportExport({ ...FILTERS, dashboard: "operations", format: "csv", charts: false, tables: true, cover: false, lang: "ar" })
    assert.equal(seen.urls[0], "/api/reports/exports")
    assert.equal(JSON.parse(seen.bodies[0]).format, "csv")
    assert.equal(JSON.parse(seen.bodies[0]).compare, 1)
    assert.equal(res.data.status, "queued")
  })
})

describe("reports operations filters on the real clock", () => {
  it("reads the day in Riyadh, not in the browser's zone", () => {
    assert.equal(liveToday(new Date("2026-12-10T21:30:00Z")), "2026-12-11")
    assert.equal(liveToday(new Date("2026-12-10T12:00:00Z")), "2026-12-10")
  })

  it("makes the presets from today and leaves Custom alone", () => {
    const custom = { from: "2026-11-03", to: "2026-11-09" }
    assert.deepEqual(liveRangeOf("today", custom, "2026-12-10"), { from: "2026-12-10", to: "2026-12-10" })
    assert.deepEqual(liveRangeOf("week", custom, "2026-12-10"), { from: "2026-12-04", to: "2026-12-10" })
    assert.deepEqual(liveRangeOf("month", custom, "2026-12-10"), { from: "2026-12-01", to: "2026-12-10" })
    assert.deepEqual(liveRangeOf("custom", custom, "2026-12-10"), custom)
  })

  it("moves a kept preset to today and keeps a custom range", () => {
    const month = liveFilters({ ...FILTERS, from: "2020-01-01", to: "2020-01-09" })
    assert.equal(month.period, "month")
    assert.equal(month.from.slice(8), "01")
    assert.equal(month.to, liveToday())
    const custom = { ...FILTERS, period: "custom" as const, from: "2026-11-03", to: "2026-11-09" }
    assert.equal(liveFilters(custom), custom)
  })
})

describe("reports operations chart axis", () => {
  it("keeps the drawn 0 to 500 axis while every day fits", () => {
    assert.deepEqual(chartScale([0, 120, 480]), { max: 500, ticks: [0, 125, 250, 375, 500] })
    assert.deepEqual(chartScale([]), { max: 500, ticks: [0, 125, 250, 375, 500] })
  })

  it("grows the axis when a day would leave the chart", () => {
    assert.deepEqual(chartScale([501]), { max: 1000, ticks: [0, 250, 500, 750, 1000] })
    assert.deepEqual(chartScale([3200]), { max: 4000, ticks: [0, 1000, 2000, 3000, 4000] })
  })
})
