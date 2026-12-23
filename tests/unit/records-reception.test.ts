import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { ApiError } from "../../src/lib/api/errors.ts"
import { exportReceptionList, getReceptionList, logReceptionCallFor, printReceptionList } from "../../src/lib/api/records-reception.ts"
import { appendRows, localMobile, reloadSize, taskFromParam } from "../../src/modules/records/reception-rules.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

type Seen = { url: string; init: RequestInit }
function stub(body: unknown, status = 200): Seen[] {
  const seen: Seen[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url: String(url), init })
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

describe("reception list calls (REC-05)", () => {
  it("opens the newest list without an id and one list with it, page by page", async () => {
    const seen = stub({ data: [], meta: { task: null } })
    await getReceptionList(null, { filter: "all", q: "" }, 1, 6)
    await getReceptionList(7, { filter: "no_answer", q: "+966 55" }, 2, 6)
    assert.match(seen[0].url, /\/api\/records\/reception-tasks\/latest\?filter=all&page=1&per_page=6$/)
    assert.match(seen[1].url, /\/api\/records\/reception-tasks\/7\?/)
    assert.deepEqual(Object.fromEntries(new URL(seen[1].url, "http://x").searchParams), { filter: "no_answer", q: "+966 55", page: "2", per_page: "6" })
  })

  it("logs a call with the patient only, prints with a write and exports what is on the screen", async () => {
    const seen = stub({ data: { patient_id: 12, status: "no_answer", calls: 1 } }, 201)
    await logReceptionCallFor(7, 12)
    await printReceptionList(7)
    await exportReceptionList(7, { filter: "to_call", q: "" }, "ar")
    assert.match(seen[0].url, /\/reception-tasks\/7\/calls$/)
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { patient_id: 12 })
    assert.equal(seen[1].init.method, "POST")
    assert.match(seen[1].url, /\/reception-tasks\/7\/print$/)
    assert.match(seen[2].url, /\/reception-tasks\/7\/export\?filter=to_call&locale=ar$/)
  })

  it("tells the page why a call or a print is refused", async () => {
    stub({ code: "already_done" }, 409)
    await assert.rejects(logReceptionCallFor(7, 12), (e: unknown) => e instanceof ApiError && e.status === 409)
    stub({ code: "print_too_large" }, 422)
    await assert.rejects(printReceptionList(7), (e: unknown) => e instanceof ApiError && e.reason === "print_too_large")
  })
})

describe("reception list rules (REC-05)", () => {
  it("reloads the pages on the screen, never more than the API gives", () => {
    assert.deepEqual([0, 1, 6, 7, 18, 48, 90].map(reloadSize), [6, 6, 6, 12, 18, 48, 48])
  })

  it("adds a page without showing a patient twice", () => {
    const row = (id: number) => ({ patient: { id } })
    assert.deepEqual(appendRows([row(1), row(2)], [row(2), row(3)]).map((r) => r.patient.id), [1, 2, 3])
  })

  it("reads the list id of the link", () => {
    assert.deepEqual([null, "", "7", "rt-2026-11"].map(taskFromParam), [null, null, 7, "bad"])
  })

  it("writes a mobile the way reception dials it", () => {
    assert.deepEqual(["0554182290", "+966554182290", "+44 20 7946 0000", null].map(localMobile), ["055 418 2290", "055 418 2290", "+44 20 7946 0000", "—"])
  })
})
