import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { assignMailThread, changeMailThread, getInboxCounts, linkMailThread, listMailAssignees, listMailThreads, openMailThread, searchMailLinkables } from "../../src/lib/api/messages-inbox.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

type Seen = { url: string; init: RequestInit }
function stub(body: unknown): Seen[] {
  const seen: Seen[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url: String(url), init })
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

describe("inbox calls (MSG-04)", () => {
  it("reads the counts, a page of a view and the next page", async () => {
    const seen = stub({ data: [], meta: { next_cursor: null } })
    await getInboxCounts()
    await listMailThreads({ view: "inbox", filter: "all", q: "", limit: 30 })
    await listMailThreads({ view: "inbox", mailbox: 3, filter: "unread", q: "MRN-1 sara", cursor: "1766221200_61", limit: 20 })
    assert.match(seen[0].url, /\/api\/messages\/counts$/)
    assert.match(seen[1].url, /\/threads\?view=inbox&filter=all&limit=30$/)
    const next = new URL(seen[2].url, "http://x").searchParams
    assert.deepEqual(Object.fromEntries(next), { view: "inbox", mailbox: "3", filter: "unread", q: "MRN-1 sara", cursor: "1766221200_61", limit: "20" })
  })

  it("opens a thread and changes it with only what the API accepts", async () => {
    const seen = stub({ data: {} })
    await openMailThread(61)
    await changeMailThread(61, { unread: false })
    await changeMailThread(61, { archived: true })
    assert.match(seen[0].url, /\/threads\/61$/)
    assert.equal(seen.map((s) => s.init.method).join(","), "GET,PATCH,PATCH")
    assert.deepEqual(JSON.parse(String(seen[1].init.body)), { unread: false })
    assert.deepEqual(JSON.parse(String(seen[2].init.body)), { archived: true })
  })

  it("assigns and links", async () => {
    const seen = stub({ data: [] })
    await listMailAssignees(61)
    await assignMailThread(61, 12, null, false)
    await searchMailLinkables("sara")
    await linkMailThread(61, "claim", "draft:INV-9", true)
    assert.match(seen[0].url, /\/threads\/61\/assignees$/)
    assert.equal(seen[1].init.method, "PUT")
    assert.deepEqual(JSON.parse(String(seen[1].init.body)), { user_id: 12, note: null, remind: false })
    assert.match(seen[2].url, /\/linkables\?q=sara$/)
    assert.match(seen[3].url, /\/threads\/61\/links$/)
    assert.deepEqual(JSON.parse(String(seen[3].init.body)), { kind: "claim", ref: "draft:INV-9", later: true })
  })
})
