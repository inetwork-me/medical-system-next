/*
 * Guided workflows (v17.0) · pure logic. A flow walks someone through one real task, step by step: it highlights the next
 * control, says what to do, and moves on by itself once they've done it (a click, a filled field, a page change, a dialog
 * opening or closing). Each module defines its own flows in `src/modules/<module>/flows.ts` with copy in its own message
 * namespace under `flows.<key>`; `registry.ts` collects them. Nothing here touches React or the DOM, so it is unit-tested.
 * Authoring guide: docs/flows.md.
 */

/** How a step is finished. */
export type Advance =
  /** The user clicks the target (or anything inside it). */
  | { on: "click" }
  /** The target is filled: an input/textarea has a value (matching `match`, a RegExp source, when given), a select has a
   *  value (no `data-placeholder`), a checkbox/switch is checked. Next is enabled once it's filled (always if optional). */
  | { on: "input"; match?: string }
  /** The page is at `path` (pathname, without locale; `?a=b` pairs in it must be in the search too). */
  | { on: "route"; path: string }
  /** `selector` shows up on screen (a dialog opened, a row appeared). */
  | { on: "open"; selector: string }
  /** The target is gone (a dialog closed after Save, a row left the list). Failed validation keeps it, so the step waits. */
  | { on: "gone" }
  /** Read-only step: it explains something; the user presses Next. */
  | { on: "next" }

export type FlowStep = {
  /** Copy key: `<ns>.flows.<flow key>.steps.<key>.title|text`. */
  key: string
  /** A `data-flow` name ("ph-search") or a raw CSS selector (starts with `[`, `.`, `#` or contains a space). The first
   *  visible match is used, so put it on every variant (desktop table and mobile list) of the same control. */
  target?: string
  /** The page this step happens on. If the user isn't there, the guide takes them (once per step). */
  route?: string
  advance: Advance
  /** Skipped (not "not available") when its target can't be found; for input steps Next works while it's empty. */
  optional?: boolean
  /** How long to wait for the target to mount before giving up (ms). Default 6000. */
  waitMs?: number
  /** Extra things the card must not sit on (a `data-flow` name or selector), e.g. the result list the step talks about.
   *  The next step's target is always kept clear when it's on screen. */
  avoid?: string
  /** The text says an outside service works (SMS, WhatsApp, mail, ZATCA). On a real session the card adds the
   *  "Third-party service, not connected yet" label under it. Drop it when the service is connected. */
  service?: boolean
}

export type PermAction = "view" | "create" | "edit" | "approve" | "export"

export type FlowDef = {
  /** Unique: "<module>.<key>", e.g. "pharmacy.sell". */
  id: string
  /** Message namespace that holds the copy (`<ns>.flows.<key>.*`), usually the module's own. */
  ns: string
  /** Key under `flows` in that namespace. */
  key: string
  /** The module it belongs to (hidden when the module is off for the branch). */
  module: string
  /** The tab it starts on (hidden when that tab is off); the Help panel lists the tab's flows first. */
  tab?: string
  /** Permission needed on the module (default "view"). */
  perm?: PermAction
  /** About how long it takes, shown in Help ("3 min"). Who it's for is copy: `<ns>.flows.<key>.role`. */
  minutes: number
  /** Help article slugs whose "Show me in the app" button starts this flow. */
  articles?: string[]
  /** Like a step's `service`, for the text of the "done" card. */
  doneService?: boolean
  steps: FlowStep[]
}

/* ------------------------------------------------------------------ targets */

const RAW = /^[[.#]|\s/
/** The CSS selector for a step's target. */
export const targetSelector = (target: string) => (RAW.test(target) ? target : `[data-flow="${target}"]`)

/* ------------------------------------------------------------------ routes */

/** Does the current page match a step route / route advance? `path` may carry `?k=v` pairs that must all be present. */
export function matchRoute(pathname: string, search: string, path: string): boolean {
  const [want, query] = path.split("?")
  const norm = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p)
  if (norm(pathname) !== norm(want)) return false
  if (!query) return true
  const have = new URLSearchParams(search)
  return [...new URLSearchParams(query)].every(([k, v]) => have.get(k) === v)
}

/* ------------------------------------------------------------------ filled */

/** What the runner reads off an input-ish target (the DOM part stays in the runner). */
export type FieldState =
  | { kind: "text"; value: string }
  /** `value` is what the select shows, so picking a different option on a prefilled select counts as a change. */
  | { kind: "select"; placeholder: boolean; value?: string }
  | { kind: "check"; checked: boolean }
  | { kind: "none" }

/** Is an input step's target filled? */
export function isFilled(f: FieldState, match?: string): boolean {
  if (f.kind === "text") {
    const v = f.value.trim()
    if (!v) return false
    if (!match) return true
    try {
      return new RegExp(match, "i").test(v)
    } catch {
      return true
    }
  }
  if (f.kind === "select") return !f.placeholder
  if (f.kind === "check") return f.checked
  return false
}

/** Can the user press Next on this step? Next-steps always; input steps once filled (or when optional). */
export function canPressNext(step: FlowStep, filled: boolean): boolean {
  if (step.advance.on === "next") return true
  if (step.advance.on === "input") return filled || !!step.optional
  return false
}

/**
 * A click on the *next* step's target while this step could be passed (a read-only step, a filled or optional field)
 * finishes this one too: people fill a field and go straight to the button. If the next step is a click step the click
 * finishes it as well (2); otherwise the guide moves onto it (1) and its own check (dialog opened, page changed…) takes
 * over. Returns how many steps the click completes from `i` (0 = not ours).
 */
export function clickCompletes(steps: FlowStep[], i: number, hits: (target: string) => boolean, filled: boolean): number {
  const cur = steps[i]
  if (!cur) return 0
  if (cur.advance.on === "click" && cur.target && hits(cur.target)) return 1
  const nxt = steps[i + 1]
  if (!nxt?.target || !hits(nxt.target) || !canPressNext(cur, filled)) return 0
  return nxt.advance.on === "click" ? 2 : 1
}

/* ------------------------------------------------------------------ gating */

export type Env = {
  moduleOn: (id: string) => boolean
  tabOn: (id: string, tab: string) => boolean
  can: (module: string, action: PermAction) => boolean
  /** The flow is hidden here regardless of the above (the real session hides flows whose screens are not built, D100). */
  off?: (f: Pick<FlowDef, "id" | "module">) => boolean
  /** The page at this route is closed to the user. */
  locked?: (route: string, action: PermAction) => boolean
}

/** Is the flow available here: module on, tab on (if it has one), the user allowed, and every page it visits open to them? */
export function flowAvailable(f: FlowDef, env: Env): boolean {
  if (!env.moduleOn(f.module)) return false
  if (env.off?.(f)) return false
  if (f.tab && !env.tabOn(f.module, f.tab)) return false
  const perm = f.perm ?? "view"
  return env.can(f.module, perm) && !f.steps.some((s) => s.route && env.locked?.(s.route, perm))
}

/** The flows to list on a screen: this module's available ones, the current tab's first. */
export function flowsForScreen(all: FlowDef[], env: Env, module: string | undefined, tab: string | undefined): FlowDef[] {
  if (!module) return []
  const mine = all.filter((f) => f.module === module && flowAvailable(f, env))
  return [...mine.filter((f) => f.tab === tab), ...mine.filter((f) => f.tab !== tab)]
}

/** Every available flow, grouped by module in registry order (Help center). */
export function flowsByModule(all: FlowDef[], env: Env): { module: string; flows: FlowDef[] }[] {
  const out: { module: string; flows: FlowDef[] }[] = []
  for (const f of all) {
    if (!flowAvailable(f, env)) continue
    const g = out.find((x) => x.module === f.module)
    if (g) g.flows.push(f)
    else out.push({ module: f.module, flows: [f] })
  }
  return out
}

/** The flow whose "Show me in the app" belongs to a Help article. */
export const flowForArticle = (all: FlowDef[], env: Env, slug: string) => all.find((f) => f.articles?.includes(slug) && flowAvailable(f, env))

/* ------------------------------------------------------------------ runs */

export type RunStatus = "active" | "missing" | "done"
export type Run = { id: string; i: number; status: RunStatus; startedAt: string }

/** A saved run, checked against the registry (a flow that's gone or now unavailable ends; the step is clamped). */
export function restoreRun(saved: unknown, all: FlowDef[], env: Env): Run | null {
  if (!saved || typeof saved !== "object") return null
  const r = saved as Partial<Run>
  const f = all.find((x) => x.id === r.id)
  if (!f || !flowAvailable(f, env) || typeof r.i !== "number") return null
  const status: RunStatus = r.status === "done" || r.status === "missing" ? r.status : "active"
  return { id: f.id, i: Math.max(0, Math.min(f.steps.length - 1, Math.floor(r.i))), status, startedAt: r.startedAt ?? "" }
}

/** Move on from step `i` by `by` steps: the next step, or done after the last. */
export function advanceRun(run: Run, f: FlowDef, by = 1): Run {
  const i = run.i + by
  return i >= f.steps.length ? { ...run, i: f.steps.length - 1, status: "done" } : { ...run, i, status: "active" }
}
/** Back one step (never before the first). */
export const backRun = (run: Run): Run => ({ ...run, i: Math.max(0, run.i - 1), status: "active" })

/** When a target can't be found: optional steps are skipped, others wait for the user (Skip / Exit). */
export function onMissing(run: Run, f: FlowDef): Run {
  return f.steps[run.i]?.optional ? advanceRun(run, f) : { ...run, status: "missing" }
}

/** "Step 3 of 11". */
export const progress = (run: Run, f: FlowDef) => ({ n: Math.min(run.i + 1, f.steps.length), total: f.steps.length })

/* ------------------------------------------------------------------ card placement */

/**
 * Where the step card goes on desktop and tablet: under the target, above it, beside it (the inline-start side first), then
 * the screen corners. It must never cover the target (the user has to reach it); after that it keeps clear of `avoid`
 * (the next step's target, a result list, a toast). The first candidate that fits on screen and touches nothing wins;
 * otherwise the one covering least, with the target weighing far more than the rest.
 *
 * A target inside a dialog (or sheet) passes the dialog's `frame`: the card then tries beside the dialog first (the
 * inline-start side, then the other), and never sits on the dialog's title row (`header`, kept clear across the dialog's
 * full width, weighing more than the other things to keep clear but less than the target). Failing both sides, it goes under
 * or above the target as usual, or right below the header.
 */
export type DialogFrame = { box: Box; header: Box | null }
export function placeCard(target: Box, avoid: Box[], w: number, h: number, vw: number, vh: number, rtl: boolean, frame: DialogFrame | null = null, gap = 12, pad = 6, m = 16): { left: number; top: number } {
  const clampX = (x: number) => Math.min(Math.max(m, x), vw - w - m)
  const clampY = (y: number) => Math.min(Math.max(m, y), vh - h - m)
  const mid = clampX(target.left + (target.right - target.left) / 2 - w / 2)
  const startX = rtl ? target.right + gap : target.left - gap - w
  const endX = rtl ? target.left - gap - w : target.right + gap
  const d = frame?.box
  const beside = d
    ? [
        { left: rtl ? d.right + gap : d.left - gap - w, top: clampY(target.top) },
        { left: rtl ? d.left - gap - w : d.right + gap, top: clampY(target.top) },
      ]
    : []
  const underHeader = d && frame?.header ? [{ left: clampX(d.left + (d.right - d.left) / 2 - w / 2), top: frame.header.bottom + gap }] : []
  const cands = [
    ...beside,
    { left: mid, top: target.bottom + gap },
    { left: mid, top: target.top - gap - h },
    ...underHeader,
    { left: startX, top: clampY(target.top) },
    { left: endX, top: clampY(target.top) },
    { left: rtl ? m : vw - w - m, top: m },
    { left: rtl ? vw - w - m : m, top: m },
    { left: rtl ? m : vw - w - m, top: vh - h - m },
    { left: rtl ? vw - w - m : m, top: vh - h - m },
  ]
  const fits = (c: { left: number; top: number }) => c.left >= m - 0.5 && c.left + w <= vw - m + 0.5 && c.top >= m - 0.5 && c.top + h <= vh - m + 0.5
  const grow = (b: Box): Box => ({ left: b.left - pad, top: b.top - pad, right: b.right + pad, bottom: b.bottom + pad })
  const box = (c: { left: number; top: number }): Box => ({ left: c.left, top: c.top, right: c.left + w, bottom: c.top + h })
  // Only what's on screen counts (a list that runs below the fold is clipped to the viewport).
  const clip = (b: Box): Box => ({ left: Math.max(0, b.left), top: Math.max(0, b.top), right: Math.min(vw, b.right), bottom: Math.min(vh, b.bottom) })
  const others = avoid.map((b) => clip(grow(b))).filter((b) => b.right > b.left && b.bottom > b.top)
  // The dialog's title row, across the dialog's full width (the close button sits on it too).
  const head = d && frame?.header ? clip(grow({ left: d.left, top: frame.header.top, right: d.right, bottom: frame.header.bottom })) : null
  const cost = (c: { left: number; top: number }) =>
    overlapArea(box(c), grow(target)) * 1000 + (head ? overlapArea(box(c), head) * 100 : 0) + others.reduce((sum, b) => sum + overlapArea(box(c), b), 0)
  const ok = cands.filter(fits)
  const pool = ok.length ? ok : cands
  const free = pool.find((c) => cost(c) === 0)
  const best = free ?? [...pool].sort((a, b) => cost(a) - cost(b))[0]
  return { left: clampX(best.left), top: clampY(best.top) }
}

/**
 * Phones dock the card to the bottom of the screen, or the top when the bottom would cover the target or something to keep
 * clear (a toast, the next button). A target too tall for either keeps its start (title, first rows) in view: bottom. `avoid` boxes beyond the target only decide between the two when the target is fine
 * either way.
 */
export function dockSide(target: Box | null, avoid: Box[], h: number, vh: number, m = 12): "top" | "bottom" {
  const bottom: Box = { left: -1e6, right: 1e6, top: vh - h - m - 12, bottom: vh }
  const top: Box = { left: -1e6, right: 1e6, top: 0, bottom: h + m + 12 }
  const hit = (zone: Box, b: Box | null) => !!b && overlapArea(zone, b) > 0
  // A target running through both ends (taller than the screen minus the card): keep its start in view, dock at the bottom.
  if (target && hit(bottom, target) && hit(top, target)) return "bottom"
  if (target && hit(bottom, target)) return "top"
  if (avoid.some((b) => hit(bottom, b)) && !hit(top, target) && !avoid.some((b) => hit(top, b))) return "top"
  return "bottom"
}

/* ------------------------------------------------------------------ stepping aside for overlays */

/** A screen box (viewport px). */
export type Box = { left: number; top: number; right: number; bottom: number }
/** An open overlay (dialog, sheet, drawer, popover, select list, menu) and whether the step's target is inside it. */
export type Layer = { box: Box; holdsTarget: boolean }

/**
 * The guide steps aside while any open overlay doesn't hold the step's target: the user clicked the target and it opened a
 * picker, a dialog or a list over the page (or one was already open on top). The ring and the dim then disappear, because
 * they're painted above everything and would cut through the overlay, and the card shrinks to a small pill clear of it.
 * When the target itself is inside the overlay (a step in a dialog), the guide highlights it as usual.
 */
export const stepAside = (layers: Layer[]) => layers.some((l) => !l.holdsTarget)

/** The ring (and dim) shows only for an active step with a target on screen, not stepping aside and not covered by another layer. */
export const showRing = (active: boolean, hasRect: boolean, aside: boolean, covered: boolean) => active && hasRect && !aside && !covered

function overlapArea(a: Box, b: Box) {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
}

/**
 * Where the pill goes while the guide steps aside: the first spot that doesn't touch any overlay, else the one touching
 * least. Desktop tries the inline-end bottom corner, then inline-end top, then the inline-start corners. Phones (`narrow`)
 * try the top, then the bottom (a bottom-sheet picker pushes it to the top).
 */
export function pillSpot(avoid: Box[], w: number, h: number, vw: number, vh: number, rtl: boolean, narrow: boolean, m = 12): { left: number; top: number } {
  const end = rtl ? m : vw - w - m
  const start = rtl ? vw - w - m : m
  const mid = Math.max(m, (vw - w) / 2)
  const cands = narrow
    ? [
        { left: mid, top: m },
        { left: mid, top: vh - h - m },
      ]
    : [
        { left: end, top: vh - h - m },
        { left: end, top: m },
        { left: start, top: vh - h - m },
        { left: start, top: m },
      ]
  const cost = (c: { left: number; top: number }) => avoid.reduce((sum, b) => sum + overlapArea({ left: c.left, top: c.top, right: c.left + w, bottom: c.top + h }, b), 0)
  return cands.find((c) => cost(c) === 0) ?? [...cands].sort((a, b) => cost(a) - cost(b))[0]
}
