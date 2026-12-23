"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { DismissableLayer } from "radix-ui/internal"

import { cn } from "@/lib/utils"
import { can } from "@/lib/permissions"
import { activeModule, activeTab, isModuleEnabled, isTabEnabled } from "@/lib/modules"
import type { ModuleId } from "@/config/modules"
import { usePathname, useRouter } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { ButtonGroup } from "@/components/ds/button-group"
import { Button } from "@/components/ui/button"
import {
  advanceRun,
  backRun,
  canPressNext,
  clickCompletes,
  flowsByModule,
  flowForArticle,
  flowsForScreen,
  isFilled,
  matchRoute,
  onMissing,
  progress,
  restoreRun,
  targetSelector,
  type Env,
  type FieldState,
  type FlowDef,
  type Run,
  pillSpot,
  placeCard,
  dockSide,
  showRing as ringShows,
  stepAside,
  type Box,
  type DialogFrame,
  type Layer,
} from "./logic"
import { FLOWS, flowById } from "./registry"
import { FlowRoles } from "./flow-roles"

/*
 * Guided workflows (v17.0) · runner. "Do it step by step" from Help: a spotlight on the next control and a card that says
 * what to do. The user does it; the guide notices (click, filled field, page change, dialog opened/closed) and moves on,
 * across pages, tabs and dialogs, until the task is done. The look is the page tour's (same card, ring and dim), so the two
 * feel like one family. The run lives in sessionStorage, so it survives page changes and reloads.
 *
 * Mounted once in the app shell (`<FlowHost />`). Start one with `startFlow(id)`. Authoring guide: docs/flows.md.
 */

export const FLOW_KEY = "ms.flow.run"
export const FLOW_EVENT = "ms:flow"
/** Opens the Help panel (the completion card's "Back to help"); HelpButton listens for it. */
export const HELP_OPEN_EVENT = "ms:help:open"
const LOG_KEY = "ms.flow.log"

/* ------------------------------------------------------------------ store */

const readRun = (): unknown => {
  try {
    return JSON.parse(sessionStorage.getItem(FLOW_KEY) ?? "null")
  } catch {
    return null
  }
}
const saveRun = (r: Run | null) => {
  try {
    if (r) sessionStorage.setItem(FLOW_KEY, JSON.stringify(r))
    else sessionStorage.removeItem(FLOW_KEY)
  } catch {}
}
/** Started / done / left, for Help analytics later (kept in the session). */
function logFlow(id: string, event: "start" | "done" | "exit", step: number) {
  try {
    const log = JSON.parse(sessionStorage.getItem(LOG_KEY) ?? "[]") as unknown[]
    sessionStorage.setItem(LOG_KEY, JSON.stringify([...log, { id, event, step, at: new Date().toISOString() }].slice(-200)))
  } catch {}
}

/** Is a guide running right now? (Page tours wait while one is.) */
export function flowRunning(): boolean {
  if (typeof window === "undefined") return false
  const r = readRun() as Run | null
  return !!r && r.status !== "done"
}

/** Starts a flow from its first step (the guide takes the user to its page). */
export function startFlow(id: string) {
  saveRun({ id, i: 0, status: "active", startedAt: new Date().toISOString() })
  logFlow(id, "start", 0)
  window.dispatchEvent(new Event(FLOW_EVENT))
}

/** Module on, tab on and permission, from the branch config and the signed-in user's role. */
export function flowEnv(): Env {
  return {
    moduleOn: (id) => isModuleEnabled(id as ModuleId),
    tabOn: (id, tab) => isTabEnabled(id as ModuleId, tab),
    can: (m, a) => can(m as Parameters<typeof can>[0], a),
  }
}
export const screenFlows = (module: string | undefined, tab: string | undefined) => flowsForScreen(FLOWS, flowEnv(), module, tab)
export const allFlows = () => flowsByModule(FLOWS, flowEnv())
export const articleFlow = (slug: string) => flowForArticle(FLOWS, flowEnv(), slug)

/**
 * The flows for the page you're on (Quick tour in the user menu): the module's, the current tab's first. Settings isn't
 * in the module registry, so its flows are keyed by the settings page ("/settings/users" → "users"); Help has none.
 */
export function pageFlows(pathname: string): FlowDef[] {
  if (pathname === "/help" || pathname.startsWith("/help/")) return []
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return screenFlows("settings", pathname.split("/")[2])
  const m = activeModule(pathname)
  if (!m || m.id === "dashboard") return []
  return screenFlows(m.id, activeTab(m, pathname)?.key)
}

/** Flows finished in this session (✓ in Quick tour and All tours), from the guide's own log. */
export function flowsDone(): Set<string> {
  try {
    const log = JSON.parse(sessionStorage.getItem(LOG_KEY) ?? "[]") as { id: string; event: string }[]
    return new Set(log.filter((e) => e.event === "done").map((e) => e.id))
  } catch {
    return new Set()
  }
}

/** Flow copy lives in each module's own namespace (`<ns>.flows.<key>.*`). */
type T = (key: string, values?: Record<string, string | number>) => string
export function useFlowText(f: FlowDef) {
  const t = useTranslations(f.ns as "pharmacy") as unknown as T
  return {
    title: t(`flows.${f.key}.title`),
    summary: t(`flows.${f.key}.summary`),
    role: t(`flows.${f.key}.role`),
    done: t(`flows.${f.key}.done`),
    step: (key: string) => ({ title: t(`flows.${f.key}.steps.${key}.title`), text: t(`flows.${f.key}.steps.${key}.text`) }),
  }
}

/* ------------------------------------------------------------------ DOM helpers */

const visible = (el: Element | null): el is HTMLElement => {
  if (!el || !(el instanceof HTMLElement)) return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"
}
const find = (selector: string): HTMLElement | null => {
  try {
    return [...document.querySelectorAll(selector)].find(visible) ?? null
  } catch {
    return null
  }
}
/** What an input step's target holds: the field itself or the first field inside it. */
function fieldOf(el: HTMLElement): FieldState {
  const f = el.matches("input, textarea, button[role=combobox], [role=checkbox], [role=switch]") ? el : el.querySelector<HTMLElement>("input:not([type=hidden]), textarea, button[role=combobox], [role=checkbox], [role=switch]")
  if (!f) return { kind: "none" }
  if (f instanceof HTMLInputElement && (f.type === "checkbox" || f.type === "radio")) return { kind: "check", checked: f.checked }
  if (f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement) return { kind: "text", value: f.value }
  const role = f.getAttribute("role")
  if (role === "checkbox" || role === "switch") return { kind: "check", checked: f.getAttribute("aria-checked") === "true" || f.dataset.state === "checked" }
  // Radix Select trigger: `data-placeholder` while nothing is picked. A Combobox trigger shows its value as text.
  if (f.hasAttribute("data-placeholder")) return { kind: "select", placeholder: true }
  const value = (f.textContent ?? "").trim()
  return { kind: "select", placeholder: !value, value }
}
const sameRect = (a: DOMRect | null, b: DOMRect | null) => !!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height
/**
 * Overlays the guide must never paint over: dialogs and sheets (Radix and vaul), alert dialogs, and anything floating in a
 * Radix popper (select lists, menus, combobox/cmdk lists, date-picker popovers). The guide's own card is excluded.
 */
const LAYERS = "[role=dialog], [role=alertdialog], [data-vaul-drawer], [data-radix-popper-content-wrapper]"
const boxOf = (r: DOMRect): Box => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })
function openLayers(target: HTMLElement | null): Layer[] {
  const all = [...document.querySelectorAll(LAYERS)].filter((n): n is HTMLElement => visible(n) && !n.closest("[data-flow-host]"))
  // A list inside a popper, a dialog inside a sheet: the outermost one is enough.
  const outer = all.filter((n) => !all.some((o) => o !== n && o.contains(n)))
  return outer.map((n) => ({ box: boxOf(n.getBoundingClientRect()), holdsTarget: !!target && n.contains(target) }))
}
/** Something other than the target (or its own parts) is on top of the target's middle: don't draw the ring over it. */
function coveredAt(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  const x = Math.min(Math.max(r.left + r.width / 2, 1), window.innerWidth - 1)
  const y = Math.min(Math.max(r.top + r.height / 2, 1), window.innerHeight - 1)
  if (r.bottom < 0 || r.top > window.innerHeight) return false
  const hit = document.elementsFromPoint(x, y).find((n) => !n.closest("[data-flow-host]"))
  return !!hit && !el.contains(hit) && !hit.contains(el)
}

/** The dialog or sheet holding the target, and its title row (the header, or the title when there's no header). */
const DIALOGS = "[role=dialog], [role=alertdialog], [data-vaul-drawer]"
const HEADERS = "[data-slot=dialog-header], [data-slot=sheet-header], [data-slot=alert-dialog-header], [data-slot=drawer-header]"
const TITLES = "[data-slot=dialog-title], [data-slot=sheet-title], [data-slot=alert-dialog-title], [data-slot=drawer-title]"
function dialogFrame(el: HTMLElement | null): DialogFrame | null {
  const d = el?.parentElement?.closest(DIALOGS)
  if (!d || d.closest("[data-flow-host]")) return null
  const head = d.querySelector(HEADERS) ?? d.querySelector(TITLES)
  // A target in the header itself (the close button) needs no header to keep clear of.
  const header = head && visible(head as HTMLElement) && !head.contains(el) ? boxOf(head.getBoundingClientRect()) : null
  return { box: boxOf(d.getBoundingClientRect()), header }
}

/** Toasts on screen (they sit above the guide), so the card keeps clear of them. */
const toastBoxes = (): Box[] => [...document.querySelectorAll("[data-slot=toast]")].filter(visible).map((n) => boxOf(n.getBoundingClientRect()))
/** A control that opens a list or picker on pointerdown (Radix Select, menus, popovers): the click that follows never lands on it. */
const POPUP_TRIGGER = "[role=combobox], [aria-haspopup]"
/** The target sits outside the screen sideways (in a horizontal scroller on a phone, say). */
const offSideways = (r: DOMRect) => r.left < 0 || r.right > window.innerWidth

/* ------------------------------------------------------------------ host */

/** Mounted once in the app shell: runs the guide that's been started (and resumes it after a page change or reload). */
export function FlowHost() {
  const [run, setRun] = React.useState<Run | null>(null)
  React.useEffect(() => {
    const load = () => setRun(restoreRun(readRun(), FLOWS, flowEnv()))
    load()
    window.addEventListener(FLOW_EVENT, load)
    return () => window.removeEventListener(FLOW_EVENT, load)
  }, [])
  // Stable callbacks: the runner's watch effect depends on them, and restarting it mid-step (the shell re-rendering just as
  // a dialog closes) would lose what that step has seen, so a "gone" step could never finish.
  const cur = React.useRef(run)
  React.useLayoutEffect(() => {
    cur.current = run
  })
  const set = React.useCallback((r: Run) => {
    const was = cur.current
    if (r.status === "done" && was && was.status !== "done") logFlow(r.id, "done", r.i)
    cur.current = r
    saveRun(r)
    setRun(r)
  }, [])
  const end = React.useCallback((how: "exit" | "close") => {
    const was = cur.current
    if (how === "exit" && was) logFlow(was.id, "exit", was.i)
    cur.current = null
    saveRun(null)
    setRun(null)
  }, [])
  const flow = run ? flowById(run.id) : undefined
  if (!run || !flow) return null
  return <FlowRunner key={`${run.id}:${run.startedAt}`} run={run} flow={flow} set={set} end={end} />
}

/* ------------------------------------------------------------------ runner */

const CARD_W = 340
const GAP = 12
const PAD = 6

function FlowRunner({ run, flow, set, end }: { run: Run; flow: FlowDef; set: (r: Run) => void; end: (how: "exit" | "close") => void }) {
  const tf = useTranslations("tour.flow")
  const text = useFlowText(flow)
  const pathname = usePathname()
  const router = useRouter()
  const step = flow.steps[run.i]
  const [rect, setRect] = React.useState<DOMRect | null>(null)
  const [filled, setFilled] = React.useState(false)
  // While an overlay that doesn't hold the target is open (the picker the step opened), the guide steps aside.
  const [aside, setAside] = React.useState(false)
  const [avoid, setAvoid] = React.useState<Box[]>([])
  // What the step card keeps clear of: the next step's target, the step's `avoid` (a result list) and toasts.
  const [keep, setKeep] = React.useState<Box[]>([])
  // The dialog (or sheet) the target sits in, and its title row: the card goes beside it and keeps off the title.
  const [frame, setFrame] = React.useState<DialogFrame | null>(null)
  const [covered, setCovered] = React.useState(false)
  const [cardH, setCardH] = React.useState(220)
  const [cardW, setCardW] = React.useState(CARD_W)
  const cardRef = React.useRef<HTMLDivElement>(null)
  const live = React.useRef({ run, filled, pathname })
  React.useLayoutEffect(() => {
    live.current = { run, filled, pathname }
  })
  const routed = React.useRef<string | null>(null)
  const retry = React.useRef<number | undefined>(undefined)
  React.useEffect(() => () => window.clearInterval(retry.current), [])

  const go = React.useCallback((by: number) => set(advanceRun(live.current.run, flow, by)), [flow, set])

  // Take the user to the step's page, checked once when the step starts. Later page changes are the user doing the step
  // (the click that opens the next page): on the static demo that page shows before the click advances the guide, and
  // re-checking then would send the user straight back.
  React.useEffect(() => {
    if (run.status !== "active" || !step?.route) return
    const id = `${run.i}`
    if (routed.current === id) return
    routed.current = id
    window.clearInterval(retry.current)
    const route = step.route
    if (matchRoute(live.current.pathname, window.location.search, route)) return
    const from = live.current.pathname
    router.push(route)
    // A busy phone or a first visit to the static demo can drop or stall that first trip while the app is still starting
    // up. Try again every 2 s (3 times at most) while the user is still on the page they started from, on the same step:
    // once they've moved anywhere, it's theirs, and they're never sent back.
    let tries = 0
    retry.current = window.setInterval(() => {
      const here = live.current.pathname
      if (live.current.run.i !== run.i || here !== from || matchRoute(here, window.location.search, route) || ++tries > 3) return window.clearInterval(retry.current)
      router.push(route)
    }, 2000)
  }, [run.i, run.status, step?.route, router])

  // A step that said "not available" picks up again when its target shows after all (a slow page that finished loading).
  React.useEffect(() => {
    if (run.status !== "missing" || !step?.target) return
    const sel = targetSelector(step.target)
    const id = window.setInterval(() => {
      if (find(sel)) set({ ...live.current.run, status: "active" })
    }, 400)
    return () => window.clearInterval(id)
  }, [run.status, step, set])

  // Follow the target: find it, track its box, and watch for the step being done.
  React.useEffect(() => {
    if (run.status !== "active" || !step) return
    const sel = step.target ? targetSelector(step.target) : null
    const began = Date.now()
    let started = began
    let at = live.current.pathname
    const wait = step.waitMs ?? 6000
    let seen = false
    let goneTicks = 0
    let scrolled = false
    let initial: string | null = null
    // `undefined` until the first look: a new step drops the old one's box at once (its target may be on a page that's
    // still loading), so the ring never lingers on the previous control.
    let last: DOMRect | null | undefined = undefined
    let lastAvoid = ""
    let lastKeep = ""
    let lastFrame = ""
    let sideScroll = 0
    const next = flow.steps[run.i + 1]
    const nextSel = next?.target ? targetSelector(next.target) : null
    const avoidSel = step.avoid ? targetSelector(step.avoid) : null
    const tick = () => {
      const a = step.advance
      if (a.on === "route" && matchRoute(live.current.pathname, window.location.search, a.path)) return go(1)
      if (a.on === "open" && find(a.selector)) return go(1)
      const el = sel ? find(sel) : null
      const layers = openLayers(el)
      const out = layers.filter((l) => !l.holdsTarget).map((l) => l.box)
      const key = JSON.stringify(out)
      if (key !== lastAvoid) {
        lastAvoid = key
        setAvoid(out)
      }
      setAside(stepAside(layers))
      setCovered(!!el && coveredAt(el))
      // The next target is kept clear unless it is (or holds, or sits in) this one; the step's own `avoid` may hold the
      // target (a whole popover around the list), the card then just keeps off the rest of it.
      const nx = nextSel ? find(nextSel) : null
      const av = avoidSel ? find(avoidSel) : null
      const kept = [
        ...(nx && nx !== el && !nx.contains(el) && !(el?.contains(nx) ?? false) ? [boxOf(nx.getBoundingClientRect())] : []),
        ...(av && av !== el ? [boxOf(av.getBoundingClientRect())] : []),
        ...toastBoxes(),
      ]
      const kk = JSON.stringify(kept)
      if (kk !== lastKeep) {
        lastKeep = kk
        setKeep(kept)
      }
      const fr = dialogFrame(el)
      const fk = JSON.stringify(fr)
      if (fk !== lastFrame) {
        lastFrame = fk
        setFrame(fr)
      }
      if (!el) {
        if (a.on === "gone" && seen && ++goneTicks >= 2) return go(1)
        if (last !== null) {
          last = null
          setRect(null)
        }
        // A step that's waiting for its page to load gets the time from when the page changed, and while the guide is
        // still taking the user to the step's page (a slow device, a page's first load on the static demo) the clock
        // doesn't run, up to 20 s.
        const here = live.current.pathname
        if (here !== at) {
          at = here
          started = Date.now()
        }
        const onTheWay = !!step.route && !matchRoute(here, window.location.search, step.route) && Date.now() - began < 20000
        if (!seen && !onTheWay && Date.now() - started > wait) set(onMissing(live.current.run, flow))
        return
      }
      seen = true
      goneTicks = 0
      if (!scrolled) {
        scrolled = true
        // Phones: the card docks over the top or bottom of the screen, so a tall target is brought to the top (under the
        // app bar), its start in view, and the card docks below it. Short targets go to the middle as on desktop.
        const tall = window.innerWidth < 768 && el.getBoundingClientRect().height > window.innerHeight * 0.4
        if (tall) {
          const prev = el.style.scrollMarginTop
          el.style.scrollMarginTop = "72px"
          el.scrollIntoView({ block: "start", inline: "nearest", behavior: "smooth" })
          el.style.scrollMarginTop = prev
        } else el.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" })
      }
      let r = el.getBoundingClientRect()
      // A target in a horizontal scroller (tabs, a wide form on a phone) can still be off to the side after the first
      // scroll (smooth scrolling only moves one container at a time): bring it in, at most every second.
      if (offSideways(r) && Date.now() - sideScroll > 1000) {
        sideScroll = Date.now()
        el.scrollIntoView({ block: "nearest", inline: "center", behavior: "auto" })
        r = el.getBoundingClientRect()
      }
      if (!sameRect(r, last ?? null)) {
        last = r
        setRect(r)
      }
      if (a.on === "input") {
        const f = fieldOf(el)
        const ok = isFilled(f, a.match)
        setFilled(ok)
        // Picking from a list or ticking a box is a finished action; typed text waits for Enter or Next.
        const sig = JSON.stringify(f)
        if (initial === null) initial = sig
        else if (ok && f.kind !== "text" && sig !== initial) return go(1)
      }
    }
    tick()
    const id = window.setInterval(tick, 150)
    return () => window.clearInterval(id)
  }, [run.i, run.status, step, flow, go, set])

  // Clicks on the target (or on the next step's target, after a filled field) and keys.
  React.useEffect(() => {
    if (run.status !== "active") return
    // A step counts one click once: a popup trigger is counted on pointerdown (its list opens over it, so the click lands
    // elsewhere), and the click right after it is then ignored.
    let handled: { i: number; at: number } | null = null
    const onPress = (t: Element | null, popupOnly: boolean) => {
      if (!t || t.closest("[data-flow-host]")) return
      if (popupOnly && !t.closest(POPUP_TRIGGER)) return
      const { run: r, filled: ok } = live.current
      if (handled && handled.i === r.i && Date.now() - handled.at < 800) return
      const hits = (target: string) => {
        try {
          return !!t.closest(targetSelector(target))
        } catch {
          return false
        }
      }
      const n = clickCompletes(flow.steps, r.i, hits, ok)
      if (!n) return
      handled = { i: r.i, at: Date.now() }
      // Let the app handle the click first (open the dialog, add the line), then move on.
      window.setTimeout(() => go(n), 80)
    }
    const onClick = (e: MouseEvent) => onPress(e.target instanceof Element ? e.target : null, false)
    // Touch opens Radix pickers on the click (which lands on the trigger), so only mouse and pen presses count here.
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") onPress(e.target instanceof Element ? e.target : null, true)
    }
    const onKey = (e: KeyboardEvent) => {
      const { run: r, filled: ok } = live.current
      const s = flow.steps[r.i]
      if (e.key === "Escape" && !openLayers(null).length) end("exit")
      else if (e.key === "Enter" && s?.advance.on === "input" && ok && s.target && e.target instanceof Element && e.target.closest(targetSelector(s.target))) window.setTimeout(() => go(1), 80)
    }
    document.addEventListener("click", onClick, true)
    document.addEventListener("pointerdown", onDown, true)
    document.addEventListener("keydown", onKey, true)
    return () => {
      document.removeEventListener("click", onClick, true)
      document.removeEventListener("pointerdown", onDown, true)
      document.removeEventListener("keydown", onKey, true)
    }
  }, [run.status, flow, go, end])

  React.useLayoutEffect(() => {
    if (cardRef.current) {
      setCardH(cardRef.current.offsetHeight)
      setCardW(cardRef.current.offsetWidth)
    }
  })

  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl"
  const mobile = typeof window !== "undefined" && window.innerWidth < 768
  const { n, total } = progress(run, flow)
  const s = text.step(step.key)
  const action = step.advance.on !== "next" && !(step.advance.on === "input" && filled)
  const pill = aside && run.status === "active"
  const showRing = ringShows(run.status === "active", !!rect, aside, covered)
  const titleId = React.useId()
  const bodyId = React.useId()

  // Card placement: beside the target like the page tour (under, above, then a side with room); phones dock it to the
  // bottom, or the top when the target is down there. No target yet: the inline-end bottom corner, without the dim.
  let style: React.CSSProperties = {}
  let place = ""
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440
  const vh = typeof window !== "undefined" ? window.innerHeight : 900
  if (pill) {
    place = ""
    style = pillSpot(avoid, cardW, cardH, vw, vh, rtl, mobile)
  } else if (run.status !== "active") place = mobile ? "inset-x-3 bottom-3" : "top-1/2 left-1/2 w-[380px] -translate-x-1/2 -translate-y-1/2"
  else if (mobile) place = dockSide(rect && boxOf(rect), keep, cardH, vh) === "top" ? "inset-x-3 top-3" : "inset-x-3 bottom-3"
  else if (!rect) place = cn("bottom-6 w-[340px]", rtl ? "left-6" : "right-6")
  else {
    place = "w-[340px]"
    style = placeCard(boxOf(rect), keep, CARD_W, cardH, vw, vh, rtl, frame, GAP, PAD)
  }

  const card = (
    <div
      ref={cardRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-flow-card=""
      // Read by the headless flow checks (scratchpad flow-e2e): which step is up, what it points at and how it ends.
      data-flow-run={`${flow.id}:${run.i}:${run.status}`}
      data-flow-step={step.key}
      data-flow-target={step.target ? targetSelector(step.target) : ""}
      data-flow-advance={step.advance.on}
      className={cn(
        "pointer-events-auto absolute text-card-foreground shadow-lg outline-none",
        pill ? "flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-full border bg-card py-1.5 ps-3 pe-1.5" : "flex flex-col gap-3 rounded-xl border bg-card p-5",
        place
      )}
      style={style}
    >
      {pill ? (
        // Stepping aside: a small "Step 5 of 17 · waiting for you…" pill clear of the picker the user is working in.
        <>
          <span className="relative flex size-2 shrink-0">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2 rounded-full bg-primary" />
          </span>
          <span id={titleId} className="truncate text-xs text-foreground tabular-nums">
            <span className="font-medium">{tf("step", { n, total })}</span>
            <span className="text-muted-foreground"> · {tf("waiting")}</span>
          </span>
          <span id={bodyId} className="sr-only">
            {s.title}
          </span>
          <Button variant="ghost" size="icon-sm" aria-label={tf("exit")} onClick={() => end("exit")}>
            <Icon name="close-circle" size={16} />
          </Button>
        </>
      ) : run.status === "done" ? (
        <>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success-soft-foreground">
              <Icon name="tick-circle" size={22} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h2 id={titleId} className="text-base font-semibold text-foreground">
                {tf("doneTitle")}
              </h2>
              <span className="text-xs text-muted-foreground">{text.title}</span>
            </div>
            <Button variant="ghost" size="icon-sm" aria-label={tf("close")} onClick={() => end("close")}>
              <Icon name="close-circle" size={18} />
            </Button>
          </div>
          <p id={bodyId} className="text-sm text-muted-foreground">
            {text.done}
          </p>
          <ButtonGroup className="pt-1 *:flex-1">
            <Button
              variant="outline"
              onClick={() => {
                end("close")
                window.setTimeout(() => startFlow(flow.id), 50)
              }}
            >
              <Icon name="refresh" size={16} />
              {tf("again")}
            </Button>
            <Button
              onClick={() => {
                end("close")
                window.setTimeout(() => window.dispatchEvent(new Event(HELP_OPEN_EVENT)), 50)
              }}
            >
              <Icon name="message-question" size={16} />
              {tf("backToHelp")}
            </Button>
          </ButtonGroup>
        </>
      ) : run.status === "missing" ? (
        <>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-warning-soft-foreground">
              <Icon name="info-circle" size={22} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h2 id={titleId} className="text-base font-semibold text-foreground">
                {tf("missingTitle")}
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">{tf("stepOf", { n, total, step: s.title })}</span>
            </div>
          </div>
          <p id={bodyId} className="text-sm text-muted-foreground">
            {tf("missingText")}
          </p>
          <ButtonGroup className="pt-1">
            <Button variant="outline" size="sm" onClick={() => end("exit")}>
              {tf("exit")}
            </Button>
            <span className="flex-1" />
            {run.i > 0 && (
              <Button variant="outline" size="sm" onClick={() => set(backRun(run))}>
                {tf("back")}
              </Button>
            )}
            <Button size="sm" onClick={() => go(1)}>
              {tf("skip")}
              <Icon name="arrow-right-1" size={16} />
            </Button>
          </ButtonGroup>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
              <Icon name="routing-2" size={18} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-xs font-medium text-foreground">{text.title}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{tf("step", { n, total })}</span>
            </div>
            <Button variant="ghost" size="icon-sm" aria-label={tf("exit")} onClick={() => end("exit")}>
              <Icon name="close-circle" size={18} />
            </Button>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((n - 1) / total) * 100}%` }} />
          </div>
          <FlowRoles role={text.role} />
          <h2 id={titleId} className="text-base font-semibold text-foreground">
            {s.title}
          </h2>
          <p id={bodyId} className="text-sm text-muted-foreground">
            {s.text}
          </p>
          {action && (
            <span className="flex items-center gap-2 text-xs text-primary">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/60 motion-reduce:animate-none" />
                <span className="relative inline-flex size-2 rounded-full bg-primary" />
              </span>
              {rect ? tf("waiting") : tf("looking")}
            </span>
          )}
          <ButtonGroup className="pt-1">
            <Button variant="outline" size="sm" onClick={() => end("exit")}>
              {tf("exit")}
            </Button>
            <span className="flex-1" />
            {run.i > 0 && (
              <Button variant="outline" size="sm" onClick={() => set(backRun(run))}>
                {tf("back")}
              </Button>
            )}
            {(step.advance.on === "next" || step.advance.on === "input") && (
              <Button size="sm" disabled={!canPressNext(step, filled)} onClick={() => go(1)}>
                {n === total ? tf("finish") : tf("next")}
                {n !== total && <Icon name="arrow-right-1" size={16} />}
              </Button>
            )}
          </ButtonGroup>
        </>
      )}
    </div>
  )

  return (
    <div className="pointer-events-none fixed inset-0 z-[80]" data-flow-host="">
      {showRing && rect ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-xl transition-[left,top,width,height] duration-200 motion-reduce:transition-none"
          style={{
            left: rect.left - PAD,
            top: rect.top - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            // The ring, then the dim around the cut-out. Never drawn while an overlay is open over the target (see stepAside).
            boxShadow: "0 0 0 2px var(--primary), 0 0 0 9999px rgb(0 0 0 / 0.45)",
          }}
        />
      ) : run.status !== "active" ? (
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/45" />
      ) : null}
      {/* A dialog under the guide must not close when its card is used (Radix "outside" clicks), so the card is a branch of it. */}
      <DismissableLayer.Branch asChild>{card}</DismissableLayer.Branch>
      <p role="status" aria-live="polite" className="sr-only">
        {run.status === "done" ? tf("doneTitle") : run.status === "missing" ? tf("missingTitle") : `${tf("step", { n, total })}: ${s.title}`}
      </p>
    </div>
  )
}
