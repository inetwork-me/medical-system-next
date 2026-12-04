import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { api, setForbiddenHandler } from "../../src/lib/api/client.ts"
import { changeOwnerGroupPlan, getOwnerGroup, setOwnerBranchLimit, setOwnerGroupModules, startOwnerTask, updateOwnerGroup } from "../../src/lib/api/owner.ts"
import { modulesOff, sameKeys, sizeParts, storagePercent, taskOpen } from "../../src/lib/owner-group.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
  setForbiddenHandler(null)
})

type Seen = { url: string; init: RequestInit }
function stub(status: number, body: unknown): Seen[] {
  const seen: Seen[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, init })
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

describe("size and storage helpers", () => {
  it("picks the unit that keeps the number short", () => {
    assert.deepEqual(sizeParts(512), { value: 0.5, unit: "kb" })
    assert.deepEqual(sizeParts(5 * 1024 ** 2), { value: 5, unit: "mb" })
    assert.deepEqual(sizeParts(1.5 * 1024 ** 3), { value: 1.5, unit: "gb" })
    assert.deepEqual(sizeParts(250 * 1024 ** 3), { value: 250, unit: "gb" })
    assert.deepEqual(sizeParts(2 * 1024 ** 4), { value: 2, unit: "tb" })
  })

  it("gives the share of the quota, capped, or null without a quota", () => {
    assert.equal(storagePercent(50, 200), 25)
    assert.equal(storagePercent(500, 200), 100)
    assert.equal(storagePercent(5, null), null)
    assert.equal(storagePercent(5, 0), null)
  })
})

describe("tasks and modules", () => {
  it("keeps asking only while a task is queued or running", () => {
    const t = (state: "queued" | "running" | "done" | "failed") => ({ id: "1", kind: "migrations" as const, state, step: null, ran: 0, finished_at: null })
    assert.equal(taskOpen(null), false)
    assert.equal(taskOpen(t("queued")), true)
    assert.equal(taskOpen(t("running")), true)
    assert.equal(taskOpen(t("done")), false)
    assert.equal(taskOpen(t("failed")), false)
  })

  it("lists the switched-off modules and compares sets", () => {
    const rows = [
      { key: "dashboard" as const, on: true, locked: true },
      { key: "lab" as const, on: false, locked: false },
      { key: "billing" as const, on: true, locked: false },
      { key: "eyes_dental" as const, on: false, locked: false },
    ]
    assert.deepEqual(modulesOff(rows), ["lab", "eyes_dental"])
    assert.equal(sameKeys(["lab", "billing"], ["billing", "lab"]), true)
    assert.equal(sameKeys(["lab"], ["lab", "billing"]), false)
  })
})

describe("owner group calls", () => {
  it("reads a group and sends each write to its own route", async () => {
    const group = { id: "g 1" }
    const seen = stub(200, { group, task: { id: "t" }, invoice: null })

    assert.deepEqual(await getOwnerGroup("g 1"), group)
    await updateOwnerGroup("g 1", { name_en: "A", name_ar: "ب", email: "a@made-up.test" })
    await changeOwnerGroupPlan("g 1", "pro", "yearly")
    await setOwnerBranchLimit("g 1", null)
    await setOwnerGroupModules("g 1", ["lab"])
    await startOwnerTask("g 1", "migrations")
    await startOwnerTask("g 1", "storage")

    const calls = seen.map((s) => `${s.init.method} ${new URL(s.url, "http://x").pathname}`)
    assert.deepEqual(calls, [
      "GET /api/admin/tenants/g%201",
      "PUT /api/admin/tenants/g%201",
      "POST /api/admin/tenants/g%201/plan",
      "PUT /api/admin/tenants/g%201/branch-limit",
      "PUT /api/admin/tenants/g%201/modules",
      "POST /api/admin/tenants/g%201/run-migrations",
      "POST /api/admin/tenants/g%201/recalculate-storage",
    ])
    assert.deepEqual(JSON.parse(String(seen[2].init.body)), { plan_id: "pro", billing: "yearly" })
    assert.deepEqual(JSON.parse(String(seen[3].init.body)), { branch_limit: null })
    assert.deepEqual(JSON.parse(String(seen[4].init.body)), { off: ["lab"] })
  })

  it("types an unknown group as not_found", async () => {
    stub(404, { message: "Not found" })
    await assert.rejects(api.get("/api/admin/tenants/none"), (e: { code?: string }) => e.code === "not_found")
  })
})
