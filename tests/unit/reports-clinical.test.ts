import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { createReportExport } from "../../src/lib/api/reports.ts"
import { getReportsClinical } from "../../src/lib/api/reports-clinical.ts"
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

describe("reports clinical api", () => {
  it("opens the page with the bar's filters as one query, as tests/load/reports/clinical.js does", async () => {
    const seen = stub({ data: {} })
    await getReportsClinical(FILTERS)
    assert.equal(seen.urls.length, 1)
    const url = new URL(seen.urls[0], "http://x.test")
    assert.equal(url.pathname, "/api/reports/dashboards/clinical")
    assert.deepEqual(Object.fromEntries(url.searchParams), { from: "2026-12-01", to: "2026-12-10", period: "month", compare: "1", branch: "session", clinic: "all", doctor: "all", payer: "all" })
  })

  it("sends a filter change and the comparison switched off", async () => {
    const seen = stub({ data: {} })
    await getReportsClinical({ ...FILTERS, doctor: "9", payer: "bupa", compare: false })
    const q = new URL(seen.urls[0], "http://x.test").searchParams
    assert.equal(q.get("doctor"), "9")
    assert.equal(q.get("payer"), "bupa")
    assert.equal(q.get("compare"), "0")
  })

  it("keeps a figure with no source as null, never a zero", async () => {
    stub({ data: { kpis: { lab_turnaround: { hours: null, goal_hours: 4 }, prescriptions: { count: 3, antibiotics_pct: null, goal_pct: 20 } } } })
    const res = await getReportsClinical(FILTERS)
    assert.equal(res.data.kpis.lab_turnaround.hours, null)
    assert.equal(res.data.kpis.prescriptions.antibiotics_pct, null)
  })

  it("asks for an export of the clinical dashboard", async () => {
    const seen = stub({ data: { id: 8, dashboard: "clinical", format: "pdf", status: "queued", file_name: null } }, 202)
    const res = await createReportExport({ ...FILTERS, dashboard: "clinical", format: "pdf", charts: true, tables: true, cover: true, lang: "en" })
    assert.equal(JSON.parse(seen.bodies[0]).dashboard, "clinical")
    assert.equal(res.data.dashboard, "clinical")
  })
})

describe("reports dashboards on the API", () => {
  it("runs Operations and Clinical on the API and leaves the others on the sample", () => {
    assert.equal(isLiveScope("operations"), true)
    assert.equal(isLiveScope("clinical"), true)
    assert.equal(isLiveScope("finance"), false)
    assert.equal(isLiveScope("report:no-shows-by-clinic"), false)
  })
})
