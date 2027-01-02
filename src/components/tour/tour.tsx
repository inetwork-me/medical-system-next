"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { usePathname } from "@/i18n/navigation"
import { MODULES, type ModuleId } from "@/config/modules"
import { readSignedIn } from "@/lib/permissions"
import { activeModule, activeTab, isModuleEnabled } from "@/lib/modules"
import { Icon, type IconName } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ds/button-group"
import { FLOW_EVENT, flowRunning } from "@/components/flows/flow-host"

/**
 * Page tours (v13 · onboarding). The first time someone opens each page of a module after signing in (every tab, and
 * the inner pages under it), a short guided tour highlights its parts one by one: Back · Next (Done on the last step) ·
 * Skip tour. Seen tours are kept until the next sign-in (the verify step clears them); Help › "Take the tour" replays
 * the current page's. Tabs and the ? button are only shown on the first tour a module gives, so later pages stay short.
 *
 * Steps point at parts every module page shares (tabs, header actions, KPI tiles, search, the main list) through
 * `data-tour` hooks and stable DS slots. A step whose target isn't on the screen (a tab hidden for the branch, a page
 * without KPIs, mobile layouts) is left out, so the count always matches what's shown.
 */

export const TOUR_KEY = "ms.tour.seen"
export const TOUR_EVENT = "ms:tour"

/**
 * The tour a route belongs to. `page` is the tab ("home" for a module's first tab, Settings › Overview and Help home);
 * `inner` is a page under a tab (an order, a handover, a patient statement). Key: "sales.counter", "sales.orders.inner".
 */
export type TourPage = { key: string; module: string; page: string; inner: boolean }
const SETTINGS_SEG: Record<string, string> = { "audit-log": "audit" }
const HELP_SEG: Record<string, string> = { guides: "guides", "whats-new": "news", status: "status", requests: "requests" }
/** Inner pages that are not one record of their tab, with a tour text of their own (`innerPages` in the messages). */
const INNER_PAGES: Record<string, string> = { "physiotherapy/new": "new", "clinics/new": "new" }
export function tourPage(pathname: string): TourPage | null {
  const seg = pathname.split("/").filter(Boolean)
  const make = (module: string, page: string, inner: boolean): TourPage => ({ key: `${module}.${page}${inner ? ".inner" : ""}`, module, page, inner })
  if (seg[0] === "settings") return make("settings", seg[1] ? (SETTINGS_SEG[seg[1]] ?? seg[1]) : "home", seg.length > 2)
  if (seg[0] === "help") {
    if (!seg[1]) return make("help", "home", false)
    const page = HELP_SEG[seg[1]]
    return page ? make("help", page, seg.length > 2) : make("help", "home", true)
  }
  if (/\/(eyes|dental)(\/|$)/.test(pathname)) return null
  const m = activeModule(pathname)
  if (!m) return null
  const own = INNER_PAGES[seg.join("/")]
  if (own) return make(m.id, own, true)
  const tab = activeTab(m, pathname)
  if (!tab) return make(m.id, "home", pathname !== m.href)
  return make(m.id, tab.href === m.href ? "home" : tab.key, pathname !== tab.href)
}
/** Kept for the Help panel: whether this screen has a tour. */
export const tourKey = (pathname: string) => tourPage(pathname)?.key ?? null

/** Clears seen tours (called on every new sign-in). */
export function resetTours() {
  try {
    localStorage.removeItem(TOUR_KEY)
  } catch {}
}
const seen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(TOUR_KEY) ?? "[]") as string[]
  } catch {
    return []
  }
}
const markSeen = (key: string) => {
  try {
    localStorage.setItem(TOUR_KEY, JSON.stringify([...new Set([...seen(), key])]))
  } catch {}
}
/** Replays the current screen's tour (Help panel › Take the tour). */
export const startTour = () => window.dispatchEvent(new Event(TOUR_EVENT))

/* ------------------------------------------------------------------ steps */

type Part = "welcome" | "tabs" | "actions" | "kpis" | "search" | "list" | "help"
const PARTS: Part[] = ["welcome", "tabs", "actions", "kpis", "search", "list", "help"]
const ICON: Record<Part, IconName> = {
  welcome: "flash",
  tabs: "category",
  actions: "add",
  kpis: "chart-2",
  search: "search-normal-1",
  list: "task-square",
  help: "message-question",
}

const visible = (el: Element | null): el is HTMLElement => {
  if (!el || !(el instanceof HTMLElement)) return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"
}
const first = (selector: string) => [...document.querySelectorAll(selector)].find(visible) ?? null

/** Where each part is on the page right now (null = not on this screen). */
function locate(part: Part): HTMLElement | null {
  switch (part) {
    case "welcome":
      return null
    case "tabs": {
      // The pill track, not the full-width row it sits in.
      const nav = first("main [data-tour=tabs]")
      return (nav?.firstElementChild as HTMLElement | null) ?? nav
    }
    case "actions":
      return first("main [data-tour=actions]")
    case "kpis": {
      const card = first("main [data-slot=stat-card]")
      return (card?.parentElement as HTMLElement | null) ?? null
    }
    case "search":
      return first("main input[type=search]")
    case "list":
      // A page can point at its own main area (the counter's cart); otherwise the first table, list or card.
      return first("main [data-tour=list]") ?? first("main table") ?? first("main ul[data-slot=mobile-list]") ?? first("main section")
    case "help":
      return first("[data-tour=help]")
  }
}

/**
 * The parts this screen has, in order; the welcome step is always first. Tabs and ? are shown on the module's first
 * tour only (and never on inner pages), so each later page's tour is about that page.
 */
function resolve(pg: TourPage, replay = false): Part[] {
  const firstInModule = !seen().some((k) => k.startsWith(`${pg.module}.`) && k !== pg.key)
  const intro = !pg.inner && (firstInModule || replay)
  return PARTS.filter((p) => p === "welcome" || ((p !== "tabs" && p !== "help") || intro) && !!locate(p))
}

/** A tour never starts for a module that is off here, or for Help on a real session while Help is closed (HLP-12). */
function tourOff(module: string) {
  if (module === "help") {
    const s = readSignedIn()
    return s?.held !== undefined && !s.helpOpen
  }
  return MODULES.some((m) => m.id === module) && !isModuleEnabled(module as ModuleId)
}

/* ------------------------------------------------------------------ host */

/** Mounted once in the app shell: starts a page's tour the first time it's opened after signing in. */
export function TourHost() {
  const pathname = usePathname()
  const pg = tourPage(pathname)
  const key = pg?.key ?? null
  const [run, setRun] = React.useState<{ pg: TourPage; parts: Part[] } | null>(null)

  React.useEffect(() => {
    if (!pg || run || seen().includes(pg.key) || tourOff(pg.module)) return
    // Give the page a moment to render its cards and tables, and don't start over an open dialog or a running guide.
    const id = window.setTimeout(() => {
      if (document.querySelector("[role=dialog]") || flowRunning()) return
      setRun({ pg, parts: resolve(pg) })
    }, 900)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run per page key, not per object identity
  }, [key, run])

  // A guide started while this tour is open takes over: the tour closes (not marked seen, so it shows another time).
  React.useEffect(() => {
    const onFlow = () => flowRunning() && setRun(null)
    window.addEventListener(FLOW_EVENT, onFlow)
    return () => window.removeEventListener(FLOW_EVENT, onFlow)
  }, [])

  React.useEffect(() => {
    const replay = () => pg && setRun({ pg, parts: resolve(pg, true) })
    window.addEventListener(TOUR_EVENT, replay)
    return () => window.removeEventListener(TOUR_EVENT, replay)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- same as above
  }, [key])

  if (!run || run.pg.key !== key) return null
  const end = () => {
    markSeen(run.pg.key)
    setRun(null)
  }
  return <Tour pg={run.pg} parts={run.parts} onEnd={end} />
}

/* ------------------------------------------------------------------ tour */

const CARD_W = 340
const GAP = 12

function Tour({ pg, parts, onEnd }: { pg: TourPage; parts: Part[]; onEnd: () => void }) {
  const t = useTranslations("tour")
  const tabT = useTranslations("shell.tabs")
  const setT = useTranslations("settings.pageTitles")
  const helpT = useTranslations("help.tabs")
  const k = pg.module
  const [i, setI] = React.useState(0)
  const [box, setBox] = React.useState<{ part: Part; rect: DOMRect } | null>(null)
  const cardRef = React.useRef<HTMLDivElement>(null)
  const part = parts[i]
  const last = i === parts.length - 1
  const mod = t(`name.${k}` as "name.dashboard")
  // The page's own name for the welcome title: the module on its first tab, else the tab ("Counter", "Users").
  const innerOwn = `innerPages.${k}.${pg.page}`
  const pageName =
    pg.inner && t.has(`${innerOwn}.name` as "innerPages.physiotherapy.new.name")
      ? t(`${innerOwn}.name` as "innerPages.physiotherapy.new.name")
      : pg.page === "home"
        ? mod
        : k === "settings"
          ? setT(pg.page as "overview")
          : k === "help"
            ? helpT(pg.page as "home")
            : tabT(`${k}.${pg.page}` as "patients.list")
  const thing = t.has(`thing.${k}` as "thing.patients") ? t(`thing.${k}` as "thing.patients") : ""
  /** Copy for a part: this page's own, then the module's (first tab), then the generic line. */
  const body = (part: Part) => {
    if (pg.inner && t.has(`${innerOwn}.${part}` as "innerPages.physiotherapy.new.welcome")) return t(`${innerOwn}.${part}` as "innerPages.physiotherapy.new.welcome")
    if (pg.inner && t.has(`inner.${part}` as "inner.welcome")) return t(`inner.${part}` as "inner.welcome", { thing })
    const own = `pages.${k}.${pg.page}.${part}`
    if (!pg.inner && pg.page !== "home" && t.has(own as "pages.sales.counter.welcome")) return t(own as "pages.sales.counter.welcome")
    if (pg.page === "home" && t.has(`${k}.${part}` as "dashboard.welcome")) return t(`${k}.${part}` as "dashboard.welcome", { module: mod })
    return t(`generic.${part === "welcome" ? "list" : part}` as "generic.tabs", { module: mod })
  }

  // Follow the target: scroll it into view, then track its box while the page scrolls or resizes.
  React.useLayoutEffect(() => {
    const el = locate(part)
    if (!el) return
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" })
    let raf = 0
    const update = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => setBox({ part, rect: el.getBoundingClientRect() }))
    }
    update()
    const late = window.setTimeout(update, 400)
    window.addEventListener("scroll", update, true)
    window.addEventListener("resize", update)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(late)
      window.removeEventListener("scroll", update, true)
      window.removeEventListener("resize", update)
    }
  }, [part])

  React.useEffect(() => {
    cardRef.current?.focus()
  }, [i])

  // Escape closes the tour wherever the focus is (a click on the dimmed page or a field that takes the focus moves it off
  // the card). The tour is on top, so nothing under it gets the key.
  React.useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.preventDefault()
      e.stopPropagation()
      onEnd()
    }
    window.addEventListener("keydown", onEscape, true)
    return () => window.removeEventListener("keydown", onEscape, true)
  }, [onEnd])

  // The box belongs to the step it was measured for; a step without a target has none.
  const rect = box?.part === part ? box.rect : null
  const next = () => (last ? onEnd() : setI((n) => n + 1))
  const back = () => setI((n) => Math.max(0, n - 1))
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl"
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next()
    else if (e.key === (rtl ? "ArrowRight" : "ArrowLeft")) back()
  }

  // Card placement: under the target when there's room, else above; centred when the step has no target.
  // Phones dock it to the bottom of the screen.
  const mobile = typeof window !== "undefined" && window.innerWidth < 768
  let style: React.CSSProperties = {}
  if (!mobile && rect) {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const left = Math.min(Math.max(16, rect.left + rect.width / 2 - CARD_W / 2), vw - CARD_W - 16)
    const H = 240
    const top = Math.min(Math.max(16, rect.top), vh - H - 16)
    if (rect.bottom + GAP + H < vh) style = { left, top: rect.bottom + GAP }
    else if (rect.top - GAP - H > 0) style = { left, top: rect.top - GAP - H + 10 }
    // A tall target (a cart, a long card): put the card beside it, on whichever side has room.
    else if (rect.left - GAP - CARD_W > 16) style = { left: rect.left - GAP - CARD_W, top }
    else if (vw - rect.right - GAP - CARD_W > 16) style = { left: rect.right + GAP, top }
    else style = { left, top: vh - H - 16 }
  }
  const pad = 6
  const titleId = React.useId()
  const bodyId = React.useId()

  return (
    <div className="fixed inset-0 z-[80]" onKeyDown={onKey}>
      {/* Dimmed page with a cut-out around the target; clicks on the page are blocked while the tour runs. */}
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-xl ring-2 ring-primary transition-all duration-200"
          style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.5)" }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-black/50" />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        className={cn(
          "absolute flex flex-col gap-3 rounded-xl border bg-card p-5 text-card-foreground shadow-lg outline-none",
          mobile ? "inset-x-4 bottom-4" : rect ? "w-[340px]" : "top-1/2 left-1/2 w-[380px] -translate-x-1/2 -translate-y-1/2"
        )}
        style={style}
      >
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
            <Icon name={ICON[part]} size={18} />
          </span>
          <span className="flex-1 text-xs text-muted-foreground tabular-nums">{t("step", { n: i + 1, total: parts.length })}</span>
        </div>
        <h2 id={titleId} className="text-base font-semibold text-foreground">
          {part === "welcome" ? (pg.inner ? t("inner.title", { page: pageName }) : t("welcome", { module: pageName })) : part === "help" ? t("helpStep.title") : t(`part.${part}`)}
        </h2>
        <p id={bodyId} className="text-sm text-muted-foreground">
          {part === "help" ? t("helpStep.body") : body(part)}
        </p>
        <div className="flex items-center gap-1.5" aria-hidden>
          {parts.map((p, n) => (
            <span key={p} className={cn("h-1.5 rounded-full transition-all", n === i ? "w-5 bg-primary" : "w-1.5 bg-muted-foreground/30")} />
          ))}
        </div>
        <ButtonGroup className="pt-1">
          <Button variant="outline" size="sm" onClick={onEnd}>
            {t("skip")}
          </Button>
          <span className="flex-1" />
          {i > 0 && (
            <Button variant="outline" size="sm" onClick={back}>
              {t("back")}
            </Button>
          )}
          <Button size="sm" onClick={next}>
            {last ? t("done") : t("next")}
            {!last && <Icon name="arrow-right-1" size={16} />}
          </Button>
        </ButtonGroup>
      </div>
    </div>
  )
}
