import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { exportClinicReport, getClinicReport } from "../../src/lib/api/clinics.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function stub(body: BodyInit | null): string[] {
  const urls: string[] = []
  globalThis.fetch = (async (url: string) => {
    urls.push(url)
    return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return urls
}

describe("clinics report api", () => {
  it("reads the chart and the table in one request, with no filter", async () => {
    const urls = stub(JSON.stringify({ data: [], meta: { from: "2026-12-01", to: "2026-12-19", total: 0, revenue: true } }))
    const res = await getClinicReport()
    assert.deepEqual(urls, ["/api/clinics/report"])
    assert.equal(res.meta.revenue, true)
  })

  it("asks for the file in the page language", async () => {
    const urls = stub("xlsx")
    await exportClinicReport("ar")
    assert.equal(urls[0], "/api/clinics/report/export?locale=ar")
  })
})
