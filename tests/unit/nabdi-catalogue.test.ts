import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ApiClinicFormLists } from "../../src/lib/api/index.ts"
import { NABDI_SPECIALTIES, nabdiFromApi, nabdiGroups, searchNabdi, staffLabelOf } from "../../src/lib/data/nabdi-specialties.ts"

/** The catalogue as the API sends it: four categories, in Nabdi's order. */
const CATEGORY: Record<string, "medicine" | "dentistry" | "dermatology"> = { medicine: "medicine", dentistry: "dentistry", "dermatology-and-beauty": "dermatology" }
const rows: ApiClinicFormLists["specialties"] = NABDI_SPECIALTIES.map((s, i) => ({ id: 100 + i, code: s.code, category: CATEGORY[s.categorySlug] ?? "therapy", sort: s.sort, name_en: s.nameEn, name_ar: s.nameAr }))
const list = nabdiFromApi(rows)

describe("the specialty catalogue of the API in the picker", () => {
  it("has the four groups with their sizes and order", () => {
    assert.deepEqual(
      nabdiGroups(list).map((g) => [g.nameEn, g.items.length]),
      [["Medicine", 24], ["Dentistry", 1], ["Dermatology & beauty", 1], ["Therapy", 6]]
    )
    assert.deepEqual(nabdiGroups([...list].reverse()).flatMap((g) => g.items.map((s) => s.code)), NABDI_SPECIALTIES.map((s) => s.code))
  })

  it("is the same with the sample catalogue", () => {
    assert.deepEqual(nabdiGroups().map((g) => g.items.map((s) => s.code)), nabdiGroups(list).map((g) => g.items.map((s) => s.code)))
  })

  it("searches the names of the API in English and Arabic", () => {
    const codes = (q: string) => searchNabdi(q, list).map((s) => s.code)
    assert.deepEqual(codes("DENT"), ["DEN"])
    assert.deepEqual(codes("طب الاسره"), ["MED-FM"], "alef and teh marbuta forms")
    assert.deepEqual(codes("الأُسْرَة"), ["MED-FM"], "diacritics")
    assert.deepEqual(codes("orthopedics"), [])
    assert.equal(codes("  ").length, 32)
    const renamed = nabdiFromApi([{ ...rows[14], name_ar: "طب العائلة" }])
    assert.equal(searchNabdi("العائلة", renamed).length, 1, "a linked row keeps the group's own Arabic name")
  })

  it("names the staff of a clinic from its code", () => {
    assert.deepEqual(["PT", "OT", "SLP", "MED-NUT", "ALT", "MED-CARD", null].map(staffLabelOf), ["therapists", "therapists", "therapists", "dietitians", "practitioners", "doctors", "doctors"])
  })
})
