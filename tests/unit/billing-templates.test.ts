import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import {
  createContractTemplate,
  createContractTemplateVersion,
  duplicateContractTemplate,
  getContractTemplateVersion,
  listContractTemplates,
  type ApiContractTemplateRow,
} from "../../src/lib/api/billing-templates.ts"
import { appendTemplateRows, draftableKinds, parseTemplateKey, templateKey, templateSources } from "../../src/modules/billing/templates-rules.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function record() {
  const calls: { method: string; url: string; body: unknown }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return new Response(JSON.stringify({ data: [], meta: {} }), { status: 200, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return calls
}

const row = (id: number, version: number, status: "published" | "draft"): ApiContractTemplateRow => ({
  id,
  version,
  kind: "partner",
  name: { en: `T${id}`, ar: `ن${id}` },
  status,
  clauses: 8,
  used: 0,
  at: "2026-11-03",
  by: "Test Person",
})

describe("contract templates page (BIL-11)", () => {
  it("sends the type, the search and the page, and leaves out what is not set", async () => {
    const calls = record()
    await listContractTemplates({ kind: "all", q: "", page: 1 })
    await listContractTemplates({ kind: "staff", q: "nurse", page: 2 })
    assert.match(calls[0].url, /\/api\/billing\/templates\?page=1$/)
    assert.match(calls[1].url, /\/api\/billing\/templates\?kind=staff&q=nurse&page=2$/)
  })

  it("calls the version, create, new version and duplicate endpoints", async () => {
    const calls = record()
    await getContractTemplateVersion(12, 3)
    await createContractTemplate({ name: "Home visits", kind: "partner", languages: "both", from: null })
    await createContractTemplateVersion(12)
    await duplicateContractTemplate(12)
    assert.deepEqual(
      calls.map((c) => `${c.method} ${c.url.slice(c.url.indexOf("/api/"))}`),
      ["GET /api/billing/templates/12/versions/3", "POST /api/billing/templates", "POST /api/billing/templates/12/versions", "POST /api/billing/templates/12/duplicate"]
    )
    assert.deepEqual(calls[1].body, { name: "Home visits", kind: "partner", languages: "both", from: null })
  })

  it("reads the row key of the address and refuses anything else", () => {
    assert.deepEqual(parseTemplateKey(templateKey(12, 3)), { id: 12, version: 3 })
    for (const bad of [null, "", "12", "12@", "@3", "0@1", "12@0", "partner-reference-lab@3", "12@3/../4", " 12@3"]) assert.equal(parseTemplateKey(bad), null)
  })

  it("lets HR add staff templates and finance partner and insurer ones", () => {
    const kinds = (...held: string[]) => draftableKinds((p) => held.includes(p))
    assert.deepEqual(kinds("billing.templates.view", "billing.templates.create", "billing.templates.draft_staff"), ["staff"])
    assert.deepEqual(kinds("billing.templates.create", "billing.templates.draft_insurer", "billing.templates.draft_partner"), ["partner", "insurer"])
    // The signatory only reads; a type without the create grant adds nothing.
    assert.deepEqual(kinds("billing.templates.view"), [])
    assert.deepEqual(kinds("billing.templates.view", "billing.templates.draft_staff"), [])
  })

  it("adds the next page once, keeping a template's published and draft rows apart", () => {
    const out = appendTemplateRows([row(1, 2, "published"), row(1, 3, "draft")], [row(1, 3, "draft"), row(2, 1, "draft")])
    assert.deepEqual(out.map((r) => templateKey(r.id, r.version)), ["1@2", "1@3", "2@1"])
  })

  it("offers each template to copy once, by its published version when it has one", () => {
    const out = templateSources([row(1, 2, "published"), row(1, 3, "draft"), row(2, 1, "draft"), row(3, 4, "draft"), row(3, 3, "published")])
    assert.deepEqual(out.map((r) => templateKey(r.id, r.version)), ["1@2", "2@1", "3@3"])
  })
})
