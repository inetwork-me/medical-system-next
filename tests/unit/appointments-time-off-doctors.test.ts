import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { loadTimeOffDoctors } from "../../src/modules/appointments/schedules/time-off-doctors.ts"

/** A branch of `total` doctors, 100 to a page; the doctor with id `mine` is the signed-in user. */
const server = (total: number, mine = 0) => async (n: number) => {
  const from = (n - 1) * 100
  const data = Array.from({ length: Math.max(0, Math.min(100, total - from)) }, (_, i) => ({ id: from + i + 1, name_en: `Dr ${from + i + 1}`, name_ar: `د ${from + i + 1}`, mine: from + i + 1 === mine, clinic: null }))
  return { data, meta: { last_page: Math.max(1, Math.ceil(total / 100)) } }
}

describe("Add time off doctors", () => {
  it("offers a doctor beyond the first page (the Schedules page shows 30 at a time)", async () => {
    const list = await loadTimeOffDoctors(server(250), true)
    assert.equal(list.length, 250)
    assert.ok(list.some((d) => d.id === 250))
  })

  it("gives someone who may not approve their own row only, even when it is on a later page", async () => {
    const list = await loadTimeOffDoctors(server(250, 233), false)
    assert.deepEqual(list.map((d) => d.id), [233])
  })
})
