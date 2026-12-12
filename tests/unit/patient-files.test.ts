import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { ApiError } from "../../src/lib/api/errors.ts"
import { fetchPatientFile, listPatientFiles, uploadPatientFile } from "../../src/lib/api/patient-files.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function stub(status: number, body: unknown): string[] {
  const seen: string[] = []
  globalThis.fetch = (async (url: string) => {
    seen.push(url)
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

describe("patient files calls", () => {
  it("asks for one page of the patient's files", async () => {
    const seen = stub(200, { data: [], meta: {} })
    await listPatientFiles("7", "all", 1, 20)
    const url = new URL(seen[0], "http://x")
    assert.equal(url.pathname, "/api/patients/7/files")
    assert.equal(url.searchParams.get("page"), "1")
    assert.equal(url.searchParams.get("per_page"), "20")
    assert.equal(url.searchParams.has("category"), false)
  })

  it("sends the chip to the server", async () => {
    const seen = stub(200, { data: [], meta: {} })
    await listPatientFiles("7", "documents", 2, 20)
    const url = new URL(seen[0], "http://x")
    assert.equal(url.searchParams.get("category"), "documents")
    assert.equal(url.searchParams.get("page"), "2")
  })

  it("fetches the bytes of a file with the purpose", async () => {
    const seen = stub(200, "%PDF-1.4")
    const blob = await fetchPatientFile("7", 41, "view")
    const url = new URL(seen[0], "http://x")
    assert.equal(url.pathname, "/api/patients/7/files/41/download")
    assert.equal(url.searchParams.get("purpose"), "view")
    assert.equal(blob.size, 8)
  })

  it("surfaces a file the user may not open as a 404", async () => {
    stub(404, { message: "Not found" })
    await assert.rejects(listPatientFiles("7", "all", 1, 20), (e: unknown) => e instanceof ApiError && e.status === 404)
  })

  it("posts the category and the file as a form, never as JSON", () => {
    let sent: unknown = null
    class FakeXhr {
      upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null }
      status = 201
      responseText = JSON.stringify({ data: [] })
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      onabort: (() => void) | null = null
      headers: Record<string, string> = {}
      method = ""
      url = ""
      open(method: string, url: string) {
        this.method = method
        this.url = url
      }
      setRequestHeader(k: string, v: string) {
        this.headers[k] = v
      }
      getResponseHeader() {
        return null
      }
      send(body: unknown) {
        sent = body
        this.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 })
        this.onload?.()
      }
      abort() {}
    }
    const real = (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest
    ;(globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = FakeXhr
    const progress: number[] = []
    return uploadPatientFile("7", "consent", new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" }), (p) => progress.push(p)).then(() => {
      ;(globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = real
      assert.ok(sent instanceof FormData)
      assert.equal((sent as FormData).get("category"), "consent")
      assert.ok((sent as FormData).get("files[0]") instanceof File)
      assert.deepEqual(progress, [50])
    })
  })
})
