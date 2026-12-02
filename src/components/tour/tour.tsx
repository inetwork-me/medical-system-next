"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { usePathname } from "@/i18n/navigation"
import { activeModule } from "@/lib/modules"
import { Icon, type IconName } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"

/**
 * Module tours (v13 · onboarding). The first time someone opens a module after signing in, a short guided tour
 * highlights the parts of the screen one by one: Back · Next (Done on the last step) · Skip tour. Seen tours are kept
 * until the next sign-in (the verify step clears them); Help › "Take the tour" replays the current module's.
 *
 * Steps point at parts every module page shares (tabs, header actions, KPI tiles, search, the main list) through
 * `data-tour` hooks and stable DS slots. A step whose target isn't on the screen (a tab hidden for the branch, a page
 * without KPIs, mobile layouts) is left out, so the count always matches what's shown.
 */

export const TOUR_KEY = "ms.tour.seen"
export const TOUR_EVENT = "ms:tour"

/** Which tour belongs to a route: the module, or Settings / Help (not branch modules). */
export function tourKey(pathname: string): string | null {
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings"
  if (pathname === "/help" || pathname.startsWith("/help/")) return "help"
  if (/\/(eyes|dental)(\/|$)/.test(pathname)) return null
  return activeModule(pathname)?.id ?? null
}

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
      return first("main table") ?? first("main ul[data-slot=mobile-list]") ?? first("main section")
    case "help":
      return first("[data-tour=help]")
  }
}

/** The parts this screen has, in order; the welcome step is always first. */
function resolve(): Part[] {
  return PARTS.filter((p) => p === "welcome" || !!locate(p))
}

/* ------------------------------------------------------------------ host */

/** Mounted once in the app shell: starts a module's tour the first time it's opened after signing in. */
export function TourHost() {
  const pathname = usePathname()
  const key = tourKey(pathname)
  const [run, setRun] = React.useState<{ key: string; parts: Part[] } | null>(null)

  React.useEffect(() => {
    if (!key || run || seen().includes(key)) return
    // Give the page a moment to render its cards and tables, and don't start over an open dialog.
    const id = window.setTimeout(() => {
      if (document.querySelector("[role=dialog]")) return
      setRun({ key, parts: resolve() })
    }, 900)
    return () => window.clearTimeout(id)
  }, [key, run])

  React.useEffect(() => {
    const replay = () => key && setRun({ key, parts: resolve() })
    window.addEventListener(TOUR_EVENT, replay)
    return () => window.removeEventListener(TOUR_EVENT, replay)
  }, [key])

  if (!run || run.key !== key) return null
  const end = () => {
    markSeen(run.key)
    setRun(null)
  }
  return <Tour tourKey={run.key} parts={run.parts} onEnd={end} />
}

/* ------------------------------------------------------------------ tour */

const CARD_W = 340
const GAP = 12

function Tour({ tourKey: k, parts, onEnd }: { tourKey: string; parts: Part[]; onEnd: () => void }) {
  const t = useTranslations("tour")
  const [i, setI] = React.useState(0)
  const [box, setBox] = React.useState<{ part: Part; rect: DOMRect } | null>(null)
  const cardRef = React.useRef<HTMLDivElement>(null)
  const part = parts[i]
  const last = i === parts.length - 1
  const mod = t(`name.${k}` as "name.dashboard")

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

  // The box belongs to the step it was measured for; a step without a target has none.
  const rect = box?.part === part ? box.rect : null
  const next = () => (last ? onEnd() : setI((n) => n + 1))
  const back = () => setI((n) => Math.max(0, n - 1))
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl"
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onEnd()
    else if (e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next()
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
    const below = rect.bottom + GAP + 220 < vh
    style = below ? { left, top: Math.min(rect.bottom + GAP, vh - 240) } : { left, top: Math.max(16, rect.top - GAP - 230) }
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
          {part === "welcome" ? t("welcome", { module: mod }) : part === "help" ? t("helpStep.title") : t(`part.${part}`)}
        </h2>
        <p id={bodyId} className="text-sm text-muted-foreground">
          {part === "help" ? t("helpStep.body") : t.has(`${k}.${part}` as "dashboard.welcome") ? t(`${k}.${part}` as "dashboard.welcome", { module: mod }) : t(`generic.${part}` as "generic.tabs", { module: mod })}
        </p>
        <div className="flex items-center gap-1.5" aria-hidden>
          {parts.map((p, n) => (
            <span key={p} className={cn("h-1.5 rounded-full transition-all", n === i ? "w-5 bg-primary" : "w-1.5 bg-muted-foreground/30")} />
          ))}
        </div>
        <div className="flex items-center gap-2 pt-1">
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
            {!last && <Icon name="arrow-right-1" size={16} className="rtl:rotate-180" />}
          </Button>
        </div>
      </div>
    </div>
  )
}
