import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { MODULES } from "../../src/config/modules.ts"
import { placeholderSection, placeholderSections } from "../../src/lib/placeholder-sections.ts"

const on = () => true
const off = () => false
const unbuilt = [{ id: "lab", href: "/lab", icon: "category", labelKey: "lab", built: false }] as const

describe("placeholder addresses (/[section])", () => {
  it("sends /profile to Settings > My account", () => {
    assert.deepEqual(placeholderSection("profile", MODULES, on), { kind: "redirect", href: "/settings/account" })
  })

  it("does not serve /help: it is its own module", () => {
    assert.equal(placeholderSection("help", MODULES, on), null)
    assert.equal(placeholderSections(MODULES).includes("help"), false)
  })

  it("serves no built module and no unknown address", () => {
    for (const m of MODULES.filter((x) => x.built)) assert.equal(placeholderSection(m.href.slice(1), MODULES, on), null)
    for (const s of ["nothing", "", "constructor", "toString"]) assert.equal(placeholderSection(s, MODULES, on), null)
  })

  it("shows the card of a module that isn't built, and not found when that module is off for the branch", () => {
    assert.deepEqual(placeholderSections([...unbuilt]), ["lab", "profile"])
    assert.deepEqual(placeholderSection("lab", [...unbuilt], on), { kind: "module", id: "lab", icon: "category", labelKey: "lab" })
    assert.equal(placeholderSection("lab", [...unbuilt], off), null)
  })
})
