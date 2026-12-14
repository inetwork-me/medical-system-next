"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { usePageTitle } from "@/components/shell/page-title"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatusBadge } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ModuleId } from "@/config/modules"
import { INCIDENT, MAINTENANCE, PAST_INCIDENTS, RELEASES, ROADMAP, SERVICES, type ChangeKind } from "./data"
import { ReleaseEmailsDialog, StatusUpdatesDialog } from "./dialogs"
import { Card, ChangeChip, Chip, HelpFrame, Note, RoadBadge, askHref, useHelpText } from "./parts"

type Kind = "all" | "new" | "improved" | "fixed"

/** A "Show me" link into a module that's off for the branch is hidden. */
const reachable = (href?: string, moduleId?: string) => !!href && (!moduleId || isModuleEnabled(moduleId as ModuleId))

/** What's new: one card per release (changes with kind · module · title · text · Show me) | Coming next · Get updates · Have an idea? */
export function NewsTab() {
  const t = useTranslations("help.news")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("help.tabs")
  const { b, date } = useHelpText()
  const [q, setQ] = React.useState("")
  const [kind, setKind] = React.useState<Kind>("all")
  const [emails, setEmails] = React.useState(false)
  usePageTitle({ title: tt("news"), crumbs: [{ label: tn("help"), href: "/help" }] })
  const query = q.trim().toLowerCase()
  const match = (k: ChangeKind) => kind === "all" || k === kind || (kind === "improved" && k === "changed")
  const releases = RELEASES.filter((r) => !r.older || query)
    .map((r) => ({ ...r, changes: r.changes.filter((c) => match(c.kind) && (!query || `${c.title.en} ${c.text.en} ${c.title.ar} ${c.text.ar}`.toLowerCase().includes(query))) }))
    .filter((r) => r.changes.length)
  return (
    <HelpFrame
      actions={
        <Button variant="outline" onClick={() => setEmails(true)}>
          <Icon name="sms" size={18} />
          {t("emailMe")}
        </Button>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="md:w-72" />
            <Segmented size="sm" value={kind} onValueChange={setKind} aria-label={t("search")} className="*:h-6 md:ms-auto" options={(["all", "new", "improved", "fixed"] as Kind[]).map((k) => ({ value: k, label: t(`kind.${k}`) }))} />
          </div>
          {releases.length === 0 && <p className="rounded-xl border bg-card py-10 text-center text-sm text-muted-foreground">{t("none")}</p>}
          {releases.map((r, ri) => (
            <section key={r.version} className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
              <header className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-foreground">{t("release", { v: r.version })}</h2>
                {ri === 0 && !r.older && <StatusBadge tone="info">{t("latest")}</StatusBadge>}
                <span className="ms-auto text-xs text-muted-foreground">{date(r.date, true)}</span>
              </header>
              <ul className="flex flex-col">
                {r.changes.map((c) => (
                  <li key={c.title.en} className="flex flex-col gap-1.5 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <ChangeChip kind={c.kind} />
                      <Chip>{b(c.module)}</Chip>
                    </div>
                    <span className="text-sm font-medium text-foreground">{b(c.title)}</span>
                    <span className="text-sm text-muted-foreground">{b(c.text)}</span>
                    {reachable(c.showMe, c.moduleId) && (
                      <Button variant="outline" size="sm" className="mt-1 self-start" asChild>
                        <Link href={c.showMe!}>{t("showMe")}</Link>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          <Card title={t("next")} description={t("nextSub")}>
            <ul className="flex flex-col">
              {ROADMAP.map((x) => (
                <li key={x.title.en} className="flex items-start gap-3 border-b py-3 first:pt-0 last:border-b-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm text-foreground">{b(x.title)}</span>
                    <span className="text-xs text-muted-foreground">{b(x.when)}</span>
                  </div>
                  <RoadBadge status={x.status} />
                </li>
              ))}
            </ul>
          </Card>
          <Card title={t("updates")} description={t("updatesSub")}>
            <Button variant="outline" onClick={() => setEmails(true)}>
              <Icon name="sms" size={18} />
              {t("emailMeShort")}
            </Button>
          </Card>
          <Card title={t("idea")} description={t("ideaSub")}>
            <Button variant="outline" asChild>
              <Link href={askHref(undefined, "idea")}>{t("sendIdea")}</Link>
            </Button>
          </Card>
        </div>
      </div>
      {emails && <ReleaseEmailsDialog onOpenChange={setEmails} />}
    </HelpFrame>
  )
}

/** System status: warning banner · services with 30-day bars | current incident timeline · planned maintenance · past incidents. */
export function StatusTab() {
  const t = useTranslations("help.statusPage")
  const ts = useTranslations("help.status.service")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("help.tabs")
  const { b, date, ar } = useHelpText()
  const [subscribe, setSubscribe] = React.useState(false)
  usePageTitle({ title: tt("status"), crumbs: [{ label: tn("help"), href: "/help" }] })
  const issue = SERVICES.some((s) => s.state !== "ok")
  const maintDay = new Date(Date.parse(MAINTENANCE.date + "T00:00:00Z")).getUTCDay()
  const dayName = (ar ? ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])[maintDay]
  const getUpdates = (
    <Button variant="outline" onClick={() => setSubscribe(true)}>
      <Icon name="notification" size={18} />
      {t("getUpdates")}
    </Button>
  )
  return (
    <HelpFrame actions={getUpdates}>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          {issue ? (
            <div className="flex items-center gap-3 rounded-xl bg-warning-soft p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card text-warning">
                <Icon name="danger" size={20} />
              </span>
              <div className="flex flex-col gap-0.5">
                <span className="text-lg font-semibold text-warning-soft-foreground">{b(INCIDENT.banner)}</span>
                <span className="text-xs text-warning-soft-foreground">{t("bannerSub", { time: INCIDENT.updatedAt })}</span>
              </div>
            </div>
          ) : (
            <Note>{t("allOk")}</Note>
          )}
          <Card title={t("services")} description={t("last30")}>
            <ul className="flex flex-col">
              {SERVICES.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b py-3 first:pt-0 last:border-b-0 md:flex-nowrap">
                  <span className={cn("size-2 shrink-0 rounded-full", s.state === "ok" ? "bg-success" : "bg-warning")} aria-hidden />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm text-foreground">{b(s.name)}</span>
                    <span className="text-xs text-muted-foreground">{b(s.usedFor)}</span>
                  </div>
                  <div className="order-last flex w-full items-center gap-3 md:order-none md:w-auto">
                    <div className="flex h-6 flex-1 items-stretch gap-px md:w-[208px] md:flex-none" dir="ltr" role="img" aria-label={t("bars", { name: b(s.name), uptime: s.uptime })}>
                      {s.days.map((d, i) => (
                        <span key={i} className={cn("flex-1 rounded-[1px]", d === "ok" ? "bg-success" : "bg-warning")} />
                      ))}
                    </div>
                    <span className="w-14 text-xs text-muted-foreground tabular-nums">{s.uptime}</span>
                  </div>
                  <StatusBadge tone={s.state === "ok" ? "success" : s.state === "delays" ? "warning" : "destructive"}>{ts(s.state)}</StatusBadge>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          {issue && (
            <Card title={t("incident", { title: b(INCIDENT.title) })} description={t("since", { time: INCIDENT.since })}>
              <ol className="flex flex-col gap-3">
                {INCIDENT.updates.map((u, i) => (
                  <li key={u.time} className="flex gap-3">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", i === 0 ? "bg-warning" : "bg-border")} aria-hidden />
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs text-foreground">{t("stage", { time: u.time, stage: t(`stages.${u.stage}`) })}</span>
                      <span className="text-sm text-muted-foreground">{b(u.text)}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          )}
          <Card title={t("maintenance")}>
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <Icon name="calendar-2" size={18} />
              </span>
              <div className="flex flex-col gap-0.5">
                <span className="text-sm text-foreground">{`${dayName} ${date(MAINTENANCE.date)} · ${MAINTENANCE.from}–${MAINTENANCE.to}`}</span>
                <span className="text-xs text-muted-foreground">{b(MAINTENANCE.effect)}</span>
              </div>
            </div>
          </Card>
          <Card title={t("past")}>
            <ul className="flex flex-col">
              {PAST_INCIDENTS.map((p) => (
                <li key={p.title.en} className="flex flex-col gap-0.5 border-b py-3 first:pt-0 last:border-b-0">
                  <span className="text-sm text-foreground">{b(p.title)}</span>
                  <span className="text-xs text-muted-foreground">{t("solved", { date: date(p.date) })}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Button variant="outline" onClick={() => setSubscribe(true)}>
            <Icon name="notification" size={18} />
            {t("getStatusUpdates")}
          </Button>
        </div>
      </div>
      {subscribe && <StatusUpdatesDialog onOpenChange={setSubscribe} />}
    </HelpFrame>
  )
}
