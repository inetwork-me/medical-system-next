"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link, usePathname, useRouter } from "@/i18n/navigation"
import { activeModule, activeTab } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PANEL, SCREENS, articleBySlug, type Article, type Guide } from "./data"
import { useGuides } from "./store"
import { FeedbackDialog, useHelpfulYes } from "./dialogs"
import { Chip, articleHref, askHref, guideHref, searchHref, useHelpText } from "./parts"
import { startTour, tourKey } from "@/components/tour/tour"
import { articleFlow } from "@/components/flows/flow-host"
import { FlowRow, HelpPanelFrame, flowsFor, helpKey, startAfterClose, useScreenName } from "./panel-parts"

/**
 * Help context for a route: the module's articles (up to 3), Al Noor guides that show on its screens, the "New here"
 * change and the screen video. Panel content only covers modules that are on (an off module's pages aren't reachable).
 */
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
  return { key, articles, guides: list.slice(0, 2), news: ctx.news, flows: flowsFor(pathname) }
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
  const ctx = useHelpContext()
  const [view, setView] = React.useState<View>({ kind: "list" })
  const close = () => onOpenChange(false)
  const set = (o: boolean) => {
    onOpenChange(o)
    if (!o) setView({ kind: "list" })
  }
  const footer = (wide: boolean) => (
    <>
      <Button variant="outline" asChild className={cn(wide && "w-full")}>
        <Link href="/help" onClick={close}>
          {t("open")}
        </Link>
      </Button>
      <Button asChild className={cn(wide && "w-full")}>
        <Link href={askHref(ctx.key === "help" ? undefined : ctx.key)} onClick={close}>
          <Icon name="message-question" size={18} />
          {t("ask")}
        </Link>
      </Button>
    </>
  )
  return (
    <HelpPanelFrame open={open} onOpenChange={set} footer={footer}>
      <PanelBody view={view} setView={setView} close={close} />
    </HelpPanelFrame>
  )
}
