import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { exportDashboard, getDashboardToday } from "../../src/lib/api/dashboard.ts"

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

describe("dashboard api", () => {
  it("reads the whole first view in one request", async () => {
    const urls = stub(JSON.stringify({ data: {} }))
    await getDashboardToday()
    assert.deepEqual(urls, ["/api/dashboard/today"])
  })

  it("asks for one widget on Refresh", async () => {
    const urls = stub(JSON.stringify({ data: {} }))
    await getDashboardToday(["appointments"])
    assert.deepEqual(urls, ["/api/dashboard/today?widgets=appointments"])
  })

  it("exports the ticked sections as CSV in the page language", async () => {
    const urls = stub("a,b")
    await exportDashboard(["kpis", "beds"], "ar")
    assert.equal(decodeURIComponent(urls[0]), "/api/dashboard/today/export?locale=ar&format=csv&sections[]=kpis&sections[]=beds")
  })
})
