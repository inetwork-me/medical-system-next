import assert from "node:assert/strict"
import { test } from "node:test"
import { brandingFromApi, NO_BRANDING } from "../../src/lib/hospital-branding.ts"

const FULL = { name_en: "Test Hospital", name_ar: "مستشفى الاختبار", short_en: "Test", short_ar: "اختبار", logo_url: "/api/settings/organisation/logo?v=1" }

test("the names and logo come from the server answer", () => {
  const b = brandingFromApi(FULL)
  assert.deepEqual(b.name, { en: "Test Hospital", ar: "مستشفى الاختبار" })
  assert.deepEqual(b.short, { en: "Test", ar: "اختبار" })
  assert.equal(b.logo, "/api/settings/organisation/logo?v=1")
})

test("an empty Arabic name falls back to the English one, and a missing logo is undefined", () => {
  const b = brandingFromApi({ ...FULL, name_ar: "", short_ar: "", logo_url: null })
  assert.equal(b.name.ar, "Test Hospital")
  assert.equal(b.short.ar, "Test")
  assert.equal(b.logo, undefined)
})

test("a hospital with no short name shows its name", () => {
  const b = brandingFromApi({ ...FULL, short_en: "", short_ar: "" })
  assert.equal(b.short.en, "Test Hospital")
  assert.equal(b.short.ar, "مستشفى الاختبار")
})

test("no branding is blank, never the sample hospital", () => {
  assert.equal(NO_BRANDING.name.en, "")
  assert.equal(NO_BRANDING.logo, undefined)
})
