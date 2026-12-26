import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { getPatientMsgCounts, listPatientThreads, openPatientThread, searchPatientsToMessage, type ApiPatientThreadRow } from "../../src/lib/api/messages-patients.ts"
import * as calls from "../../src/lib/api/messages-patients.ts"
import { dialogErrors, fillPatientTemplate, localNumber, mergeFirstPage, riyadhIso } from "../../src/modules/messages/patient-live-rules.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function stub(body: unknown) {
  const seen: { url: string; init: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url: String(url), init })
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

const row = (id: number, minute: number): ApiPatientThreadRow => ({
  id,
  patient: { id, mrn: `MRN-${id}`, name_en: "Made Up", name_ar: "اسم", sex: "f" },
  channel: "sms",
  last_text: "x",
  last_at: `2026-11-16T07:${String(minute).padStart(2, "0")}:00+00:00`,
  last_state: "read",
  needs_action: false,
})

describe("patient messages calls (MSG-11)", () => {
  it("reads the list, the next page, the counts, a conversation and the patient search, and never writes", async () => {
    const seen = stub({ data: [], meta: {} })
    await listPatientThreads({ filter: "all", q: "", limit: 30 })
    await listPatientThreads({ filter: "failed", q: "050 318", cursor: "1766221200_61", limit: 30 })
    await getPatientMsgCounts()
    await openPatientThread(61)
    await searchPatientsToMessage("MRN-1")
    assert.match(seen[0].url, /\/api\/messages\/patient-threads\?filter=all&limit=30$/)
    assert.deepEqual(Object.fromEntries(new URL(seen[1].url, "http://x").searchParams), { filter: "failed", q: "050 318", cursor: "1766221200_61", limit: "30" })
    assert.match(seen[2].url, /\/patient-threads\/counts$/)
    assert.match(seen[3].url, /\/patient-threads\/61$/)
    assert.match(seen[4].url, /\/patient-search\?q=MRN-1$/)
    assert.equal(new Set(seen.map((s) => s.init.method)).size, 1)
    assert.equal(seen[0].init.method, "GET")
    assert.deepEqual(Object.keys(calls).sort(), ["getPatientMsgCounts", "listPatientThreads", "openPatientThread", "searchPatientsToMessage"], "there is no call that sends")
  })
})

describe("filling a template (MSG-11)", () => {
  const template = { text_en: "Hi {first_name}, {clinic} with {doctor} on {date} at {time}. {clinic}!", text_ar: "هلا {first_name}، {clinic} مع {doctor} يوم {date} الساعة {time}." }
  const reem = { name_en: "Reem Al-Otaibi", name_ar: "ريم العتيبي" }
  // 21:30 UTC is already the next day in Riyadh.
  const appointment = { at: "2026-11-16T21:30:00+00:00", clinic_en: "Cardiology", clinic_ar: "القلب", doctor_en: "Dr. Khaled", doctor_ar: "د. خالد" }
  const day = (iso: string, lang: string) => `${lang}:${iso.slice(0, 10)}`

  it("uses the language of the patient and the next appointment in Riyadh time", () => {
    assert.equal(fillPatientTemplate(template, { ...reem, language: "en" }, appointment, day), "Hi Reem, cardiology with Dr. Khaled on en:2026-11-17 at 00:30. cardiology!")
    assert.equal(fillPatientTemplate(template, { ...reem, language: "ar" }, appointment, day), "هلا ريم، القلب مع د. خالد يوم ar:2026-11-17 الساعة 00:30.")
  })

  it("says the clinic and the doctor in general words without an appointment, and never leaves a field name", () => {
    assert.equal(fillPatientTemplate(template, { ...reem, language: "en" }, null, day), "Hi Reem, the clinic with the doctor on  at . the clinic!")
    assert.doesNotMatch(fillPatientTemplate(template, { ...reem, language: "ar" }, null, day), /[{}]/)
  })

  it("puts a name in as it is, whatever signs it holds", () => {
    assert.match(fillPatientTemplate(template, { name_en: "$& {date}", name_ar: "", language: "en" }, null, day), /^Hi \$&,/)
  })
})

describe("the list and the window (MSG-11)", () => {
  it("shows times in Riyadh and mobiles local", () => {
    assert.equal(riyadhIso("2026-11-16T07:35:00+00:00"), "2026-11-16T10:35")
    assert.equal(localNumber("+966 50 318 6604"), "0503186604")
    assert.equal(localNumber(null), "")
  })

  it("puts a first page read again before the older rows, each conversation once", () => {
    const shown = [row(1, 9), row(2, 8), row(3, 7), row(4, 6)]
    // 4 got a new message.
    assert.deepEqual(mergeFirstPage(shown, [row(4, 20), row(1, 9)], true).map((x) => x.id), [4, 1, 2, 3])
    assert.deepEqual(mergeFirstPage(shown, [row(4, 20)], false).map((x) => x.id), [4], "the server has no more: only what it sent")
  })

  it("asks for a patient and a message", () => {
    assert.deepEqual(dialogErrors(null, "  "), { patient: true, message: true })
    assert.deepEqual(dialogErrors({ id: 1 }, "x"), { patient: false, message: false })
  })
})
