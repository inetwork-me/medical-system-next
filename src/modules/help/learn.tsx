"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isTabEnabled } from "@/lib/modules"
import { articleFlow, startFlow } from "@/components/flows/flow-host"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import type { Bi } from "@/lib/mock/bi"
import { ARTICLES, RELEASES, TOPICS, TOPIC_UPDATED, articleBySlug, shownTopics, type Article, type TopicId } from "./data"
import { useGuides, useRequests } from "./store"
import { AskGuideDialog, FeedbackDialog, useHelpfulYes } from "./dialogs"
import { SearchBox } from "./home"
import {
  Card,
  Chip,
  HELP_HREF,
  Helpful,
  LinkRow,
  MobilePageBar,
  Note,
  articleHref,
  askHref,
  guideHref,
  requestHref,
  searchHref,
  topicHref,
  useHelpText,
  useHelpToasts,
} from "./parts"

/* ================================================================== topics menu */

function TopicsMenu({ active }: { active?: TopicId }) {
  const t = useTranslations("help.topic")
  const { b } = useHelpText()
  return (
    <nav aria-label={t("menu")} className="hidden w-60 shrink-0 flex-col gap-1 self-start rounded-xl border bg-card p-3 xl:flex">
      <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">{t("menu")}</p>
      {shownTopics().map((tp) => (
        <Link
          key={tp.id}
          href={topicHref(tp.id)}
          aria-current={tp.id === active ? "page" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-2 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            tp.id === active ? "bg-accent text-primary" : "text-foreground hover:bg-muted/60"
          )}
        >
          <Icon name={tp.icon} size={18} variant={tp.id === active ? "bold" : "linear"} />
          <span className="flex-1">{b(tp.name)}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{tp.count}</span>
        </Link>
      ))}
    </nav>
  )
}

function useCrumbs() {
  const tn = useTranslations("shell.nav")
  return [{ label: tn("help"), href: HELP_HREF }]
}

/* ================================================================== topic */

/** Topic: topics menu (desktop) + one card per sub-section with article rows (title · N min read). */
export function TopicPage() {
  const t = useTranslations("help.topic")
  const { b, date } = useHelpText()
  const id = (useSearchParams().get("topic") ?? "billing") as TopicId
  const topic = shownTopics().find((x) => x.id === id) ?? TOPICS.find((x) => x.id === "billing")!
  const crumbs = useCrumbs()
  const list = ARTICLES.filter((a) => a.topic === topic.id)
  const groups: { title: Bi | null; items: Article[] }[] = []
  for (const a of list) {
    const g = groups.find((x) => (x.title?.en ?? null) === (a.section?.en ?? null))
    if (g) g.items.push(a)
    else groups.push({ title: a.section ?? null, items: [a] })
  }
  const updated = TOPIC_UPDATED[topic.id]
  return (
    <>
      <PageTitle title={b(topic.name)} crumbs={crumbs} back={HELP_HREF} />
      <MobilePageBar back={HELP_HREF} title={b(topic.name)} />
      <PageContainer>
        <div className="flex gap-6">
          <TopicsMenu active={topic.id} />
          <div className="flex min-w-0 flex-1 flex-col gap-4 xl:gap-6">
            <div className="flex flex-col gap-1">
              <h2 className="text-xl font-semibold text-foreground">{b(topic.name)}</h2>
              <p className="text-xs text-muted-foreground">{updated ? t("subUpdated", { n: topic.count, date: date(updated) }) : t("sub", { n: topic.count })}</p>
            </div>
            {groups.map((g, i) => (
              <Card key={i} title={g.title ? b(g.title) : t("articles")}>
                <ul className="flex flex-col">
                  {g.items.map((a) => (
                    <LinkRow key={a.slug} href={articleHref(a.slug)} icon="document-text" title={b(a.title)} sub={t("read", { n: a.mins })} />
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </div>
      </PageContainer>
    </>
  )
}

/* ================================================================== article */

/** Article: chips · title · intro · Before you start · numbered Steps (screenshot) · tip · Was this helpful? | side. */
export function ArticlePage() {
  const t = useTranslations("help.article")
  const ta = useTranslations("help.actions")
  const tp = useTranslations("help")
  const tpanel = useTranslations("help.panel")
  const { b, date } = useHelpText()
  const slug = useSearchParams().get("slug") ?? ""
  const a = articleBySlug(slug)
  const guides = useGuides()
  const toasts = useHelpToasts()
  const yes = useHelpfulYes()
  const [feedback, setFeedback] = React.useState(false)
  const crumbs = useCrumbs()
  if (!a) {
    return (
      <>
        <PageTitle title={t("notFound")} crumbs={crumbs} back={HELP_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState icon="document-text" title={t("notFound")} description={t("notFoundText")} className="py-16" actions={<Button variant="outline" asChild><Link href={HELP_HREF}>{ta("helpHome")}</Link></Button>} />
          </div>
        </PageContainer>
      </>
    )
  }
  const topic = a.topic ? TOPICS.find((x) => x.id === a.topic) : undefined
  const fullCrumbs = topic ? [...crumbs, { label: b(topic.name), href: topicHref(topic.id) }] : crumbs
  const back = topic ? topicHref(topic.id) : HELP_HREF
  const pdf = () => toasts.pdf(`${a.slug === "send-claims" ? "send-claims-to-nphies" : a.slug}.pdf`)
  const area = a.topic === "billing" ? "billing" : undefined
  const toc = [a.before && "before", "steps", a.slug === "send-claims" && "rejected", a.tip && "deadlines"].filter(Boolean) as ("before" | "steps" | "rejected" | "deadlines")[]
  const related = (a.related ?? []).map(articleBySlug).filter((x): x is Article => !!x)
  const relGuide = a.topic === "billing" ? guides.find((g) => g.id === "bupa-preauth") : undefined
  const doItNow = a.slug === "send-claims" && isTabEnabled("billing", "claims")
  // v17.0: a guided workflow that does this in the app ("Show me in the app").
  const showMe = articleFlow(a.slug)
  return (
    <>
      <PageTitle title={b(a.title)} crumbs={fullCrumbs} back={back} />
      <MobilePageBar
        back={back}
        title={b(a.title)}
        items={[
          { key: "link", icon: "link-2", label: ta("copyLink"), onSelect: toasts.linkCopied },
          { key: "pdf", icon: "document-download", label: ta("pdf"), onSelect: pdf },
          { key: "ask", icon: "message-question", label: ta("ask"), href: askHref(area) },
        ]}
      />
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              <Button variant="outline" onClick={toasts.linkCopied}>
                <Icon name="link-2" size={18} />
                {ta("copyLink")}
              </Button>
              <Button variant="outline" onClick={pdf}>
                <Icon name="document-download" size={18} />
                {ta("pdf")}
              </Button>
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <article className="flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-4 md:p-8">
            <div className="flex flex-wrap gap-2">
              {topic && <Chip tone="accent" icon={topic.icon}>{b(topic.name)}</Chip>}
              <Chip icon="timer-1">{t("read", { n: a.mins })}</Chip>
              <Chip>{t("updated", { date: date(a.updated) })}</Chip>
            </div>
            <h2 className="text-2xl font-semibold text-foreground">{b(a.title)}</h2>
            <p className="text-base text-foreground">{b(a.summary)}</p>
            {a.before && (
              <section id="before" className="flex flex-col gap-2 rounded-[10px] bg-muted p-4">
                <h3 className="text-sm text-foreground">{t("before")}</h3>
                <ul className="flex flex-col gap-2">
                  {a.before.map((x, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                      <Icon name="tick-circle" size={18} className="shrink-0 text-success" />
                      {b(x)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section id="steps" className="flex flex-col gap-4">
              <h3 className="text-lg font-semibold text-foreground">{t("steps")}</h3>
              <ol className="flex flex-col gap-5">
                {a.steps.map((st, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">{i + 1}</span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-sm text-foreground">{b(st.title)}</span>
                      {st.text && <span className="text-sm text-muted-foreground">{b(st.text)}</span>}
                      {a.shotAfter === i + 1 && (
                        <figure className="mt-2 flex flex-col gap-2">
                          <div aria-hidden className="flex flex-col gap-2 rounded-lg border bg-muted p-3">
                            <div className="flex items-center justify-between">
                              <span className="h-2 w-24 rounded-full bg-border" />
                              <span className="rounded-md bg-primary px-2.5 py-1 text-xs text-primary-foreground">{t("shotButton")}</span>
                            </div>
                            {["bg-success", "bg-warning", "bg-success"].map((c, k) => (
                              <div key={k} className="flex items-center gap-3 rounded-md bg-card px-3 py-2">
                                <span className={cn("size-3 rounded-sm", k < 2 ? "bg-primary" : "border")} />
                                <span className="h-1.5 w-32 rounded-full bg-border" />
                                <span className={cn("ms-auto h-1 w-11 rounded-full", c)} />
                              </div>
                            ))}
                          </div>
                          {a.shotCaption && <figcaption className="text-xs text-muted-foreground">{b(a.shotCaption)}</figcaption>}
                        </figure>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
            {a.tip && (
              <div id="deadlines">
                <Note tone="warning">{b(a.tip)}</Note>
              </div>
            )}
            <Helpful label={t("helpful")} onYes={() => yes(a.slug)} onNo={() => setFeedback(true)} />
          </article>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("onPage")} className="max-xl:hidden">
              <ul className="flex flex-col gap-1">
                {toc.map((k, i) => (
                  <li key={k}>
                    <a href={`#${k === "rejected" ? "steps" : k}`} className={cn("block border-s-2 py-1.5 ps-3 text-sm outline-none", i === (a.before ? 1 : 0) ? "border-primary text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                      {t(`toc.${k}`)}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
            {showMe && (
              <Card title={tpanel("showMe")} description={tpanel("showMeSub")}>
                <Button onClick={() => startFlow(showMe.id)}>
                  <Icon name="routing-2" size={18} />
                  {tpanel("showMeStart")}
                </Button>
              </Card>
            )}
            {doItNow && (
              <Card title={t("doIt")} description={t("doItSub", { n: 14 })}>
                <Button asChild>
                  <Link href="/billing/claims">{t("openClaims")}</Link>
                </Button>
              </Card>
            )}
            {(related.length > 0 || relGuide) && (
              <Card title={t("related")}>
                <ul className="flex flex-col">
                  {related.map((r) => (
                    <LinkRow key={r.slug} href={articleHref(r.slug)} title={b(r.title)} sub={tp("mins", { n: r.mins })} />
                  ))}
                  {relGuide && <LinkRow href={guideHref(relGuide.id)} title={b(relGuide.title)} sub={t("guide")} />}
                </ul>
              </Card>
            )}
            <Card title={t("stuck")} description={t("stuckSub")}>
              <Button variant="outline" asChild>
                <Link href={askHref(area)}>
                  <Icon name="message-question" size={18} />
                  {ta("ask")}
                </Link>
              </Button>
            </Card>
          </div>
        </div>
      </PageContainer>
      {feedback && <FeedbackDialog target={a.slug} title={b(a.title)} onOpenChange={setFeedback} />}
    </>
  )
}

/* ================================================================== search */

type Kind = "guide" | "noor" | "news" | "request"
type Hit = { kind: Kind; key: string; title: string; path: string; snippet: string; href: string }
const STEM = 5
const stems = (q: string) =>
  q
    .toLowerCase()
    .replace(/[“”"'.,؟?]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .map((w) => w.slice(0, STEM))
const hits = (hay: string, words: string[]) => {
  const h = hay.toLowerCase()
  return words.length > 0 && words.every((w) => h.includes(w))
}

/** One search over vendor guides, Al Noor guides, release notes and the clinic's support requests. */
export function SearchPage() {
  const t = useTranslations("help.search")
  const ta = useTranslations("help.actions")
  const tk = useTranslations("help.search.kind")
  const { b, ar } = useHelpText()
  const q = useSearchParams().get("q") ?? ""
  const guides = useGuides()
  const requests = useRequests()
  const crumbs = useCrumbs()
  const [filter, setFilter] = React.useState<"all" | Kind>("all")
  const [asking, setAsking] = React.useState(false)
  const words = stems(q)
  const all: Hit[] = []
  const both = (v: Bi) => `${v.en} ${v.ar}`
  for (const a of ARTICLES) {
    const hay = [both(a.title), both(a.summary), ...a.steps.map((s) => both(s.title) + " " + (s.text ? both(s.text) : ""))].join(" ")
    if (hits(hay, words)) {
      const tp = a.topic ? TOPICS.find((x) => x.id === a.topic) : undefined
      all.push({ kind: "guide", key: a.slug, title: b(a.title), path: [tp && b(tp.name), a.section && (a.section.en.startsWith("Claims") ? (ar ? "المطالبات" : "Claims") : b(a.section))].filter(Boolean).join(" › "), snippet: `…${b(a.snippet ?? a.summary).replace(/^…|…$/g, "")}…`, href: articleHref(a.slug) })
    }
  }
  for (const g of guides.filter((x) => x.status !== "draft")) {
    const hay = [both(g.title), both(g.summary), g.roles.join(" "), ...g.blocks.map((bl) => (bl.kind === "steps" ? bl.items.map(both).join(" ") : bl.kind === "heading" || bl.kind === "tip" ? both(bl.text) : ""))].join(" ")
    if (hits(hay, words)) all.push({ kind: "noor", key: g.id, title: b(g.title), path: t("noorPath", { what: g.roles.includes("claims") ? t("claims") : t("howTo") }), snippet: `…${b(g.summary)}…`, href: guideHref(g.id) })
  }
  for (const r of RELEASES) for (const c of r.changes) if (hits(`${both(c.title)} ${both(c.text)}`, words)) all.push({ kind: "news", key: r.version + c.title.en, title: b(c.title), path: t("newsPath", { v: r.version }), snippet: `…${b(c.text).replace(/\.$/, "")}…`, href: "/help/whats-new" })
  for (const r of requests) {
    const hay = [both(r.subject), ...r.messages.map((m) => both(m.text))].join(" ")
    if (hits(hay, words)) {
      const m = [...r.messages].reverse().find((x) => x.from === "support" && hits(both(x.text), words.slice(-1)))
      all.push({ kind: "request", key: r.id, title: b(r.subject), path: t("requestPath", { id: `⁦${r.id}⁩` }), snippet: m ? `…${b(m.text).split(". ").find((x) => hits(x, words.slice(-1))) ?? b(m.text)}…` : "", href: requestHref(r.id) })
    }
  }
  const kinds: ("all" | Kind)[] = ["all", "guide", "noor", "news", "request"]
  const count = (k: "all" | Kind) => (k === "all" ? all.length : all.filter((h) => h.kind === k).length)
  const list = filter === "all" ? all : all.filter((h) => h.kind === filter)
  const hr = /zakat|زكاة|salary|payroll|bonus|رواتب|مكافآت/i.test(q)
  return (
    <>
      <PageTitle title={t("title")} crumbs={crumbs} back={HELP_HREF} />
      <MobilePageBar back={HELP_HREF} title={t("title")} />
      <PageContainer>
        <div className="flex gap-6">
          <TopicsMenu />
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <SearchBox key={q} initial={q} />
            {all.length === 0 ? (
              <div className="flex flex-col items-center gap-4 rounded-xl border bg-card px-4 py-12 text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Icon name="search-normal-1" size={24} />
                </span>
                <h2 className="text-lg font-semibold text-foreground">{t("none", { q })}</h2>
                <p className="max-w-110 text-sm text-muted-foreground">{hr ? t("noneHr") : t("noneText")}</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="text-xs text-muted-foreground">{t("try")}</span>
                  {(t("tryList").split("|") as string[]).map((x) => (
                    <Link key={x} href={searchHref(x)} className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground hover:text-foreground">
                      {x}
                    </Link>
                  ))}
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button asChild>
                    <Link href={askHref()}>{ta("ask")}</Link>
                  </Button>
                  <Button variant="outline" onClick={() => setAsking(true)}>
                    {ta("askGuide")}
                  </Button>
                </div>
              </div>
            ) : (
              <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
                <div className="-mx-1 overflow-x-auto px-1">
                  <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("title")} className="*:h-6 max-md:min-w-max" options={kinds.map((k) => ({ value: k, label: t(`filter.${k}`, { n: count(k) }) }))} />
                </div>
                <ul className="flex flex-col">
                  {list.map((h) => (
                    <li key={h.kind + h.key} className="border-b last:border-b-0">
                      <Link href={h.href} className="flex flex-col gap-1 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                        <span className="flex flex-wrap items-center gap-2">
                          <Chip tone={h.kind === "noor" ? "success" : h.kind === "news" ? "info" : h.kind === "request" ? "warning" : "accent"}>{tk(h.kind)}</Chip>
                          <span className="text-xs text-muted-foreground">{h.path}</span>
                        </span>
                        <span className="text-sm text-primary">{h.title}</span>
                        {h.snippet && <span className="text-xs text-muted-foreground">{h.snippet}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center gap-3 rounded-[10px] bg-muted p-3">
                  <span className="flex-1 text-sm text-foreground">{t("notWhat")}</span>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={askHref()}>{ta("ask")}</Link>
                  </Button>
                </div>
              </section>
            )}
          </div>
        </div>
      </PageContainer>
      {asking && <AskGuideDialog topic={q} onOpenChange={setAsking} />}
    </>
  )
}
