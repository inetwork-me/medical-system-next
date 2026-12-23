import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { createMsgTemplate, listMsgSignatures, listMsgTemplates, saveMsgSignature, updateMsgTemplate } from "../../src/lib/api/messages-templates.ts"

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

describe("template and signature calls (MSG-03)", () => {
  it("reads a page of the list, and a filter with a search", async () => {
    const seen = stub({ data: [], meta: { page: 1, per_page: 25, total: 0, counts: { all: 0, patients: 0, partners: 0, staff: 0 } } })
    await listMsgTemplates({ audience: "all", q: "", page: 1 })
    await listMsgTemplates({ audience: "patients", q: "موعد 100%", page: 2 })
    assert.match(seen[0].url, /\/api\/messages\/templates\?audience=all&page=1$/)
    assert.deepEqual(Object.fromEntries(new URL(seen[1].url, "http://x").searchParams), { audience: "patients", q: "موعد 100%", page: "2" })
  })

  it("adds and changes a template with the fields the API accepts", async () => {
    const seen = stub({ data: {} })
    const body = { name_en: "Reminder", name_ar: "تذكير", audience: "patients" as const, channels: ["sms" as const], text_en: "Hi {first_name}", text_ar: "هلا {first_name}" }
    await createMsgTemplate(body)
    await updateMsgTemplate(7, body)
    assert.deepEqual(seen.map((s) => `${s.init.method} ${new URL(s.url, "http://x").pathname}`), ["POST /api/messages/templates", "PUT /api/messages/templates/7"])
    assert.deepEqual(JSON.parse(String(seen[1].init.body)), body)
  })

  it("reads the signatures and saves one", async () => {
    const seen = stub({ data: [] })
    await listMsgSignatures()
    await saveMsgSignature("mailbox-3", { lines_en: ["Team"], lines_ar: ["الفريق"], logo: true, on_replies: false })
    assert.match(seen[0].url, /\/api\/messages\/signatures$/)
    assert.match(seen[1].url, /\/api\/messages\/signatures\/mailbox-3$/)
    assert.equal(seen[1].init.method, "PUT")
    assert.deepEqual(JSON.parse(String(seen[1].init.body)), { lines_en: ["Team"], lines_ar: ["الفريق"], logo: true, on_replies: false })
  })
})
