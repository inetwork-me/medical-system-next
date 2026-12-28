"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link, useRouter } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { usePageTitle } from "@/components/shell/page-title"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { BRANCH_NAME } from "@/modules/stock/data"
import { INCIDENT, MOST_READ, POPULAR, RELEASES, SERVICES, TOPICS, VIEWER, articleBySlug, shownTopics, type Guide } from "./data"
import { useGuides, useRequests } from "./store"
import { FlowRow } from "./panel-parts"
import { allFlows, startFlow } from "@/components/flows/flow-host"
import { moduleById, type ModuleId } from "@/config/modules"
import {
  Card,
  ChangeChip,
  GUIDES_HREF,
  HelpFrame,
  LinkRow,
  MiniStat,
  StatGrid,
  NEWS_HREF,
  NEW_REQUEST_HREF,
  Note,
  REQUESTS_HREF,
  STATUS_HREF,
  articleHref,
  guideHref,
  num,
  searchHref,
  topicHref,
  useHelpText,
} from "./parts"

/** "Olaya · reception · updated 18 Nov" / "All branches · claims · review due". */
export function useGuideLine() {
  const t = useTranslations("help.guides")
  const tr = useTranslations("help.roles")
  const { b, date, ar } = useHelpText()
  return (g: Guide, withDate = true) => {
    const where = g.branches === "all" ? t("allBranches") : g.branches.map((x) => b(BRANCH_NAME[x])).join(ar ? "، " : ", ")
    // "lab, nurses, doctors" / "المختبر والتمريض والأطباء".
    const who = ar ? g.roles.map((r) => tr(r)).join(" و") : g.roles.map((r) => tr(r).toLowerCase()).join(", ")
    const tail = g.status === "reviewDue" ? t("reviewDueShort") : withDate ? t("updatedOn", { date: date(g.updated) }) : ""
    return [where, who, tail].filter(Boolean).join(" · ")
  }
}

/** Search box used on Home, Topic and Search (submits to /help/search). */
export function SearchBox({ initial = "", big, className }: { initial?: string; big?: boolean; className?: string }) {
  const t = useTranslations("help.search")
  const router = useRouter()
  const [q, setQ] = React.useState(initial)
  return (
    <form
      role="search"
      className={cn("flex gap-2", className)}
      onSubmit={(e) => {
        e.preventDefault()
        if (q.trim()) router.push(searchHref(q.trim()))
      }}
    >
      <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={big ? t("placeholderHome") : t("placeholder")} aria-label={t("label")} startIcon={<Icon name="search-normal-1" size={16} />} className="flex-1 bg-card" />
      <Button type="submit">{t("go")}</Button>
    </form>
  )
}

function Hero() {
  const t = useTranslations("help.home")
  const { b } = useHelpText()
  return (
    <section className="flex flex-col items-center gap-4 rounded-xl bg-accent px-4 py-8 text-center md:px-10">
      <h2 className="text-2xl font-semibold text-foreground">{t("hello", { name: b(VIEWER.first) })}</h2>
      <p className="text-sm text-muted-foreground">{t("heroSub")}</p>
      <SearchBox big className="w-full max-w-160" />
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-xs text-muted-foreground">{t("popular")}</span>
        {POPULAR.map((p) => (
          <Link key={p.label.en} href={searchHref(b(p.q))} className="rounded-full border bg-card px-2.5 py-0.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {b(p.label)}
          </Link>
        ))}
      </div>
    </section>
  )
}

function Topics() {
  const t = useTranslations("help.home")
  const { b } = useHelpText()
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">{t("browse")}</h2>
      <ul className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
        {shownTopics().map((tp) => (
          <li key={tp.id}>
            <Link href={topicHref(tp.id)} className="flex items-center gap-3 rounded-xl border bg-card p-4 outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <Icon name={tp.icon} size={20} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm text-foreground">{b(tp.name)}</span>
                <span className="text-xs text-muted-foreground">{t("articles", { n: tp.count })}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <ul className="flex flex-col rounded-xl border bg-card px-4 md:hidden">
        {shownTopics().map((tp) => (
          <LinkRow key={tp.id} href={topicHref(tp.id)} icon={tp.icon} title={b(tp.name)} sub={t("articles", { n: tp.count })} />
        ))}
      </ul>
    </section>
  )
}

/**
 * Help center · "Do it step by step" (v17.0): every guided workflow the user can run here, grouped by module. Each one
 * walks them through the real task on the real screens. Hidden when none is available (modules off, no permission).
 */
export function StepByStep() {
  const t = useTranslations("help.panel")
  const tn = useTranslations("shell.nav")
  const groups = allFlows()
  if (!groups.length) return null
  const row = "flex w-full items-center gap-3 py-3 text-start outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 rounded-sm"
  return (
    <Card title={t("flows")} description={t("flowsCenter")}>
      <div className="grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => (
          <section key={g.module} className="flex min-w-0 flex-col gap-1">
            <h3 className="text-xs font-semibold text-muted-foreground">{tn((moduleById(g.module as ModuleId)?.labelKey ?? g.module) as "dashboard")}</h3>
            <ul className="flex flex-col">
              {g.flows.map((f) => (
                <li key={f.id} className="border-b last:border-b-0">
                  <FlowRow f={f} className={row} onStart={() => startFlow(f.id)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Card>
  )
}

export function AlNoorGuidesCard() {
  const t = useTranslations("help.home")
  const ta = useTranslations("help.actions")
  const { b } = useHelpText()
  const line = useGuideLine()
  const guides = useGuides().filter((g) => g.status !== "draft").slice(0, 4)
  return (
    <Card
      title={t("guides")}
      description={t("guidesSub")}
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={GUIDES_HREF}>{ta("all")}</Link>
        </Button>
      }
    >
      <ul className="flex flex-col">
        {guides.map((g) => (
          <LinkRow key={g.id} href={guideHref(g.id)} icon="buildings" title={b(g.title)} sub={line(g)} />
        ))}
      </ul>
    </Card>
  )
}

function Support() {
  const t = useTranslations("help.home")
  const reqs = useRequests()
  const open = reqs.filter((r) => r.status !== "solved")
  const waiting = reqs.filter((r) => r.status === "waiting")
  const { b } = useHelpText()
  return (
    <Card title={t("support")} description={t("supportSub")} className="h-full">
      <StatGrid>
        <MiniStat label={t("open")} value={num(open.length)} />
        <MiniStat label={t("waitingYou")} value={num(waiting.length)} caption={waiting[0] ? b(waiting[0].subject).split(" ").slice(0, 2).join(" ") : undefined} tone="warning" />
      </StatGrid>
      <div className="grid grid-cols-2 gap-2">
        <Button asChild>
          <Link href={NEW_REQUEST_HREF}>{t("newRequest")}</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href={REQUESTS_HREF}>{t("yourRequests")}</Link>
        </Button>
      </div>
      <Note tone="warning" icon="call">
        {t("urgent", { phone: "⁦920000111⁩" })}
      </Note>
    </Card>
  )
}

function News() {
  const t = useTranslations("help.home")
  const ta = useTranslations("help.actions")
  const { b, date } = useHelpText()
  const r = RELEASES[0]
  // The three highlights, then the two v11.2 items (Sales and Stock, Help in the collapsed sidebar).
  const changes = [RELEASES[0].changes[0], RELEASES[0].changes[1], RELEASES[1].changes[0], RELEASES[0].changes[3], RELEASES[0].changes[4]]
  return (
    <Card
      title={t("news")}
      description={t("release", { v: r.version, date: date(r.date) })}
      className="h-full"
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={NEWS_HREF}>{ta("all")}</Link>
        </Button>
      }
    >
      <ul className="flex flex-col gap-3">
        {changes.map((c) => (
          <li key={c.title.en} className="flex items-center gap-2 text-sm text-foreground">
            <ChangeChip kind={c.kind} />
            {b(c.title)}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Status() {
  const t = useTranslations("help.home")
  const ts = useTranslations("help.status.service")
  const ta = useTranslations("help.actions")
  const { b } = useHelpText()
  const shown = SERVICES.filter((s) => s.onHome)
  return (
    <Card
      title={t("status")}
      description={t("statusSub")}
      className="h-full"
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={STATUS_HREF}>{ta("details")}</Link>
        </Button>
      }
    >
      <Note tone="warning">{b(INCIDENT.bannerShort)}</Note>
      <ul className="flex flex-col gap-2.5">
        {shown.map((s) => (
          <li key={s.id} className="flex items-center gap-2 text-sm">
            <span className={cn("size-2 rounded-full", s.state === "ok" ? "bg-success" : "bg-warning")} aria-hidden />
            <span className="flex-1 text-foreground">{b(s.name)}</span>
            <span className={cn("text-xs", s.state === "ok" ? "text-muted-foreground" : "text-warning")}>{ts(s.state)}</span>
          </li>
        ))}
      </ul>
      <span className="text-xs text-muted-foreground">{t("more", { n: SERVICES.length - shown.length })}</span>
    </Card>
  )
}

/** Help home: hero search · topics · most read | Al Noor guides · contact support | what's new | system status. */
export function HelpHome() {
  const t = useTranslations("help.home")
  const tn = useTranslations("shell.nav")
  const { b } = useHelpText()
  const tp = useTranslations("help")
  usePageTitle({ title: tn("help"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })
  return (
    <HelpFrame>
      <Hero />
      <Topics />
      <StepByStep />
      <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
        <Card title={t("mostRead")} description={t("mostReadSub")}>
          <ul className="flex flex-col">
            {MOST_READ.map(articleBySlug).map(
              (a) =>
                a && (
                  <LinkRow
                    key={a.slug}
                    href={articleHref(a.slug)}
                    icon="document-text"
                    title={b(a.title)}
                    sub={`${a.topic ? b(TOPICS.find((x) => x.id === a.topic)!.name) : ""} · ${tp("mins", { n: a.mins })}`}
                  />
                )
            )}
          </ul>
        </Card>
        <AlNoorGuidesCard />
      </div>
      <div className="grid gap-4 md:auto-rows-fr md:grid-cols-2 xl:grid-cols-3 xl:gap-6">
        <Support />
        <News />
        <Status />
      </div>
    </HelpFrame>
  )
}
