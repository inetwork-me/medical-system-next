import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { getWaitingRoom } from "../../src/lib/api/appointments-waiting.ts"
import { minutesSince } from "../../src/modules/appointments/waiting/timer.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

describe("waiting room api", () => {
  it("reads the board in one request and asks for all of Done only when wanted", async () => {
    const urls: string[] = []
    globalThis.fetch = (async (url: string) => {
      urls.push(url)
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })
    }) as typeof fetch
    await getWaitingRoom(false)
    await getWaitingRoom(true)
    assert.deepEqual(urls, ["/api/appointments/waiting-room", "/api/appointments/waiting-room?done=all"])
    // The page's own refresh says so; an opening never does (D242).
    await getWaitingRoom(false, undefined, true)
    await getWaitingRoom(true, undefined, true)
    assert.deepEqual(urls.slice(2), ["/api/appointments/waiting-room?refresh=1", "/api/appointments/waiting-room?done=all&refresh=1"])
  })
})

describe("waiting room timer", () => {
  const now = Date.parse("2026-11-16T10:40:30+03:00")

  it("counts whole minutes on the server's clock", () => {
    assert.equal(minutesSince("2026-11-16T07:25:00+00:00", now), 15)
    assert.equal(minutesSince("2026-11-16T07:40:00+00:00", now), 0)
  })

  it("never goes below zero and has no timer without a time", () => {
    assert.equal(minutesSince("2026-11-16T07:45:00+00:00", now), 0)
    assert.equal(minutesSince(null, now), undefined)
  })
})
