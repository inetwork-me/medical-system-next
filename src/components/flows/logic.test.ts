import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import {
  advanceRun,
  backRun,
  canPressNext,
  clickCompletes,
  flowAvailable,
  flowForArticle,
  flowsByModule,
  flowsForScreen,
  isFilled,
  matchRoute,
  onMissing,
  progress,
  restoreRun,
  pillSpot,
  placeCard,
  dockSide,
  showRing,
  stepAside,
  targetSelector,
  type Env,
  type FlowDef,
  type Run,
} from "./logic"
import { FLOWS } from "./registry"

const ALL_ON: Env = { moduleOn: () => true, tabOn: () => true, can: () => true }

const F: FlowDef = {
  id: "demo.task",
  ns: "demo",
  key: "task",
  module: "demo",
  tab: "list",
  perm: "create",
  minutes: 2,
  articles: ["demo-article"],
  steps: [
    { key: "open", route: "/demo", target: "demo-add", advance: { on: "click" } },
    { key: "name", target: "demo-name", advance: { on: "input" } },
    { key: "save", target: "demo-save", advance: { on: "click" } },
    { key: "note", target: "demo-note", advance: { on: "next" }, optional: true },
  ],
}

test("targets: a data-flow name becomes an attribute selector; raw selectors pass through", () => {
  assert.equal(targetSelector("ph-search"), '[data-flow="ph-search"]')
  assert.equal(targetSelector('[data-flow="ph-view"] [value="expired"]'), '[data-flow="ph-view"] [value="expired"]')
  assert.equal(targetSelector(".x"), ".x")
})

test("routes match the path (trailing slash ignored) and every query pair asked for", () => {
  assert.ok(matchRoute("/pharmacy/batches", "", "/pharmacy/batches"))
  assert.ok(matchRoute("/pharmacy/batches/", "?x=1", "/pharmacy/batches"))
  assert.ok(!matchRoute("/pharmacy", "", "/pharmacy/batches"))
  assert.ok(matchRoute("/pharmacy/products/product", "?id=amlodipine-5&tab=a", "/pharmacy/products/product?id=amlodipine-5"))
  assert.ok(!matchRoute("/pharmacy/products/product", "?id=other", "/pharmacy/products/product?id=amlodipine-5"))
})

test("filled: text (with an optional pattern), selects without a placeholder, checked boxes", () => {
  assert.ok(!isFilled({ kind: "text", value: "  " }))
  assert.ok(isFilled({ kind: "text", value: "Panadol" }))
  assert.ok(isFilled({ kind: "text", value: "31/12/2027" }, "^\\d{1,2}/\\d{1,2}/\\d{4}$"))
  assert.ok(!isFilled({ kind: "text", value: "31/12" }, "^\\d{1,2}/\\d{1,2}/\\d{4}$"))
  assert.ok(isFilled({ kind: "select", placeholder: false }))
  assert.ok(!isFilled({ kind: "select", placeholder: true }))
  assert.ok(isFilled({ kind: "check", checked: true }))
  assert.ok(!isFilled({ kind: "none" }))
})

test("Next: always on read-only steps, on input steps once filled or when optional, never on action steps", () => {
  assert.ok(canPressNext(F.steps[3], false))
  assert.ok(!canPressNext(F.steps[1], false))
  assert.ok(canPressNext(F.steps[1], true))
  assert.ok(canPressNext({ ...F.steps[1], optional: true }, false))
  assert.ok(!canPressNext(F.steps[0], true))
})

test("a click finishes its own step, or the step before it when that one is filled (fill a field, then press Save)", () => {
  const hits = (want: string) => (t: string) => t === want
  assert.equal(clickCompletes(F.steps, 0, hits("demo-add"), false), 1)
  assert.equal(clickCompletes(F.steps, 0, hits("demo-save"), false), 0)
  assert.equal(clickCompletes(F.steps, 1, hits("demo-save"), true), 2)
  assert.equal(clickCompletes(F.steps, 1, hits("demo-save"), false), 0)
  // The next step isn't a click step (it waits for a dialog to open): the click moves onto it, and its own check takes over.
  const steps = [
    { key: "a", target: "f", advance: { on: "input" as const } },
    { key: "b", target: "open-btn", advance: { on: "open" as const, selector: "[role=dialog]" } },
  ]
  assert.equal(clickCompletes(steps, 0, hits("open-btn"), true), 1)
  assert.equal(clickCompletes(steps, 0, hits("open-btn"), false), 0)
  // A read-only step before a "gone" step.
  assert.equal(clickCompletes([{ key: "r", advance: { on: "next" } }, { key: "s", target: "save", advance: { on: "gone" } }], 0, hits("save"), false), 1)
})

test("filled: a different option on a prefilled select is a change the runner can see", () => {
  const a = JSON.stringify({ kind: "select", placeholder: false, value: "Riyadh" })
  const b = JSON.stringify({ kind: "select", placeholder: false, value: "Jeddah" })
  assert.notEqual(a, b)
  assert.ok(isFilled({ kind: "select", placeholder: false, value: "Jeddah" }))
})

test("gating: module off, tab off or no permission hides a flow", () => {
  assert.ok(flowAvailable(F, ALL_ON))
  assert.ok(!flowAvailable(F, { ...ALL_ON, moduleOn: () => false }))
  assert.ok(!flowAvailable(F, { ...ALL_ON, tabOn: (_m, t) => t !== "list" }))
  assert.ok(!flowAvailable(F, { ...ALL_ON, can: (_m, a) => a !== "create" }))
  assert.ok(flowAvailable({ ...F, tab: undefined, perm: undefined }, { ...ALL_ON, tabOn: () => false, can: (_m, a) => a === "view" }))
})

test("the Help panel lists this module's flows, the current tab's first; the Help center groups them by module", () => {
  const other: FlowDef = { ...F, id: "demo.other", key: "other", tab: "settings" }
  const elsewhere: FlowDef = { ...F, id: "x.y", module: "x" }
  const all = [other, F, elsewhere]
  assert.deepEqual(flowsForScreen(all, ALL_ON, "demo", "list").map((f) => f.id), ["demo.task", "demo.other"])
  assert.deepEqual(flowsForScreen(all, ALL_ON, undefined, undefined), [])
  assert.deepEqual(flowsByModule(all, ALL_ON).map((g) => [g.module, g.flows.length]), [["demo", 2], ["x", 1]])
  assert.equal(flowForArticle(all, ALL_ON, "demo-article")?.id, "demo.other")
  assert.equal(flowForArticle(all, { ...ALL_ON, moduleOn: () => false }, "demo-article"), undefined)
})

test("runs: advance, finish after the last step, back, skip optional targets, wait on missing ones", () => {
  const r: Run = { id: F.id, i: 0, status: "active", startedAt: "" }
  assert.equal(advanceRun(r, F).i, 1)
  assert.deepEqual(advanceRun({ ...r, i: 2 }, F, 2), { ...r, i: 3, status: "done" })
  assert.equal(backRun({ ...r, i: 0 }).i, 0)
  assert.equal(backRun({ ...r, i: 2 }).i, 1)
  assert.equal(onMissing({ ...r, i: 1 }, F).status, "missing")
  assert.equal(onMissing({ ...r, i: 3 }, F).status, "done")
  assert.deepEqual(progress({ ...r, i: 1 }, F), { n: 2, total: 4 })
})

test("a saved run survives a reload, clamped; it ends when the flow is gone or no longer available", () => {
  assert.deepEqual(restoreRun({ id: F.id, i: 9, status: "active", startedAt: "t" }, [F], ALL_ON), { id: F.id, i: 3, status: "active", startedAt: "t" })
  assert.equal(restoreRun({ id: "nope", i: 0 }, [F], ALL_ON), null)
  assert.equal(restoreRun({ id: F.id, i: 0 }, [F], { ...ALL_ON, moduleOn: () => false }), null)
  assert.equal(restoreRun("junk", [F], ALL_ON), null)
})

/* ------------------------------------------------------------------ the registry itself */

const msgs = (locale: string, ns: string) => JSON.parse(readFileSync(new URL(`../../../messages/${locale}/${ns}.json`, import.meta.url), "utf8")) as Record<string, unknown>
const at = (o: unknown, path: string) => path.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), o)

test("every registered flow is well-formed and has its copy in English and Arabic", () => {
  const ids = new Set<string>()
  for (const f of FLOWS) {
    assert.ok(!ids.has(f.id), `duplicate flow id ${f.id}`)
    ids.add(f.id)
    assert.equal(f.id, `${f.module}.${f.key}`, `${f.id}: id is <module>.<key>`)
    assert.ok(f.steps.length > 0, `${f.id}: no steps`)
    assert.ok(f.steps[0].route, `${f.id}: the first step needs a route so the guide can start from anywhere`)
    const keys = new Set<string>()
    for (const s of f.steps) {
      assert.ok(!keys.has(s.key), `${f.id}: duplicate step ${s.key}`)
      keys.add(s.key)
      assert.ok(s.target || s.advance.on === "route" || s.advance.on === "next", `${f.id}.${s.key}: needs a target`)
    }
    for (const locale of ["en", "ar"]) {
      const m = msgs(locale, f.ns)
      for (const k of ["title", "summary", "role", "done"]) assert.equal(typeof at(m, `flows.${f.key}.${k}`), "string", `${locale}/${f.ns}: flows.${f.key}.${k}`)
      for (const s of f.steps) {
        assert.equal(typeof at(m, `flows.${f.key}.steps.${s.key}.title`), "string", `${locale}/${f.ns}: flows.${f.key}.steps.${s.key}.title`)
        assert.equal(typeof at(m, `flows.${f.key}.steps.${s.key}.text`), "string", `${locale}/${f.ns}: flows.${f.key}.steps.${s.key}.text`)
      }
    }
  }
})

test("the guide steps aside for an overlay that doesn't hold the target (picker, dialog, list), not for the target's own dialog", () => {
  const box = { left: 400, top: 150, right: 830, bottom: 750 }
  assert.equal(stepAside([]), false)
  // The birth-date picker opened from a field on the page: aside.
  assert.equal(stepAside([{ box, holdsTarget: false }]), true)
  // A step inside the Change batch dialog: highlight as usual.
  assert.equal(stepAside([{ box, holdsTarget: true }]), false)
  // A select list opened inside that dialog: aside again.
  assert.equal(stepAside([{ box, holdsTarget: true }, { box: { left: 450, top: 300, right: 700, bottom: 500 }, holdsTarget: false }]), true)
})

test("the ring never paints while stepping aside or while the target is covered", () => {
  assert.equal(showRing(true, true, false, false), true)
  assert.equal(showRing(true, true, true, false), false)
  assert.equal(showRing(true, true, false, true), false)
  assert.equal(showRing(true, false, false, false), false)
  assert.equal(showRing(false, true, false, false), false)
})

test("the pill sits clear of the overlay: desktop corners (inline-end first), phones top then bottom", () => {
  const vw = 1440
  const vh = 900
  // Nothing in the way: inline-end bottom corner (right in EN, left in AR).
  assert.deepEqual(pillSpot([], 260, 40, vw, vh, false, false), { left: 1440 - 260 - 12, top: 900 - 40 - 12 })
  assert.deepEqual(pillSpot([], 260, 40, vw, vh, true, false), { left: 12, top: 900 - 40 - 12 })
  // A sheet on the right edge covers the bottom-right corner: the pill moves away from it.
  const sheet = { left: 1000, top: 0, right: 1440, bottom: 900 }
  const p = pillSpot([sheet], 260, 40, vw, vh, false, false)
  assert.equal(p.left, 12)
  // Phone with a bottom-sheet picker: top.
  assert.deepEqual(pillSpot([{ left: 0, top: 400, right: 390, bottom: 844 }], 300, 40, 390, 844, true, true), { left: 45, top: 12 })
  // Phone with a picker at the top: bottom.
  assert.deepEqual(pillSpot([{ left: 0, top: 0, right: 390, bottom: 300 }], 300, 40, 390, 844, false, true), { left: 45, top: 844 - 40 - 12 })
})

test("the step card never covers its target and keeps clear of the next target, lists and toasts", () => {
  const overlaps = (c: { left: number; top: number }, w: number, h: number, b: { left: number; top: number; right: number; bottom: number }) =>
    c.left < b.right && c.left + w > b.left && c.top < b.bottom && c.top + h > b.top
  const target = { left: 600, top: 300, right: 800, bottom: 340 }
  // Nothing else: right under the target.
  assert.deepEqual(placeCard(target, [], 340, 200, 1440, 900, false), { left: 530, top: 352 })
  // A result list right under the field: the card goes above it instead.
  const list = { left: 560, top: 350, right: 900, bottom: 700 }
  const c = placeCard(target, [list], 340, 200, 1440, 900, false)
  assert.ok(!overlaps(c, 340, 200, target) && !overlaps(c, 340, 200, list))
  assert.equal(c.top, 300 - 12 - 200)
  // Nowhere fully free: the target still stays uncovered.
  const everywhere = { left: 0, top: 0, right: 1440, bottom: 900 }
  assert.ok(!overlaps(placeCard(target, [everywhere], 340, 200, 1440, 900, false), 340, 200, target))
})

test("a step in a dialog: the card goes beside the dialog, and never on its title row", () => {
  const overlaps = (c: { left: number; top: number }, w: number, h: number, b: { left: number; top: number; right: number; bottom: number }) =>
    c.left < b.right && c.left + w > b.left && c.top < b.bottom && c.top + h > b.top
  // A 512px dialog in the middle of a 1440 screen, its title row at the top, the target a field inside it.
  const dialog = { left: 464, top: 150, right: 976, bottom: 750 }
  const header = { left: 488, top: 174, right: 952, bottom: 214 }
  const field = { left: 488, top: 300, right: 952, bottom: 340 }
  const frame = { box: dialog, header }
  // LTR: inline-start side first (left of the dialog), level with the target; RTL: the right of it.
  assert.deepEqual(placeCard(field, [], 340, 200, 1440, 900, false, frame), { left: 464 - 12 - 340, top: 300 })
  assert.deepEqual(placeCard(field, [], 340, 200, 1440, 900, true, frame), { left: 976 + 12, top: 300 })
  // Without the frame the card would sit above the field, right on the title.
  const plain = placeCard(field, [{ left: 0, top: 352, right: 1440, bottom: 900 }], 340, 200, 1440, 900, false)
  assert.ok(overlaps(plain, 340, 200, header))
  // A dialog too wide for either side, with the space under the field taken: the card stays off the title row and the target.
  const wide = { left: 100, top: 150, right: 1340, bottom: 750 }
  const wideHead = { left: 124, top: 174, right: 1316, bottom: 214 }
  const c = placeCard(field, [{ left: 0, top: 352, right: 1440, bottom: 900 }], 340, 200, 1440, 900, false, { box: wide, header: wideHead })
  assert.ok(!overlaps(c, 340, 200, { ...wideHead, left: 100, right: 1340 }) && !overlaps(c, 340, 200, field))
})

test("phones dock the card at the bottom unless the target or a toast/next button is down there", () => {
  assert.equal(dockSide({ left: 0, top: 100, right: 390, bottom: 140 }, [], 220, 844), "bottom")
  assert.equal(dockSide({ left: 0, top: 700, right: 390, bottom: 740 }, [], 220, 844), "top")
  // The Save button (next target) at the bottom: top.
  assert.equal(dockSide({ left: 0, top: 300, right: 390, bottom: 340 }, [{ left: 16, top: 780, right: 374, bottom: 820 }], 220, 844), "top")
  // A target taller than the free space (a long list brought to the top): its start stays visible, the card docks below.
  assert.equal(dockSide({ left: 0, top: 72, right: 390, bottom: 800 }, [], 220, 844), "bottom")
  // Something at both ends: the target decides, bottom stays.
  assert.equal(dockSide({ left: 0, top: 300, right: 390, bottom: 340 }, [{ left: 16, top: 780, right: 374, bottom: 820 }, { left: 16, top: 64, right: 374, bottom: 120 }], 220, 844), "bottom")
})
