"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { MODULES } from "@/config/modules"
import { Link } from "@/i18n/navigation"
import { getHelpRoadmap, listHelpReleases, type ApiHelpChange, type ApiHelpRelease, type ApiHelpReleaseKind } from "@/lib/api"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { Unavailable } from "@/components/auth/parts"
import { liveFlow, startFlow } from "@/components/flows/flow-host"
import { usePageTitle } from "@/components/shell/page-title"
import { useSampleData } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { HelpLoadFailed, both, keepForSession, useHelpRead } from "./live"
import { NewsTab } from "./news"
import { Card, ChangeChip, Chip, HelpFrame, RoadBadge, useHelpText } from "./parts"

const KINDS: ApiHelpReleaseKind[] = ["all", "new", "improved", "fixed"]

const readRoadmap = keepForSession(() => getHelpRoadmap().then((r) => r.data))

/** May this person open the page now: its module is on at the branch and in the person's role. */
function canOpen(link: string) {
  if (link === "/settings" || link.startsWith("/settings/")) return can("settings")
  const m = MODULES.find((x) => link === x.href || link.startsWith(`${x.href}/`))
  return !!m && isModuleEnabled(m.id) && can(m.id)
}

function ShowMe({ c }: { c: ApiHelpChange }) {
  const t = useTranslations("help.news")
  const flow = c.flow ? liveFlow(c.flow) : undefined
  if (flow) {
    return (
      <Button variant="outline" size="sm" className="mt-1 self-start" onClick={() => startFlow(flow.id)}>
        {t("showMe")}
      </Button>
    )
  }
  if (!c.link || !canOpen(c.link)) return null
  return (
    <Button variant="outline" size="sm" className="mt-1 self-start" asChild>
      <Link href={c.link}>{t("showMe")}</Link>
    </Button>
  )
}

function ReleaseCard({ r }: { r: ApiHelpRelease }) {
  const t = useTranslations("help.news")
  const { b, date } = useHelpText()
  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold text-foreground">{t("release", { v: r.version })}</h2>
        {r.latest && <StatusBadge tone="info">{t("latest")}</StatusBadge>}
        <span className="ms-auto text-xs text-muted-foreground">{date(r.released_on, true)}</span>
      </header>
      <ul className="flex flex-col">
        {r.changes.map((c) => (
          <li key={c.id} className="flex flex-col gap-1.5 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-2">
              <ChangeChip kind={c.kind} />
              <Chip>{b(both(c.module_en, c.module_ar))}</Chip>
            </div>
            <span className="text-sm font-medium text-foreground">{b(both(c.title_en, c.title_ar))}</span>
            <span className="text-sm text-muted-foreground">{b(both(c.text_en, c.text_ar))}</span>
            <ShowMe c={c} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The releases for one search and kind: the first four, then four more at a time from the server. */
function Releases({ search, kind }: { search: string; kind: ApiHelpReleaseKind }) {
  const t = useTranslations("help.news")
  const ta = useTranslations("help.actions")
  const { locale } = useHelpText()
  const first = useHelpRead(`${kind}|${locale}|${search}`, (_, signal) => listHelpReleases({ search, locale, kind, page: 1 }, signal))
  const [more, setMore] = React.useState<{ page: number; rows: ApiHelpRelease[] }>({ page: 1, rows: [] })
  const [busy, setBusy] = React.useState(false)

  if (first.state === "loading") return <NewsLoading />
  if (!first.data) return <HelpLoadFailed onRetry={first.reload} />

  const rows = [...first.data.data, ...more.rows]
  const total = first.data.meta.total
  if (rows.length === 0) return <p className="rounded-xl border bg-card py-10 text-center text-sm text-muted-foreground">{t(search || kind !== "all" ? "none" : "noneYet")}</p>

  const showMore = async () => {
    setBusy(true)
    try {
      const page = more.page + 1
      const res = await listHelpReleases({ search, locale, kind, page })
      setMore((m) => ({ page, rows: [...m.rows, ...res.data] }))
    } catch {
      toast.error(t("moreFailed"), { retry: () => void showMore() })
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {rows.map((r) => (
        <ReleaseCard key={r.version} r={r} />
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">{t("showing", { n: rows.length, total })}</p>
        {rows.length < total && (
          <Button variant="outline" size="sm" loading={busy} onClick={showMore}>
            {ta("showMore")}
          </Button>
        )}
      </div>
    </>
  )
}

function NewsLoading() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-4 xl:gap-6">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ))}
    </div>
  )
}

/** Coming next: hidden when we promise nothing, and when it cannot be read. */
function ComingNext() {
  const t = useTranslations("help.news")
  const { b } = useHelpText()
  const roadmap = useHelpRead("roadmap", readRoadmap)
  if (roadmap.state === "loading") return <Skeleton className="h-48 w-full rounded-xl" />
  if (!roadmap.data?.length) return null
  return (
    <Card title={t("next")} description={t("nextSub")}>
      <ul className="flex flex-col">
        {roadmap.data.map((x) => (
          <li key={x.title_en} className="flex items-start gap-3 border-b py-3 first:pt-0 last:border-b-0">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm text-foreground">{b(both(x.title_en, x.title_ar))}</span>
              <span className="text-xs text-muted-foreground">{b(both(x.text_en, x.text_ar))}</span>
            </div>
            <RoadBadge status={x.stage} />
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** What's new on a real session (HLP-03). The emails wait for a mail service and "Send an idea" for the support requests (HLP-09): both say so. */
export function LiveNewsTab() {
  const t = useTranslations("help.news")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("help.tabs")
  const [q, setQ] = React.useState("")
  const [search, setSearch] = React.useState("")
  const [kind, setKind] = React.useState<ApiHelpReleaseKind>("all")
  usePageTitle({ title: tt("news"), crumbs: [{ label: tn("help"), href: "/help" }] })
  React.useEffect(() => {
    const timer = window.setTimeout(() => setSearch(q.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [q])
  return (
    <HelpFrame
      actions={
        <Unavailable reason="thirdParty">
          <Button variant="outline" disabled>
            <Icon name="sms" size={18} />
            {t("emailMe")}
          </Button>
        </Unavailable>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <Input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="md:w-72" />
            <Segmented size="sm" value={kind} onValueChange={setKind} aria-label={t("search")} className="*:h-6 md:ms-auto" options={KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) }))} />
          </div>
          <Releases key={`${kind}|${search}`} search={search} kind={kind} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          <ComingNext />
          <Card title={t("updates")} description={t("updatesSub")}>
            <Unavailable reason="thirdParty">
              <Button variant="outline" disabled className="w-full">
                <Icon name="sms" size={18} />
                {t("emailMeShort")}
              </Button>
            </Unavailable>
          </Card>
          <Card title={t("idea")} description={t("ideaSub")}>
            <Unavailable reason="notAvailable">
              <Button variant="outline" disabled className="w-full">
                {t("sendIdea")}
              </Button>
            </Unavailable>
          </Card>
        </div>
      </div>
    </HelpFrame>
  )
}

/** The API on a real session, the sample content in the sample build. */
export function NewsRoute() {
  return useSampleData() ? <NewsTab /> : <LiveNewsTab />
}
