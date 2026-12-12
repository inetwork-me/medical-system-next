import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { createChatRoom, listChatPosts, listChatRooms, markChatRead, openChatPatientCard, postChatText, searchChatPeople } from "../../src/lib/api/messages-chat.ts"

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

describe("staff chat calls (MSG-07)", () => {
  it("reads the rooms and the posts of a room with the cursor in the query", async () => {
    const seen = stub({ data: [], meta: { unread: 0, limit: 200, has_more: false, room_id: 7 } })
    await listChatRooms()
    await listChatPosts(7, { after: 40, limit: 50 })
    await listChatPosts(7, { before: 12 })
    assert.match(seen[0].url, /\/api\/messages\/chat\/rooms$/)
    assert.match(seen[1].url, /\/rooms\/7\/posts\?after=40&limit=50$/)
    assert.match(seen[2].url, /\/rooms\/7\/posts\?before=12$/)
  })

  it("writes with POST and a JSON body", async () => {
    const seen = stub({ data: {}, meta: {} })
    await postChatText(7, "hello")
    await markChatRead(7)
    await createChatRoom({ kind: "group", name: "Ward", people: [2, 3], patients_allowed: true })
    await openChatPatientCard(9, 7)
    assert.equal(seen.map((s) => s.init.method).join(","), "POST,POST,POST,POST")
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { text: "hello" })
    assert.deepEqual(JSON.parse(String(seen[2].init.body)), { kind: "group", name: "Ward", people: [2, 3], patients_allowed: true })
    assert.deepEqual(JSON.parse(String(seen[3].init.body)), { room_id: 7 })
    assert.match(seen[3].url, /\/patient-cards\/9\/open$/)
  })

  it("searches the people of the branch by the typed words", async () => {
    const seen = stub({ data: [] })
    await searchChatPeople("sara")
    assert.match(seen[0].url, /\/people\?q=sara$/)
  })
})
