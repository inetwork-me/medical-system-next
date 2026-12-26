import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { readFileSync } from "node:fs"

import { exportAppointmentReport, getAppointmentReport, warnRepeatNoShow } from "../../src/lib/api/appointment-report.ts"
import { axisOf, csvRows, hoursOf, peak, percent, percentChange, riyadhTime, signedDiff, topWeekdays, trend } from "../../src/modules/appointments/reports/figures.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

describe("appointment report api", () => {
  it("asks for one report with every filter in one request", async () => {
    const urls: string[] = []
    globalThis.fetch = (async (url: string) => {
      urls.push(url)
      return new Response(JSON.stringify({ data: { report: "no-shows", building: true, figures: null } }), { status: 200, headers: { "Content-Type": "application/json" } })
    }) as typeof fetch
    const res = await getAppointmentReport("no-shows", { period: "previous", clinic: "all", doctor: "12" })
    assert.equal(urls.length, 1)
    const url = new URL(urls[0], "http://x.test")
    assert.equal(url.pathname, "/api/appointments/reports/no-shows")
    assert.deepEqual(Object.fromEntries(url.searchParams), { period: "previous", clinic_id: "all", doctor_id: "12" })
    assert.equal(res.data.building, true)
  })

  it("sends the page of the table, the filters and language of the file, and the patient of a warning", async () => {
    const calls: [string, RequestInit | undefined][] = []
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push([url, init])
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })
    }) as typeof fetch
    await getAppointmentReport("no-shows", { period: "latest", clinic: "all", doctor: "all", page: 3 })
    await exportAppointmentReport("waiting-time", { period: "earliest", clinic: "4", doctor: "all" }, "ar")
    await warnRepeatNoShow(77)
    const urls = calls.map(([u]) => new URL(u, "http://x.test"))
    assert.equal(urls[0].searchParams.get("page"), "3")
    assert.equal(urls[1].pathname, "/api/appointments/reports/waiting-time/export")
    assert.deepEqual(Object.fromEntries(urls[1].searchParams), { period: "earliest", clinic_id: "4", doctor_id: "all", locale: "ar" })
    assert.equal(urls[2].pathname, "/api/appointments/reports/no-shows/warnings")
    assert.deepEqual([calls[2][1]?.method, calls[2][1]?.body], ["POST", '{"patient_id":77}'])
  })
})

describe("appointment report figures", () => {
  it("writes a change with its sign and says nothing when a side is unknown", () => {
    assert.equal(signedDiff(6.2, 7.3), "−1.1")
    assert.equal(signedDiff(16, 13), "+3")
    assert.equal(signedDiff(5, 5), "0")
    assert.equal(signedDiff(null, 5), undefined)
    assert.equal(signedDiff(5, null), undefined)
    assert.equal(percentChange(106, 100), "+6%")
    assert.equal(percentChange(50, 100), "−50%")
    assert.equal(percentChange(5, 0), undefined)
    assert.equal(percent(null), "—")
    assert.equal(percent(0), "0%")
  })

  it("colours a change by whether more is better", () => {
    assert.equal(trend(6, 7, "down"), "success")
    assert.equal(trend(8, 7, "down"), "warning")
    assert.equal(trend(8, 7, "up"), "success")
    assert.equal(trend(7, 7, "up"), "neutral")
    assert.equal(trend(null, 7, "up"), "neutral")
  })

  it("makes an axis of even steps that holds every value", () => {
    assert.deepEqual(axisOf([3, 9], 12), { vmax: 12, ticks: [12, 9, 6, 3, 0] })
    assert.deepEqual(axisOf([], 20), { vmax: 20, ticks: [20, 15, 10, 5, 0] })
    for (const max of [1, 13, 41, 137, 999, 4321]) {
      const a = axisOf([max], 12)
      assert.ok(a.vmax >= max)
      assert.equal(new Set(a.ticks).size, 5)
      assert.ok(a.ticks.every(Number.isInteger))
    }
  })

  it("finds the peak and the highest weekdays from the data", () => {
    assert.equal(peak([1, 4, 4]), 1)
    assert.equal(peak([0, null, 0]), undefined)
    assert.deepEqual(topWeekdays([2, null, 0, 1, 8, null, 9]), [6, 4])
    assert.deepEqual(topWeekdays([0, 3, 0, 0, 0, null, 0]), [1])
    assert.deepEqual(topWeekdays([0, 0, null]), [])
  })

  it("shows hours and Riyadh times", () => {
    assert.equal(hoursOf(90), 1.5)
    assert.equal(hoursOf(100), 1.7)
    assert.equal(riyadhTime("2026-12-01T22:30:00+00:00"), "01:30")
    assert.equal(riyadhTime(null), "—")
  })
})

describe("csvRows", () => {
  it("counts the rows under the header, also with line breaks and quotes inside a cell", () => {
    assert.equal(csvRows("\ufeffDoctor,Booked\n"), 0)
    assert.equal(csvRows("\ufeffDoctor,Booked\nDr. A,3\nDr. B,0\n"), 2)
    assert.equal(csvRows('Doctor,Booked\n"Dr. ""A""\nNorth, wing",3\n'), 1)
    assert.equal(csvRows(""), 0)
  })
})

describe("appointment report page", () => {
  const page = readFileSync(new URL("../../src/modules/appointments/reports/live-report.tsx", import.meta.url), "utf8")

  it("never reads the sample figures", () => {
    assert.doesNotMatch(page, /from "\.\/data"|from "\.\.\/data"|lib\/mock|\.\.\/store"/)
  })

  it("has every text in both languages with the same arguments", () => {
    const read = (l: string) => JSON.parse(readFileSync(new URL(`../../messages/${l}/appointments.json`, import.meta.url), "utf8")).reports
    const [en, ar] = [read("en"), read("ar")]
    const at = (o: Record<string, unknown>, path: string) => path.split(".").reduce<unknown>((x, k) => (x as Record<string, unknown> | undefined)?.[k], o)
    const args = (s: unknown) => [...String(s).matchAll(/\{(\w+)/g)].map((m) => m[1]).sort()
    for (const key of ["loadFailed", "loadFailedText", "noShows.byDayTopTwo", "noShows.byDayTopOne", "noShows.reason.mistake", "noShows.warnFailed", "noShows.warnFailedText", "waiting.kLongestPeriod", "waiting.longestSubPeriod"]) {
      assert.equal(typeof at(en, key), "string", key)
      assert.equal(typeof at(ar, key), "string", key)
      assert.deepEqual(args(at(en, key)), args(at(ar, key)), key)
    }
  })
})
