import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { createReportExport, getReportsDoctors } from "../../src/lib/api/reports.ts"
import { initialsOf, topByVisits } from "../../src/modules/reports/doctors-live.ts"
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

describe("reports doctors api", () => {
  it("sends the filters the bar holds as one query", async () => {
    const seen = stub({ data: {} })
    await getReportsDoctors({ ...FILTERS, doctor: "12" })
    assert.equal(seen.urls.length, 1)
    const url = new URL(seen.urls[0], "http://x.test")
    assert.equal(url.pathname, "/api/reports/dashboards/doctors")
    assert.deepEqual(Object.fromEntries(url.searchParams), { from: "2026-12-01", to: "2026-12-10", period: "month", compare: "1", branch: "session", clinic: "all", doctor: "12", payer: "all" })
  })

  it("asks for an export of the doctors dashboard", async () => {
    const seen = stub({ data: { id: 9, dashboard: "doctors", format: "pdf", status: "queued", file_name: null } })
    const res = await createReportExport({ ...FILTERS, dashboard: "doctors", format: "pdf", charts: true, tables: true, cover: true, lang: "en" })
    assert.equal(JSON.parse(seen.bodies[0]).dashboard, "doctors")
    assert.equal(res.data.dashboard, "doctors")
  })
})

describe("reports doctors live helpers", () => {
  it("makes two initials without the title", () => {
    assert.equal(initialsOf("Dr. Ahmed Zaki"), "AZ")
    assert.equal(initialsOf("dr hala nasser"), "HN")
    assert.equal(initialsOf("Dr. Sara Al Harbi"), "SH")
    assert.equal(initialsOf("Omar"), "O")
    assert.equal(initialsOf("  "), "")
  })

  it("charts the doctors with visits, most first, five at most", () => {
    const rows = [9, 7, 7, 5, 3, 2, 0].map((visits, id) => ({ id, visits }))
    assert.deepEqual(
      topByVisits(rows).map((r) => r.id),
      [0, 1, 2, 3, 4]
    )
    assert.deepEqual(topByVisits([{ id: 1, visits: 0 }]), [])
  })

  it("runs the Operations and Doctors filters on the API, and no other page yet", () => {
    assert.equal(isLiveScope("operations"), true)
    assert.equal(isLiveScope("doctors"), true)
    assert.equal(isLiveScope("finance"), false)
    assert.equal(isLiveScope("stories-doc"), false)
    assert.equal(isLiveScope(undefined), false)
  })
})
