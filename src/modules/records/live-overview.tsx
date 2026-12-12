"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, getRecordsOverview, type ApiRecordsOverview } from "@/lib/api"
import { isTabEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Unavailable } from "@/components/auth/parts"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState, SkeletonCard, SkeletonRow } from "@/components/ds/states"
import { StatCard } from "@/components/ds/stat-card"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/navigation"
import { RecordsFrame } from "./frame"
import { LiveNewRequestButton } from "./live-requests-tab"
import { useLiveTabs } from "./live-tabs"
import { Latin, useB } from "./parts"
import { usePageTitle } from "@/components/shell/page-title"

/*
 * Records overview on the API (REC-01). The screen is the mock page's (overview.tsx): four tiles, Notes to sign, Needs attention.
 * One request fills it. The sources of the tiles, the notes and three of the four attention items (visit notes, requests, chart
 * completion, access events) are not built: they say "Not available yet" and never show a number (D10, D49). Merging two files
 * (PAT-12) and reviewing a flagged access (REC-14) are not built either: their buttons are visible and switched off.
 */

type Overview = ApiRecordsOverview["data"]

function useOverview() {
  const [data, setData] = React.useState<Overview | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    const ctl = new AbortController()
    getRecordsOverview(ctl.signal)
      .then((res) => {
        setData(res.data)
        setFailed(false)
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailed(true)
      })
    return () => ctl.abort()
  }, [attempt])
  return {
    data,
    failed,
    reload: () => {
      setFailed(false)
      setData(null)
      setAttempt((n) => n + 1)
    },
  }
}

/** The tabs this user may open that the branch has not switched off. */
function useOn() {
  const allowed = useLiveTabs()
  return (tab: string) => allowed.includes(tab) && isTabEnabled("records", tab)
}

function Retry({ onRetry, className }: { onRetry: () => void; className?: string }) {
  const t = useTranslations("records.overview.live")
  const tc = useTranslations("common.actions")
  return (
    <EmptyState
      icon="danger"
      title={t("loadFailed")}
      description={t("loadFailedText")}
      className={className}
      actions={
        <Button variant="outline" size="sm" onClick={onRetry}>
          {tc("tryAgain")}
        </Button>
      }
    />
  )
}

/** A tile whose source is not built: no number, only the label "Not available yet". */
function UnavailableTile({ icon, tile, label }: { icon: IconName; tile: "warning" | "info" | "destructive"; label: string }) {
  const ta = useTranslations("common.availability")
  return <StatCard icon={icon} tile={tile} label={label} value="–" caption={ta("notAvailable")} />
}

/** Open requests, how many are due within 3 days, and how many were logged this month (REC-11). */
function RequestsTile({ data }: { data: Overview }) {
  const t = useTranslations("records.overview.kpi")
  const soon = data.kpis.requests_due_soon ?? 0
  return (
    <StatCard
      icon="folder-open"
      tile="info"
      label={t("requests")}
      value={data.kpis.open_requests ?? 0}
      delta={soon ? t("dueSoon", { n: soon }) : t("noneDue")}
      deltaTone={soon ? "warning" : "success"}
      caption={t("requestsCaption", { n: data.kpis.requests_this_month ?? 0 })}
    />
  )
}

export function LiveKpis({ state }: { state: ReturnType<typeof useOverview> }) {
  const t = useTranslations("records.overview.kpi")
  const on = useOn()
  const tiles: { tab: string; icon: IconName; tile: "warning" | "info" | "destructive"; label: string }[] = [
    { tab: "notes", icon: "edit-2", tile: "warning", label: t("notes") },
    { tab: "requests", icon: "folder-open", tile: "info", label: t("requests") },
    { tab: "completion", icon: "note-2", tile: "info", label: t("charts") },
    { tab: "access", icon: "lock", tile: "destructive", label: t("access") },
  ]
  const shown = tiles.filter((x) => on(x.tab))
  if (shown.length === 0) return null
  return (
    <div className="grid grid-cols-2 gap-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none xl:gap-6">
      {state.failed ? (
        <div className="col-span-full rounded-xl border bg-card">
          <Retry onRetry={state.reload} className="py-6" />
        </div>
      ) : !state.data ? (
        shown.map((x) => <SkeletonCard key={x.tab} />)
      ) : (
        shown.map((x) => (x.tab === "requests" && state.data?.available.requests ? <RequestsTile key={x.tab} data={state.data} /> : <UnavailableTile key={x.tab} icon={x.icon} tile={x.tile} label={x.label} />))
      )}
    </div>
  )
}

/** Notes to sign: the source (visit notes, REC-06) is not built, so there is no list and no empty state ("All signed" would be untrue). */
export function LiveNotesToSign({ state }: { state: ReturnType<typeof useOverview> }) {
  const t = useTranslations("records.overview")
  const ta = useTranslations("common.availability")
  return (
    <section aria-labelledby="rec-ov-notes" className="@container/mn flex flex-col gap-4 rounded-xl border bg-card p-4 @xl/mn:p-5">
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="rec-ov-notes" className="text-lg font-semibold text-foreground">
            {t("notesTitle")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("notesText")}</p>
        </div>
        <Unavailable reason="notAvailable" align="start" className="items-end">
          <Button variant="ghost" size="sm" disabled>
            {t("allNotes")}
          </Button>
        </Unavailable>
      </header>
      {state.failed ? (
        <Retry onRetry={state.reload} className="py-10" />
      ) : !state.data ? (
        <div className="flex flex-col" aria-busy>
          {[0, 1, 2].map((i) => (
            <SkeletonRow key={i} cells={[]} className="border-b last:border-0" />
          ))}
        </div>
      ) : (
        <EmptyState icon="info-circle" title={ta("notAvailable")} description={t("live.notesNotAvailable")} className="py-10" />
      )}
    </section>
  )
}

type Item = { key: string; icon: IconName; tone: "destructive" | "warning" | "info"; title: React.ReactNode; text: React.ReactNode; action: string; href?: string }

/**
 * Needs attention: the first suspected duplicate file is real (Merge opens the merge page for users who may approve merges); restricted file opened,
 * copy due soon and charts not complete have no source yet, so each row says so and its button is switched off.
 */
export function LiveNeedsAttention({ state }: { state: ReturnType<typeof useOverview> }) {
  const t = useTranslations("records.overview.attention")
  const tl = useTranslations("records.overview.live")
  const ta = useTranslations("common.availability")
  const b = useB()
  const on = useOn()
  const items: Item[] = []

  if (on("access") && can("records", "approve")) {
    items.push({ key: "bg", icon: "lock", tone: "destructive", title: tl("restrictedTitle"), text: tl("restrictedText"), action: t("review") })
  }
  const copy = state.data?.needs_attention.copy_due
  if (on("requests") && state.data?.available.requests) {
    // A copy due soon: the one ready to release first, else the soonest. None due soon means no item.
    if (copy) {
      const n = copy.due_in
      items.push({
        key: "req",
        icon: "timer-1",
        tone: "warning",
        title: n <= 0 ? t("copyToday") : n === 1 ? t("copyTomorrow") : t("copyIn", { n }),
        text: (
          <>
            <Latin>{copy.number}</Latin> · {b({ en: copy.patient.name_en, ar: copy.patient.name_ar })} · {t("forWho", { who: copy.asked_by })}
          </>
        ),
        action: t("open"),
      })
    }
  } else if (on("requests")) {
    items.push({ key: "req", icon: "timer-1", tone: "warning", title: tl("copyTitle"), text: tl("copyText"), action: t("open") })
  }
  const dup = state.data?.needs_attention.duplicate
  if (dup) {
    items.push({
      key: "dup",
      icon: "profile-2user",
      tone: "info",
      title: t("duplicate"),
      text: <bdi>{t("duplicateText", { name: b({ en: dup.patient.name_en, ar: dup.patient.name_ar }), a: `⁦${dup.patient.mrn}⁩`, b: `⁦${dup.of.mrn}⁩` })}</bdi>,
      action: t("merge"),
      href: can("patients", "approve") ? `/patients/merge?a=${dup.patient.id}&b=${dup.of.id}` : undefined,
    })
  }
  if (on("completion")) {
    items.push({ key: "cc", icon: "note-2", tone: "warning", title: tl("chartsTitle"), text: tl("chartsText"), action: t("view") })
  }

  const tile = { destructive: "bg-destructive-soft text-destructive-soft-foreground", warning: "bg-warning-soft text-warning-soft-foreground", info: "bg-info-soft text-info-soft-foreground" }
  return (
    <section aria-labelledby="rec-ov-att" className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rec-ov-att" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("text")}</p>
      </header>
      {state.failed ? (
        <Retry onRetry={state.reload} className="py-10" />
      ) : !state.data ? (
        <div className="flex flex-col" aria-busy>
          {[0, 1, 2].map((i) => (
            <SkeletonRow key={i} cells={[]} className="border-b last:border-0" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon="info-circle" title={ta("notAvailable")} description={tl("attentionNotAvailable")} className="py-10" />
      ) : (
        <ul className="flex flex-col">
          {items.map((x) => (
            <li key={x.key} className="flex items-center gap-3 border-b py-3 last:border-b-0">
              <span aria-hidden className={cn("inline-flex size-9 shrink-0 items-center justify-center self-start rounded-lg", tile[x.tone])}>
                <Icon name={x.icon} size={20} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-foreground">{x.title}</span>
                <span className="text-xs text-muted-foreground">{x.text}</span>
              </span>
              {x.key === "dup" ? (
                x.href ? (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={x.href}>{x.action}</Link>
                  </Button>
                ) : null
              ) : (
                <Unavailable reason="notAvailable">
                  <Button size="sm" variant="outline" disabled>
                    {x.action}
                  </Button>
                </Unavailable>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The header buttons: New request and My notes lead to pages that are not built, so they are visible and switched off. */
function LiveActions() {
  const t = useTranslations("records.actions")
  const on = useOn()
  return (
    <>
      {on("requests") && <LiveNewRequestButton />}
      {can("records", "create") && can("records", "approve") && on("notes") && (
        <Unavailable reason="notAvailable" align="start">
          <Button disabled>{t("myNotes")}</Button>
        </Unavailable>
      )}
    </>
  )
}

/** Overview (module home) on the API: header "Home / Medical records"; New request · My notes; tiles; Notes to sign; Needs attention. */
export function LiveOverviewTab() {
  const t = useTranslations("records")
  const tn = useTranslations("shell.nav")
  usePageTitle({ title: t("title"), mobileTitle: true, crumbs: [{ label: tn("home"), href: "/dashboard" }] })
  return (
    <RecordsFrame tab="overview" actions={<LiveActions />}>
      <LiveOverviewBody />
    </RecordsFrame>
  )
}

function LiveOverviewBody() {
  const state = useOverview()
  return (
    <>
      <LiveKpis state={state} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
        <div className="order-2 xl:order-1">
          <LiveNotesToSign state={state} />
        </div>
        <div className="order-1 xl:order-2">
          <LiveNeedsAttention state={state} />
        </div>
      </div>
    </>
  )
}
