"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { dateFormatter } from "@/i18n/dates"
import { Link, useRouter } from "@/i18n/navigation"
import { getHelpHome, type ApiHelpHome } from "@/lib/api"
import { readOrgBranding, subscribeOrgBranding } from "@/lib/org"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { usePageTitle } from "@/components/shell/page-title"
import { useSampleData, useSessionUser } from "@/components/shell/session"
import { Icon, type IconName } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { HelpHome, StepByStep } from "./home"
import { HelpLoadFailed, both, useHelpRead } from "./live"
import {
  Card,
  ChangeChip,
  GUIDES_HREF,
  HelpFrame,
  LinkRow,
  MiniStat,
  NEWS_HREF,
  NEW_REQUEST_HREF,
  Note,
  REQUESTS_HREF,
  STATUS_HREF,
  StatGrid,
  articleHref,
  guideHref,
  num,
  topicHref,
  useHelpText,
} from "./parts"
import { wordsHref } from "./search-words"
import { setOpenSupportRequests } from "./support-badge"

/** The box works at once; the popular words come with the answer. */
function Hero({ popular }: { popular: string[] }) {
  const t = useTranslations("help.home")
  const ts = useTranslations("help.search")
  const { b } = useHelpText()
  const user = useSessionUser()
  const router = useRouter()
  const [q, setQ] = React.useState("")
  return (
    <section className="flex flex-col items-center gap-4 rounded-xl bg-accent px-4 py-8 text-center md:px-10">
      <h2 className="text-2xl font-semibold text-foreground">{t("hello", { name: b(user.shortName) })}</h2>
      <p className="text-sm text-muted-foreground">{t("heroSub")}</p>
      <form
        role="search"
        className="flex w-full max-w-160 gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (q.trim()) router.push(wordsHref(q.trim()))
        }}
      >
        <Input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={ts("placeholderHome")} aria-label={ts("label")} startIcon={<Icon name="search-normal-1" size={16} />} className="flex-1 bg-card" />
        <Button type="submit">{ts("go")}</Button>
      </form>
      {popular.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs text-muted-foreground">{t("popular")}</span>
          {popular.map((p) => (
            <Link key={p} href={wordsHref(p)} className="rounded-full border bg-card px-2.5 py-0.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
              {p}
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

function Topics({ topics }: { topics: ApiHelpHome["topics"] }) {
  const t = useTranslations("help.home")
  const { b } = useHelpText()
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-foreground">{t("browse")}</h2>
      <ul className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
        {topics.map((tp) => (
          <li key={tp.key}>
            <Link href={topicHref(tp.key)} className="flex items-center gap-3 rounded-xl border bg-card p-4 outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <Icon name={tp.icon as IconName} size={20} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm text-foreground">{b(both(tp.name_en, tp.name_ar))}</span>
                <span className="text-xs text-muted-foreground">{t("articles", { n: tp.articles })}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <ul className="flex flex-col rounded-xl border bg-card px-4 md:hidden">
        {topics.map((tp) => (
          <LinkRow key={tp.key} href={topicHref(tp.key)} icon={tp.icon as IconName} title={b(both(tp.name_en, tp.name_ar))} sub={t("articles", { n: tp.articles })} />
        ))}
      </ul>
    </section>
  )
}

/** The six articles the group read most this month, without names or numbers (D450). */
function MostRead({ rows, group }: { rows: ApiHelpHome["most_read"]; group: string }) {
  const t = useTranslations("help.home")
  const tp = useTranslations("help")
  const { b } = useHelpText()
  return (
    <Card title={t("mostRead")} description={group ? t("mostReadSubOf", { name: group }) : undefined}>
      <ul className="flex flex-col">
        {rows.map((a) => (
          <LinkRow key={a.slug} href={articleHref(a.slug)} icon="document-text" title={b(both(a.title_en, a.title_ar))} sub={`${b(both(a.topic_en, a.topic_ar))} · ${tp("mins", { n: a.minutes })}`} />
        ))}
      </ul>
    </Card>
  )
}

function Guides({ rows, group }: { rows: ApiHelpHome["guides"]; group: string }) {
  const t = useTranslations("help.home")
  const tt = useTranslations("help.tabs")
  const tg = useTranslations("help.guides")
  const ta = useTranslations("help.actions")
  const { b, ar, date } = useHelpText()
  const list = (names: { name_en: string; name_ar: string | null }[]) => names.map((x) => b(both(x.name_en, x.name_ar))).join(ar ? "، " : ", ")
  return (
    <Card
      title={group ? tt("guidesOf", { name: group }) : tt("guidesPlain")}
      description={t("guidesSub")}
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={GUIDES_HREF}>{ta("all")}</Link>
        </Button>
      }
    >
      <ul className="flex flex-col">
        {rows.map((g) => (
          <LinkRow
            key={g.id}
            href={guideHref(String(g.id))}
            icon="buildings"
            title={<span lang={g.language}>{g.title}</span>}
            sub={[g.branches.length === 0 ? tg("allBranches") : list(g.branches), list(g.roles), tg("updatedOn", { date: date(g.updated_on) })].filter(Boolean).join(" · ")}
          />
        ))}
      </ul>
    </Card>
  )
}

/** "Sun–Thu" for days in a row, "Sun, Tue" for others. 0 is Sunday. */
function useDays() {
  const { ar, locale } = useHelpText()
  const f = dateFormatter(locale)
  // 1 January 2023 was a Sunday.
  const name = (d: number) => f.weekdayShort(`2023-01-0${d + 1}`)
  return (days: number[]) => {
    const sorted = [...new Set(days)].filter((d) => d >= 0 && d <= 6).sort((x, y) => x - y)
    const row = sorted.length > 2 && sorted[sorted.length - 1] - sorted[0] === sorted.length - 1
    return row ? `${name(sorted[0])}–${name(sorted[sorted.length - 1])}` : sorted.map(name).join(ar ? "، " : ", ")
  }
}

/** The person's own numbers. Hours and the phone number only when our support lead has set them (D468). */
function Support({ s }: { s: ApiHelpHome["support"] }) {
  const t = useTranslations("help.home")
  const tav = useTranslations("common.availability")
  const days = useDays()
  const hours = s.hours ? t("supportHours", { days: days(s.hours.days), from: s.hours.from, to: s.hours.to }) : null
  const line = [hours, s.urgent_any_time ? t("supportUrgent") : null].filter(Boolean).join(" · ")
  const phone = s.phone ? `⁦${s.phone}⁩` : null
  return (
    <Card title={t("support")} description={line || undefined} className="h-full">
      {s.counts && (
        <StatGrid>
          <MiniStat label={t("open")} value={num(s.counts.open)} />
          <MiniStat label={t("waitingYou")} value={num(s.counts.waiting)} caption={s.waiting_subject ? s.waiting_subject.split(" ").slice(0, 2).join(" ") : undefined} tone="warning" />
        </StatGrid>
      )}
      <div className="grid grid-cols-2 gap-2">
        {holdsPermission("help.requests.create") && (
          <Button asChild>
            <Link href={NEW_REQUEST_HREF}>{t("newRequest")}</Link>
          </Button>
        )}
        {s.counts && (
          <Button variant="outline" asChild>
            <Link href={REQUESTS_HREF}>{t("yourRequests")}</Link>
          </Button>
        )}
      </div>
      {phone ? (
        <Note tone="warning" icon="call">
          {t(s.urgent_any_time ? "urgent" : "urgentPhone", { phone })}
        </Note>
      ) : (
        <Note>{t("noPhone")}</Note>
      )}
      {/* Our team cannot answer yet (D49): the texts stay and the card says so. */}
      {!s.answers_open && <span className="text-xs text-muted-foreground">{tav("notAvailable")}</span>}
    </Card>
  )
}

function News({ r }: { r: NonNullable<ApiHelpHome["release"]> }) {
  const t = useTranslations("help.home")
  const ta = useTranslations("help.actions")
  const { b, date } = useHelpText()
  return (
    <Card
      title={t("news")}
      description={t("release", { v: r.version, date: date(r.released_on) })}
      className="h-full"
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={NEWS_HREF}>{ta("all")}</Link>
        </Button>
      }
    >
      <ul className="flex flex-col gap-3">
        {r.changes.map((c) => (
          <li key={c.id} className="flex items-center gap-2 text-sm text-foreground">
            <ChangeChip kind={c.kind} />
            {b(both(c.title_en, c.title_ar))}
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Our team's notices, and services with the reason nothing is said about them: nothing measures them (D453). */
function Status({ s }: { s: ApiHelpHome["status"] }) {
  const t = useTranslations("help.home")
  const ts = useTranslations("help.statusPage.service")
  const ta = useTranslations("help.actions")
  const tav = useTranslations("common.availability")
  const { b } = useHelpText()
  return (
    <Card
      title={t("status")}
      className="h-full"
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={STATUS_HREF}>{ta("details")}</Link>
        </Button>
      }
    >
      {s.incidents.map((x) => (
        <Note key={x.id} tone="warning">
          {b(both(x.title_en, x.title_ar))}
        </Note>
      ))}
      <ul className="flex flex-col gap-2.5">
        {s.services.map((x) => (
          <li key={x.key} className="flex items-center gap-2 text-sm">
            <span className="flex-1 text-foreground">{ts(`${x.key}.name`)}</span>
            <span className="text-end text-xs text-muted-foreground">{tav(x.reason === "third_party" ? "thirdParty" : "notAvailable")}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function CardLoading({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
      <Skeleton className="h-6 w-40" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  )
}

function HomeLoading() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-4 xl:gap-6">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-18 w-full rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2 xl:gap-6">
        <CardLoading rows={6} />
        <CardLoading rows={4} />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 xl:gap-6">
        <CardLoading rows={3} />
        <CardLoading rows={5} />
        <CardLoading rows={4} />
      </div>
    </div>
  )
}

/** Help home on a real session (HLP-12): one request for all parts. A part without content is not shown. */
function LiveHelpHome() {
  const tn = useTranslations("shell.nav")
  const { b, locale } = useHelpText()
  const branding = React.useSyncExternalStore(subscribeOrgBranding, readOrgBranding, () => null)
  const group = branding ? b(branding.short) : ""
  const home = useHelpRead(locale, (key, signal) => getHelpHome(key, signal).then((r) => r.data))
  usePageTitle({ title: tn("help"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })
  const d = home.data
  const open = d?.support.counts?.open
  // The number on the "Support requests" tab comes with this answer.
  React.useEffect(() => {
    if (open !== undefined) setOpenSupportRequests(open)
  }, [open])
  return (
    <HelpFrame>
      <Hero popular={d?.popular ?? []} />
      {home.state === "loading" && <HomeLoading />}
      {(home.state === "error" || home.state === "missing") && <HelpLoadFailed onRetry={home.reload} />}
      {d && (
        <>
          {d.topics.length > 0 && <Topics topics={d.topics} />}
          <StepByStep />
          {(d.most_read.length > 0 || d.guides.length > 0) && (
            <div className={cn("grid gap-4 xl:gap-6", d.most_read.length > 0 && d.guides.length > 0 && "xl:grid-cols-2")}>
              {d.most_read.length > 0 && <MostRead rows={d.most_read} group={group} />}
              {d.guides.length > 0 && <Guides rows={d.guides} group={group} />}
            </div>
          )}
          <div className={cn("grid gap-4 md:auto-rows-fr md:grid-cols-2 xl:gap-6", d.release && "xl:grid-cols-3")}>
            <Support s={d.support} />
            {d.release && <News r={d.release} />}
            <Status s={d.status} />
          </div>
        </>
      )}
    </HelpFrame>
  )
}

/** The API on a real session, the sample content in the sample build. */
export function HomeRoute() {
  return useSampleData() ? <HelpHome /> : <LiveHelpHome />
}
