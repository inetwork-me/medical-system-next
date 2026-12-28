"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { getHelpTopic, listHelpTopics } from "@/lib/api"
import { cn } from "@/lib/utils"
import { PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { useSampleData } from "@/components/shell/session"
import { Icon, type IconName } from "@/components/ds/icon"
import { Skeleton } from "@/components/ui/skeleton"
import { TopicPage } from "./learn"
import { HelpLoadFailed, HelpMissing, both, keepForSession, useHelpRead } from "./live"
import { Card, HELP_HREF, LinkRow, MobilePageBar, articleHref, topicHref, useHelpText } from "./parts"

const readTopics = keepForSession(() => listHelpTopics().then((r) => r.data))

/** Topics menu with the real number of articles. While it cannot be read the rest of the page still works. */
export function LiveTopicsMenu({ active }: { active: string | null }) {
  const t = useTranslations("help.topic")
  const { b } = useHelpText()
  const topics = useHelpRead("topics", readTopics)
  if (topics.state !== "ready" && topics.state !== "loading") return null
  return (
    <nav aria-label={t("menu")} aria-busy={topics.state === "loading"} className="hidden w-60 shrink-0 flex-col gap-1 self-start rounded-xl border bg-card p-3 xl:flex">
      <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">{t("menu")}</p>
      {topics.state === "loading" && Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="my-1 h-7 rounded-md" />)}
      {topics.data?.map((tp) => {
        const on = tp.key === active
        return (
          <Link
            key={tp.key}
            href={topicHref(tp.key)}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              on ? "bg-accent text-primary" : "text-foreground hover:bg-muted/60"
            )}
          >
            <Icon name={tp.icon as IconName} size={18} variant={on ? "bold" : "linear"} />
            <span className="flex-1">{b(both(tp.name_en, tp.name_ar))}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{tp.articles}</span>
          </Link>
        )
      })}
    </nav>
  )
}

/** The same topics in one row that scrolls sideways, for a screen without room for the menu (HLP-11). */
export function LiveTopicsStrip() {
  const t = useTranslations("help.topic")
  const { b } = useHelpText()
  const topics = useHelpRead("topics", readTopics)
  if (topics.state !== "ready" || topics.data.length === 0) return null
  return (
    <nav aria-label={t("menu")} className="-mx-1 overflow-x-auto px-1 xl:hidden">
      <ul className="flex min-w-max gap-2 py-1">
        {topics.data.map((tp) => (
          <li key={tp.key}>
            <Link href={topicHref(tp.key)} className="flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <Icon name={tp.icon as IconName} size={14} />
              {b(both(tp.name_en, tp.name_ar))}
              <span className="text-muted-foreground tabular-nums">{tp.articles}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function TopicLoading() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-4 xl:gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-32" />
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
          <Skeleton className="h-6 w-40" />
          {[0, 1, 2].map((j) => (
            <Skeleton key={j} className="h-10 w-full" />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Topic on a real session (HLP-01): the menu, then one card per section with its article rows. */
export function LiveTopicPage() {
  const t = useTranslations("help.topic")
  const tn = useTranslations("shell.nav")
  const { b, date } = useHelpText()
  const key = useSearchParams().get("topic")
  const topic = useHelpRead(key && /^[A-Za-z0-9_-]{1,40}$/.test(key) ? key : null, (k, signal) => getHelpTopic(k, signal).then((r) => r.data))
  const d = topic.data
  const title = d ? b(both(d.name_en, d.name_ar)) : topic.state === "missing" ? t("notFound") : tn("help")
  return (
    <>
      <PageTitle title={title} crumbs={[{ label: tn("help"), href: HELP_HREF }]} back={HELP_HREF} />
      <MobilePageBar back={HELP_HREF} title={title} />
      <PageContainer>
        <div className="flex gap-6">
          <LiveTopicsMenu active={d?.key ?? key} />
          <div className="flex min-w-0 flex-1 flex-col gap-4 xl:gap-6">
            {topic.state === "loading" && <TopicLoading />}
            {topic.state === "error" && <HelpLoadFailed onRetry={topic.reload} />}
            {topic.state === "missing" && <HelpMissing title={t("notFound")} />}
            {d && (
              <>
                <div className="flex flex-col gap-1">
                  <h2 className="text-xl font-semibold text-foreground">{title}</h2>
                  <p className="text-xs text-muted-foreground">{d.changed_on ? t("subUpdated", { n: d.articles, date: date(d.changed_on) }) : t("sub", { n: d.articles })}</p>
                </div>
                {d.sections.map((s, i) => (
                  <Card key={i} title={s.name_en ? b(both(s.name_en, s.name_ar)) : t("articles")}>
                    <ul className="flex flex-col">
                      {s.articles.map((a) => (
                        <LinkRow key={a.slug} href={articleHref(a.slug)} icon="document-text" title={b(both(a.title_en, a.title_ar))} sub={t("read", { n: a.minutes })} />
                      ))}
                    </ul>
                  </Card>
                ))}
              </>
            )}
          </div>
        </div>
      </PageContainer>
    </>
  )
}

/** The API on a real session, the sample content in the sample build. */
export function TopicRoute() {
  return useSampleData() ? <TopicPage /> : <LiveTopicPage />
}
