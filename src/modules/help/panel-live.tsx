"use client"

import * as React from "react"
import { useParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link, usePathname, useRouter } from "@/i18n/navigation"
import { getHelpArticle, getHelpPanel, onSessionEnded, readHelpArticle, type ApiHelpAnswer, type ApiHelpArticle, type ApiHelpPanel } from "@/lib/api"
import { readOrgBranding } from "@/lib/org"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { liveFlow } from "@/components/flows/flow-host"
import { startTour, tourKey } from "@/components/tour/tour"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useArticleVote } from "./article-vote"
import { both, useHelpRead } from "./live"
import { FlowRow, HelpPanelFrame, flowsFor, helpKey, startAfterClose, useScreenName } from "./panel-parts"
import { Chip, HELP_HREF, Note, articleHref, askHref, guideHref, useHelpText } from "./parts"
import { setSearchWords, wordsHref } from "./search-words"

const ROW = "flex w-full items-center gap-3 px-3 py-2.5 text-start outline-none hover:bg-muted/50 focus-visible:bg-muted/60"

/** One answer a page and language, kept for the session. A failed read is not kept. */
const kept = new Map<string, Promise<ApiHelpPanel>>()
if (typeof window !== "undefined") onSessionEnded(() => kept.clear())
function readPanel(key: string): Promise<ApiHelpPanel> {
  const found = kept.get(key)
  if (found) return found
  const [locale, screen] = key.split("|")
  const now = getHelpPanel(screen, locale).then((r) => r.data)
  kept.set(key, now)
  now.catch(() => kept.delete(key))
  return now
}

/** The pattern of the route: "/patients/[id]", never the id. Whatever still looks like an id ends the name there. */
function useScreenPattern(): string {
  const pathname = usePathname()
  const params = useParams()
  const names = Object.entries(params).filter(([key]) => key !== "locale")
  const parts: string[] = []
  for (const part of pathname.split("/").filter(Boolean)) {
    const name = names.find(([, value]) => [value].flat().some((v) => v === part || v === decodeURIComponent(part)))?.[0]
    if (!name && !/^[a-z][a-z0-9-]*$/.test(part)) break
    parts.push(name ? `[${name}]` : part)
  }
  return parts.length === 0 ? "/dashboard" : `/${parts.join("/")}`
}

function PanelArticle({ slug, back, close }: { slug: string; back: () => void; close: () => void }) {
  const t = useTranslations("help.panel")
  const tl = useTranslations("help.load")
  const tm = useTranslations("help.article")
  const tc = useTranslations("common.actions")
  const read = useHelpRead(slug, (key, signal) => getHelpArticle(key, signal).then((r) => r.data))
  return (
    <div className="flex flex-col gap-4">
      <Button variant="outline" size="sm" className="self-start" onClick={back}>
        <Icon name="arrow-left" size={16} />
        {t("back")}
      </Button>
      {read.state === "loading" && (
        <div role="status" aria-busy className="flex flex-col gap-4">
          <Skeleton className="h-7 w-64 max-w-full" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      )}
      {read.state === "missing" && <Note>{tm("notFound")}</Note>}
      {read.state === "error" && <Failed text={tl("error")} again={tc("tryAgain")} onRetry={read.reload} />}
      {read.state === "ready" && <ArticleBody key={read.data.slug} a={read.data} close={close} onAnswer={(my_answer) => read.set({ ...read.data, my_answer })} />}
    </div>
  )
}

function Failed({ text, again, onRetry }: { text: string; again: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-[10px] border p-3">
      <span className="flex-1 text-sm text-foreground">{text}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {again}
      </Button>
    </div>
  )
}

function ArticleBody({ a, close, onAnswer }: { a: ApiHelpArticle; close: () => void; onAnswer: (answer: ApiHelpAnswer) => void }) {
  const t = useTranslations("help.panel")
  const th = useTranslations("help.helpful")
  const { b } = useHelpText()
  const vote = useArticleVote(a, onAnswer)
  const flow = a.flow ? liveFlow(a.flow) : undefined
  const counted = React.useRef(false)
  // One read for today, as on the page of the article. It may fail.
  React.useEffect(() => {
    if (counted.current) return
    counted.current = true
    readHelpArticle(a.slug).catch(() => {})
  }, [a.slug])
  const answer = a.my_answer?.helpful
  const picked = "border-primary text-primary"
  return (
    <>
      <h3 className="text-lg font-semibold text-foreground">{b(both(a.title_en, a.title_ar))}</h3>
      <ol className="flex flex-col gap-4">
        {a.steps.map((st, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">{i + 1}</span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="text-sm text-foreground">{b(both(st.title_en, st.title_ar))}</span>
              {st.text_en && <span className="text-xs text-muted-foreground">{b(both(st.text_en, st.text_ar))}</span>}
            </span>
          </li>
        ))}
      </ol>
      {flow && (
        <Button onClick={() => startAfterClose(close, flow.id)}>
          <Icon name="routing-2" size={18} />
          {t("showMe")}
        </Button>
      )}
      <Button variant="outline" asChild>
        <Link href={articleHref(a.slug)} onClick={close}>
          {t("full")}
        </Link>
      </Button>
      <div className="flex items-center gap-2 rounded-[10px] bg-muted p-3">
        <span className="flex-1 text-sm text-foreground">{th("question")}</span>
        <Button variant="outline" size="sm" aria-pressed={answer === true} className={cn(answer === true && picked)} onClick={vote.yes}>
          {th("yes")}
        </Button>
        <Button variant="outline" size="sm" aria-pressed={answer === false} className={cn(answer === false && picked)} onClick={vote.no}>
          {th("no")}
        </Button>
      </div>
      {vote.dialog}
    </>
  )
}

function PanelSearch({ close }: { close: () => void }) {
  const t = useTranslations("help.panel")
  const router = useRouter()
  const pathname = usePathname()
  const [q, setQ] = React.useState("")
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        const words = q.trim()
        if (!words) return
        close()
        if (pathname === "/help/search") setSearchWords(words)
        else router.push(wordsHref(words))
      }}
    >
      <Input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} />
    </form>
  )
}

/** What our team and the clinic wrote for this page, from the server. */
function ForScreen({ data, openArticle, close }: { data: ApiHelpPanel; openArticle: (slug: string) => void; close: () => void }) {
  const t = useTranslations("help.panel")
  const tk = useTranslations("help.search.kind")
  const { b } = useHelpText()
  const brand = readOrgBranding()
  const group = brand ? b(brand.short) : ""
  if (data.articles.length === 0 && data.guides.length === 0) return <p className="rounded-[10px] border p-3 text-sm text-muted-foreground">{t("none")}</p>
  return (
    <ul className="flex flex-col divide-y overflow-hidden rounded-[10px] border">
      {data.articles.map((a) => (
        <li key={a.slug}>
          <button type="button" className={ROW} onClick={() => openArticle(a.slug)}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
              <Icon name="document-text" size={16} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm text-foreground">{b(both(a.title_en, a.title_ar))}</span>
              <span className="text-xs text-muted-foreground">{t("mins", { n: a.minutes })}</span>
            </span>
            <Icon name="arrow-right-1" size={18} className="shrink-0" />
          </button>
        </li>
      ))}
      {data.guides.map((g) => (
        <li key={g.id}>
          <Link href={guideHref(String(g.id))} onClick={close} className={ROW}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
              <Icon name="buildings" size={16} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span lang={g.language} className="text-sm text-foreground">
                {g.title}
              </span>
              <span className="text-xs text-muted-foreground">{group ? tk("noorOf", { name: group }) : tk("noorPlain")}</span>
            </span>
            <Icon name="arrow-right-1" size={18} className="shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

function PanelList({ openArticle, close }: { openArticle: (slug: string) => void; close: () => void }) {
  const t = useTranslations("help.panel")
  const tt = useTranslations("tour")
  const tl = useTranslations("help.load")
  const tc = useTranslations("common.actions")
  const ta = useTranslations("common.availability")
  const pathname = usePathname()
  const { b, locale } = useHelpText()
  const screen = useScreenName()
  const read = useHelpRead(`${locale}|${useScreenPattern()}`, readPanel)
  const flows = flowsFor(pathname)
  return (
    <div className="flex flex-col gap-4">
      <PanelSearch close={close} />
      {read.data?.incidents.map((x) => (
        <Note key={x.id} tone="warning">
          {b(both(x.title_en, x.title_ar))}
        </Note>
      ))}
      <p className="text-xs text-foreground">{t("forScreen", { screen })}</p>
      {read.state === "loading" && (
        <div role="status" aria-busy className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-13 w-full rounded-[10px]" />
          ))}
        </div>
      )}
      {(read.state === "error" || read.state === "missing") && <Failed text={tl("error")} again={tc("tryAgain")} onRetry={read.reload} />}
      {read.state === "ready" && <ForScreen data={read.data} openArticle={openArticle} close={close} />}
      {flows.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="help-flows">
          <div className="flex flex-col gap-0.5">
            <h3 id="help-flows" className="text-sm font-semibold text-foreground">
              {t("flows")}
            </h3>
            <p className="text-xs text-muted-foreground">{t("flowsSub")}</p>
          </div>
          <ul className="flex flex-col divide-y overflow-hidden rounded-[10px] border">
            {flows.map((f) => (
              <li key={f.id}>
                <FlowRow f={f} className={ROW} onStart={() => startAfterClose(close, f.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {read.data?.news && (
        <div className="flex items-center gap-3 rounded-[10px] bg-muted p-3">
          <Chip tone="info">{t("new")}</Chip>
          <span className="text-sm text-foreground">{b(both(read.data.news.title_en, read.data.news.title_ar))}</span>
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
      {/* There is no video yet (D49): visible, off and named so. */}
      <div aria-disabled className="flex cursor-not-allowed items-center gap-3 rounded-[10px] border p-2.5">
        <span className="flex h-11 w-20 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground opacity-50">
          <Icon name="video-play" size={20} />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm text-muted-foreground">{t("video")}</span>
          <span className="text-xs text-muted-foreground">{t("videoSub")}</span>
          <span className="text-xs text-muted-foreground">{ta("notAvailable")}</span>
        </span>
      </div>
    </div>
  )
}

/** The help panel on a real session (HLP-12). One request when it opens; nothing of the open page but its route goes with it. */
export function LiveHelpPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("help.panel")
  const pathname = usePathname()
  const [article, setArticle] = React.useState<string | null>(null)
  const change = (o: boolean) => {
    onOpenChange(o)
    if (!o) setArticle(null)
  }
  const close = () => change(false)
  const area = helpKey(pathname)
  const footer = (wide: boolean) => (
    <>
      <Button variant="outline" asChild className={cn(wide && "w-full")}>
        <Link href={HELP_HREF} onClick={close}>
          {t("open")}
        </Link>
      </Button>
      {holdsPermission("help.requests.create") && (
        <Button asChild className={cn(wide && "w-full")}>
          <Link href={askHref(area === "help" ? undefined : area)} onClick={close}>
            <Icon name="message-question" size={18} />
            {t("ask")}
          </Link>
        </Button>
      )}
    </>
  )
  return (
    <HelpPanelFrame open={open} onOpenChange={change} footer={footer}>
      {article ? <PanelArticle slug={article} back={() => setArticle(null)} close={close} /> : <PanelList openArticle={setArticle} close={close} />}
    </HelpPanelFrame>
  )
}
