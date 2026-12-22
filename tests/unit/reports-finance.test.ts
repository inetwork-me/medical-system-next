import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { createReportExport, getReportsFinance } from "../../src/lib/api/reports.ts"
import { monthDay, revenueScale, shareRatios } from "../../src/modules/reports/finance-range.ts"
import { isLiveScope } from "../../src/modules/reports/operations-range.ts"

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

describe("reports finance api", () => {
  it("sends the filters the bar holds as one query", async () => {
    const seen = stub({ data: {} })
    await getReportsFinance({ ...FILTERS, payer: "bupa" })
    assert.equal(seen.urls.length, 1)
    const url = new URL(seen.urls[0], "http://x.test")
    assert.equal(url.pathname, "/api/reports/dashboards/finance")
    assert.deepEqual(Object.fromEntries(url.searchParams), { from: "2026-12-01", to: "2026-12-10", period: "month", compare: "1", branch: "session", clinic: "all", doctor: "all", payer: "bupa" })
  })

  it("asks for an export of the finance dashboard", async () => {
    const seen = stub({ data: { id: 9, dashboard: "finance", format: "xlsx", status: "queued", file_name: null } })
    const res = await createReportExport({ ...FILTERS, dashboard: "finance", format: "xlsx", charts: true, tables: true, cover: true, lang: "en" })
    assert.equal(seen.urls[0], "/api/reports/exports")
    assert.equal(JSON.parse(seen.bodies[0]).dashboard, "finance")
    assert.equal(res.data.dashboard, "finance")
  })

  it("runs the finance and operations tabs on the API and keeps the others on samples", () => {
    assert.equal(isLiveScope("finance"), true)
    assert.equal(isLiveScope("operations"), true)
    assert.equal(isLiveScope("clinical"), false)
  })
})

describe("reports finance charts", () => {
  it("keeps the month axis at 0 to 4 million as drawn", () => {
    assert.deepEqual(revenueScale([0.4, 3.2, 2.9]), { max: 4, ticks: [0, 1, 2, 3, 4] })
    assert.deepEqual(revenueScale([]), { max: 4, ticks: [0, 1, 2, 3, 4] })
    assert.deepEqual(revenueScale([0, 0]), { max: 4, ticks: [0, 1, 2, 3, 4] })
  })

  it("makes the axis taller only when a month would not fit", () => {
    assert.deepEqual(revenueScale([4.2]), { max: 10, ticks: [0, 2.5, 5, 7.5, 10] })
    assert.deepEqual(revenueScale([18]), { max: 20, ticks: [0, 5, 10, 15, 20] })
  })

  it("draws each payer against the largest share", () => {
    assert.deepEqual(shareRatios([56, 28, 16]), [1, 0.5, 16 / 56])
    assert.deepEqual(shareRatios([]), [])
    assert.deepEqual(shareRatios([0]), [0])
  })

  it("names a month from its middle day in UTC", () => {
    assert.equal(monthDay("2026-12").toISOString(), "2026-12-15T12:00:00.000Z")
  })
})
