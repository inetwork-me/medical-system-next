"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link, usePathname, useRouter } from "@/i18n/navigation"
import { activeModule, activeTab } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { useIsMobile } from "@/hooks/use-media-query"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerBody, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { PANEL, SCREENS, articleBySlug, type Article, type Guide } from "./data"
import { useGuides } from "./store"
import { FeedbackDialog, useHelpfulYes } from "./dialogs"
import { Chip, articleHref, askHref, guideHref, searchHref, useHelpText } from "./parts"
import { useSampleData } from "@/components/shell/session"
import { startTour, tourKey } from "@/components/tour/tour"
import { HELP_OPEN_EVENT, articleFlow, screenFlows, startFlow, useFlowText } from "@/components/flows/flow-host"
import type { FlowDef } from "@/components/flows/logic"

/**
 * Help context for a route: the module's articles (up to 3), Al Noor guides that show on its screens, the "New here"
 * change and the screen video. Panel content only covers modules that are on (an off module's pages aren't reachable).
 */
export function helpKey(pathname: string): string {
  if (/\/(eyes|dental)(\/|$|\?)/.test(pathname)) return "eyesdental"
  if (pathname === "/help" || pathname.startsWith("/help/")) return "help"
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings"
  return activeModule(pathname)?.id ?? "dashboard"
}
export function useHelpContext() {
  const pathname = usePathname()
  const guides = useGuides()
  const key = helpKey(pathname)
  const ctx = PANEL[key] ?? PANEL.dashboard
  const articles = ctx.articles.map(articleBySlug).filter((a): a is Article => !!a)
  // Al Noor guides join when their screens include this one ("billing.claims"); the module's own guide is always listed.
  const m = activeModule(pathname)
  const tab = m ? activeTab(m, pathname) : undefined
  const here = tab ? `${key}.${tab.key}` : key
  const known = SCREENS.some((s) => s.id === here)
  const list = guides.filter((g) => g.status !== "draft" && (g.id === ctx.guide || (known && g.screens.includes(here))))
  // Guided workflows for this screen (v17.0): the module's, the current tab's first; hidden when the module, tab or permission isn't there.
  // Settings isn't in the module registry: its flows are keyed by the settings page ("/settings/users" → "users").
  const flows =
    key === "help" ? [] : key === "settings" ? screenFlows("settings", pathname.split("/")[2]).slice(0, 4) : screenFlows(m?.id, tab?.key).slice(0, 4)
  return { key, articles, guides: list.slice(0, 2), news: ctx.news, flows }
}

/** Starts a guide after the panel has closed (so the spotlight isn't under it). */
const startAfterClose = (close: () => void, id: string) => {
  close()
  window.setTimeout(() => startFlow(id), 350)
}

/** One "Do it step by step" row: title, minutes · who it's for. */
export function FlowRow({ f, onStart, className }: { f: FlowDef; onStart: () => void; className?: string }) {
  const t = useTranslations("help.panel")
  const x = useFlowText(f)
  return (
    <button type="button" className={className} onClick={onStart}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Icon name="routing-2" size={16} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm text-foreground">{x.title}</span>
        <span className="text-xs text-muted-foreground">{t("flowLine", { mins: t("mins", { n: f.minutes }), role: x.role })}</span>
      </span>
      <span className="shrink-0 text-xs font-medium text-primary">{t("start")}</span>
    </button>
  )
}

/** Panel subtitle: the page's name ("Billing › Claims", "Home"). */
function useScreenName() {
  const pathname = usePathname()
  const t = useTranslations("shell")
  const th = useTranslations("help")
  const m = activeModule(pathname)
  if (pathname === "/help" || pathname.startsWith("/help/")) return t("nav.help")
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return t("nav.settings")
  if (!m || m.id === "dashboard") return th("panel.home")
  const label = t(`nav.${m.labelKey}` as "nav.dashboard")
  const tab = activeTab(m, pathname)
  if (tab && tab.href !== m.href) return `${label} › ${t(`tabs.${m.id}.${tab.key}` as "tabs.patients.list")}`
  return label
}

type View = { kind: "list" } | { kind: "article"; a: Article }

function PanelBody({ view, setView, close }: { view: View; setView: (v: View) => void; close: () => void }) {
  const t = useTranslations("help.panel")
  const th = useTranslations("help.helpful")
  const tt = useTranslations("tour")
  const pathname = usePathname()
  const { b } = useHelpText()
  const router = useRouter()
  const ctx = useHelpContext()
  const screen = useScreenName()
  const yes = useHelpfulYes()
  const [q, setQ] = React.useState("")
  const [feedback, setFeedback] = React.useState(false)
  if (view.kind === "article") {
    const a = view.a
    const showMe = articleFlow(a.slug)
    return (
      <div className="flex flex-col gap-4">
        <Button variant="outline" size="sm" className="self-start" onClick={() => setView({ kind: "list" })}>
          <Icon name="arrow-left" size={16} />
          {t("back")}
        </Button>
        <h3 className="text-lg font-semibold text-foreground">{b(a.title)}</h3>
        <ol className="flex flex-col gap-4">
          {a.steps.map((st, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">{i + 1}</span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-sm text-foreground">{b(st.title)}</span>
                {st.text && <span className="text-xs text-muted-foreground">{b(st.text)}</span>}
              </span>
            </li>
          ))}
        </ol>
        {showMe && (
          <Button onClick={() => startAfterClose(close, showMe.id)}>
            <Icon name="routing-2" size={18} />
            {t("showMe")}
          </Button>
        )}
        {a.page && (
          <Button variant="outline" asChild>
            <Link href={articleHref(a.slug)} onClick={close}>
              {t("full")}
            </Link>
          </Button>
        )}
        <div className="flex items-center gap-2 rounded-[10px] bg-muted p-3">
          <span className="flex-1 text-sm text-foreground">{th("question")}</span>
          <Button variant="outline" size="sm" onClick={() => yes(a.slug)}>
            {th("yes")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setFeedback(true)}>
            {th("no")}
          </Button>
        </div>
        {feedback && <FeedbackDialog target={a.slug} title={b(a.title)} onOpenChange={setFeedback} />}
      </div>
    )
  }
  const row = "flex w-full items-center gap-3 px-3 py-2.5 text-start outline-none hover:bg-muted/50 focus-visible:bg-muted/60"
  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!q.trim()) return
          close()
          router.push(searchHref(q.trim()))
        }}
      >
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} />
      </form>
      <p className="text-xs text-foreground">{t("forScreen", { screen })}</p>
      <ul className="flex flex-col divide-y overflow-hidden rounded-[10px] border">
        {ctx.articles.map((a) => (
          <li key={a.slug}>
            <button type="button" className={row} onClick={() => setView({ kind: "article", a })}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <Icon name="document-text" size={16} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-foreground">{b(a.title)}</span>
                <span className="text-xs text-muted-foreground">{t("mins", { n: a.mins })}</span>
              </span>
              <Icon name="arrow-right-1" size={18} className="shrink-0" />
            </button>
          </li>
        ))}
        {ctx.guides.map((g: Guide) => (
          <li key={g.id}>
            <Link href={guideHref(g.id)} onClick={close} className={row}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <Icon name="buildings" size={16} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-foreground">{b(g.title)}</span>
                <span className="text-xs text-muted-foreground">{t("guide")}</span>
              </span>
              <Icon name="arrow-right-1" size={18} className="shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
      {ctx.flows.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="help-flows">
          <div className="flex flex-col gap-0.5">
            <h3 id="help-flows" className="text-sm font-semibold text-foreground">
              {t("flows")}
            </h3>
            <p className="text-xs text-muted-foreground">{t("flowsSub")}</p>
          </div>
          <ul className="flex flex-col divide-y overflow-hidden rounded-[10px] border">
            {ctx.flows.map((f) => (
              <li key={f.id}>
                <FlowRow f={f} className={row} onStart={() => startAfterClose(close, f.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {ctx.news && (
        <div className="flex items-center gap-3 rounded-[10px] bg-muted p-3">
          <Chip tone="info">{t("new")}</Chip>
          <span className="text-sm text-foreground">{b(ctx.news)}</span>
        </div>
      )}
      {tourKey(pathname) && (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            close()
            window.setTimeout(startTour, 350)
          }}
        >
          <Icon name="flash" size={18} />
          {tt("replay")}
        </Button>
      )}
      <div className="flex items-center gap-3 rounded-[10px] border p-2.5">
        <span className="flex h-11 w-20 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Icon name="video-play" size={20} />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm text-foreground">{t("video")}</span>
          <span className="text-xs text-muted-foreground">{t("videoSub")}</span>
        </span>
      </div>
    </div>
  )
}

/**
 * Help panel: drawer 420 at the inline end on desktop / tablet (dimmed backdrop, Esc and outside click close it),
 * bottom sheet on mobile. Footer: Open help center · Ask support (area pre-filled from the route).
 */
export function HelpPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("help.panel")
  const mobile = useIsMobile()
  const screen = useScreenName()
  const ctx = useHelpContext()
  const [view, setView] = React.useState<View>({ kind: "list" })
  const close = () => onOpenChange(false)
  const set = (o: boolean) => {
    onOpenChange(o)
    if (!o) setView({ kind: "list" })
  }
  const footer = (
    <>
      <Button variant="outline" asChild className={cn(mobile && "w-full")}>
        <Link href="/help" onClick={close}>
          {t("open")}
        </Link>
      </Button>
      <Button asChild className={cn(mobile && "w-full")}>
        <Link href={askHref(ctx.key === "help" ? undefined : ctx.key)} onClick={close}>
          <Icon name="message-question" size={18} />
          {t("ask")}
        </Link>
      </Button>
    </>
  )
  const header = (
    <div className="flex items-start gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
        <Icon name="message-question" size={20} />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-lg font-semibold text-foreground">{t("title")}</span>
        <span className="text-xs text-muted-foreground">{screen}</span>
      </div>
    </div>
  )
  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={set}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle className="sr-only">{t("title")}</DrawerTitle>
            {header}
          </DrawerHeader>
          <DrawerBody>
            <PanelBody view={view} setView={setView} close={close} />
          </DrawerBody>
          <DrawerFooter className="flex-col">{footer}</DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <Sheet open={open} onOpenChange={set}>
      <SheetContent side="end" className="w-[420px] gap-0 sm:max-w-[420px]">
        <SheetTitle className="sr-only">{t("title")}</SheetTitle>
        <div className="border-b p-5 pe-12">{header}</div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <PanelBody view={view} setView={setView} close={close} />
        </div>
        <div className="flex justify-end gap-2 border-t p-4">{footer}</div>
      </SheetContent>
    </Sheet>
  )
}

/** Header / app bar "?" (ghost icon button): opens the help panel for the page you're on. It doesn't navigate. */
export function HelpButton() {
  // D99: Help is off on the API until its first page runs on it.
  const sample = useSampleData()
  return sample ? <HelpButtonOn /> : null
}

function HelpButtonOn() {
  const t = useTranslations("help.panel")
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLButtonElement>(null)
  // A finished guide's "Back to help" opens the panel for the page it ended on: from the ? that's on screen (the header's
  // or the mobile app bar's), or, on pages whose own page bar hides the app bar, from the first ? on the page.
  React.useEffect(() => {
    const show = () => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-tour=help]")]
      const owner = all.find((b) => b.offsetParent) ?? all[0]
      if (owner && owner === ref.current) setOpen(true)
    }
    window.addEventListener(HELP_OPEN_EVENT, show)
    return () => window.removeEventListener(HELP_OPEN_EVENT, show)
  }, [])
  return (
    <>
      <Button ref={ref} variant="ghost" size="icon" data-tour="help" aria-label={t("button")} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="message-question" size={24} />
      </Button>
      <HelpPanel open={open} onOpenChange={setOpen} />
    </>
  )
}
