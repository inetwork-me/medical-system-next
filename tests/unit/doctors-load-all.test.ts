import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { loadAll, MAX_PAGES } from "../../src/modules/doctors/load-all.ts"

/** A server list of `total` doctors, 100 to a page. */
const server = (total: number) => {
  const calls: number[] = []
  const page = async (n: number) => {
    calls.push(n)
    const from = (n - 1) * 100
    return { data: Array.from({ length: Math.max(0, Math.min(100, total - from)) }, (_, i) => from + i + 1), meta: { last_page: Math.max(1, Math.ceil(total / 100)) } }
  }
  return { page, calls }
}

describe("Picker lists", () => {
  it("returns a doctor beyond the first 100", async () => {
    const s = server(250)
    const all = await loadAll(s.page)
    assert.equal(all.length, 250)
    assert.ok(all.includes(101))
    assert.ok(all.includes(250))
    assert.deepEqual([...s.calls].sort(), [1, 2, 3])
  })

  it("reads one page when the list is short", async () => {
    const s = server(40)
    assert.equal((await loadAll(s.page)).length, 40)
    assert.deepEqual(s.calls, [1])
  })

  it("keeps the order of the pages", async () => {
    const all = await loadAll(server(230).page)
    assert.deepEqual(all, Array.from({ length: 230 }, (_, i) => i + 1))
  })

  it("stops at the page cap", async () => {
    const s = server((MAX_PAGES + 5) * 100)
    assert.equal((await loadAll(s.page)).length, MAX_PAGES * 100)
  })
})
