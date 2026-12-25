"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { ApiError, getOfficialReturn, saveReturnNote, type ApiReturnCheck, type ApiReturnPage, type ApiReturnSection } from "@/lib/api"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { missingHref } from "@/modules/records/href"
import { useHolds } from "./access"
import { RETURNS_HREF } from "./href"
import { lastRunOf, riyadhDay } from "./library-live"
import { ltrRun, useB, useNumbers } from "./parts"
import { failureOf } from "./report-failure"
import { LiveSignOffDialog } from "./return-live-dialog"
import { useReturnFile, useReturnPeriod } from "./return-live-parts"
import { ReturnChecksView, ReturnProgressView, ReturnSectionsView, ReturnSideView, capital, nb } from "./return-views"
import { AUTHORITY, hijriSpanOf } from "./returns-data"
import { daysLeft, signedPercent, stepsDone } from "./returns-live"
import { reportIdOf } from "./saved-report-live"
import { Strip } from "./strip"

/* ------------------------------------------------------------------ data */

type Got = { id: number; data: ApiReturnPage } | { id: number; failed: "error" | "missing" | "denied" }

/** Read on every visit of the page, so a file fixed in Medical records is gone from the checks when the user comes back. */
function useReturn(id: number | null) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)
  React.useEffect(() => {
    if (id === null) return
    const ctl = new AbortController()
    getOfficialReturn(id, ctl.signal).then(
      (res) => setGot({ id, data: res.data }),
      (e) => {
        if (!ctl.signal.aborted) setGot({ id, failed: failureOf(e) })
      }
    )
    return () => ctl.abort()
  }, [id, attempt])
  const mine = got && got.id === id ? got : null
  return {
    data: mine && "data" in mine ? mine.data : null,
    failed: id === null ? ("missing" as const) : mine && "failed" in mine ? mine.failed : null,
    /** Asks again; the last answer stays on screen meanwhile. */
    reload: () => {
      setGot((g) => (g && "failed" in g ? null : g))
      setAttempt((n) => n + 1)
    },
    set: (data: ApiReturnPage) => setGot({ id: data.id, data }),
    note: (check: string, note: string) =>
      setGot((g) => (g && "data" in g ? { ...g, data: { ...g.data, checks: g.data.checks.map((c) => (c.id === check ? { ...c, note } : c)) } } : g)),
  }
}

/* ------------------------------------------------------------------ cards */

/** The day of an instant, in Riyadh. */
function useDay() {
  const dates = useDates()
  return (iso: string) => dates.dayMonth(riyadhDay(new Date(iso)))
}

function Progress({ r }: { r: ApiReturnPage }) {
  const t = useTranslations("reports.ret.progress")
  const tr = useTranslations("reports.ret")
  const ta = useTranslations("common.availability")
  const b = useB()
  const dates = useDates()
  const day = useDay()
  const collecting = r.status === "collecting"
  const sent = r.status === "submitted"
  return (
    <ReturnProgressView
      done={stepsDone(r.status)}
      due={dates.dayMonth(r.due_date)}
      steps={[
        { key: "collected", label: t("collected"), sub: r.collected_at && !collecting ? `${day(r.collected_at)} ${lastRunOf(r.collected_at).time}` : t("collecting") },
        { key: "checked", label: t("checked"), sub: collecting ? t("notChecked") : t("warnings", { n: r.checks.length }) },
        { key: "signed", label: t("signed"), sub: r.signed?.by ?? capital(tr(`role.${AUTHORITY[r.authority].signer}`)) },
        {
          key: "submitted",
          label: t("submitted"),
          sub: sent ? (r.submitted?.reference ?? ta("notAvailable")) : b(AUTHORITY[r.authority].portal),
          note: sent ? undefined : ta("thirdParty"),
        },
      ]}
    />
  )
}

/** The figure's name; one the page does not know shows its key rather than nothing. */
function useSectionName() {
  const t = useTranslations("reports.ret.live.section")
  return (key: string) => (t.has(key as never) ? t(key as never) : key)
}

function Checks({ r, onNote, onMoved }: { r: ApiReturnPage; onNote: (check: string, note: string) => void; onMoved: () => void }) {
  const t = useTranslations("reports.ret.live")
  const rule = useTranslations("reports.ret.checks.rule")
  const tn = useTranslations("reports.returns.live")
  const name = useSectionName()
  const before = useReturnPeriod()
  const text = (c: ApiReturnCheck) => {
    if (c.rule !== "change") return rule(c.rule, { n: c.count ?? 0 })
    const pct = c.change_pct ?? 0
    const p = r.previous_period
    return t(pct < 0 ? "lower" : "higher", { name: name(c.section ?? ""), pct: `${Math.abs(Math.round(pct))}%`, period: p.kind === "month" ? before.short(p) : before.title(p) })
  }
  const save = async (check: string, note: string): Promise<boolean> => {
    try {
      await saveReturnNote(r.id, check, note)
      onNote(check, note)
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        toast.warning(t("moved"), { description: t("movedText") })
        onMoved()
      } else {
        toast.error(t("noteFailed"), {
          description: tn("errorText"),
          retry: () => void save(check, note),
        })
      }
      return false
    }
  }
  return (
    <ReturnChecksView
      locked={r.status === "signed" || r.status === "submitted"}
      onSave={save}
      checks={r.checks.map((c) => ({
        id: c.id,
        text: text(c),
        note: c.note,
        explain: true,
        fix:
          c.fix === "open" ? (
            <Button size="sm" variant="outline" className="bg-card" asChild>
              <Link href={missingHref(c.rule, r.period.code, { from: String(r.id) })}>{t("show")}</Link>
            </Button>
          ) : c.fix === "other_branch" ? (
            // The visits page shows the session's branch only (D4).
            <UnavailableTip>
              <Button size="sm" variant="outline" className="bg-card" disabled>
                {t("show")}
              </Button>
            </UnavailableTip>
          ) : undefined,
      }))}
    />
  )
}

function Sections({ r }: { r: ApiReturnPage }) {
  const t = useTranslations("reports.ret.live")
  const tg = useTranslations("reports.ret.goes")
  const tn = useTranslations("reports.returns.live")
  const b = useB()
  const n = useNumbers()
  const dates = useDates()
  const period = useReturnPeriod()
  const name = useSectionName()
  const value = (s: ApiReturnSection) => {
    if (s.value === null) return null
    if (s.unit === "sar") return n.money(s.value, { unit: true })
    if (s.key === "nationality") return t("saudi", { pct: `${Math.round(s.value)}%` })
    return s.unit === "pct" ? n.percent(s.value) : n.count(s.value)
  }
  const { kind, from, to, code } = r.period
  const collecting = r.status === "collecting"
  const today = riyadhDay(new Date())
  const span =
    kind === "month" ? dates.g.monthLong(from) : collecting ? t("soFar", { range: dates.dayRange(from, today < to ? today : to) }) : kind === "week" ? dates.dayRange(from, to) : period.title(r.period)
  return (
    <ReturnSectionsView
      scope={`${span} · ${r.branch ? b(r.branch.name) : tn("allBranches")}`}
      span={r.authority === "MOH" ? b(hijriSpanOf(code)) : undefined}
      collecting={collecting ? t(`collecting.${kind}`) : undefined}
      rows={r.sections.map((s) => ({
        id: s.key,
        name: name(s.key),
        value: value(s),
        warn: s.flagged,
        // The design draws the change on the MOH return only.
        vs: r.authority === "MOH" && s.change_pct !== null ? tg("vs", { change: ltrRun(signedPercent(s.change_pct)), month: dates.g.month(r.previous_period.from) }) : undefined,
      }))}
    />
  )
}

function Side({ r, making, onDownload }: { r: ApiReturnPage; making: number | null; onDownload: (id: number) => void }) {
  const t = useTranslations("reports.ret")
  const tl = useTranslations("reports.ret.live")
  const ta = useTranslations("common.availability")
  const b = useB()
  const dates = useDates()
  const day = useDay()
  const period = useReturnPeriod()
  const date = dates.dayMonth(r.due_date)
  const days = daysLeft(r.due_date)
  const role = t(`role.${AUTHORITY[r.authority].signer}`)
  const ref = (v: string | null) => (v ? ltrRun(nb(v)) : ta("notAvailable"))
  const due = r.status === "submitted" || days < 0 ? date : days === 0 ? tl("dueToday", { date }) : days === 1 ? t("side.dueTomorrow", { date }) : t("side.dueIn", { date, n: days })
  const rows: [string, React.ReactNode][] = [
    [t("side.due"), due],
    // The nightly job fills it; no person prepares a return.
    [t("side.prepared"), tl("system")],
    [t("side.signs"), r.signed?.by ? t("side.signsValue", { name: r.signed.by, role }) : capital(role)],
    [
      t("side.through"),
      <span key="t" className="flex flex-col gap-1">
        <span>{b(AUTHORITY[r.authority].portal)}</span>
        <span className="text-xs text-muted-foreground">{ta("thirdParty")}</span>
        <span className="text-xs text-muted-foreground">{tl("facility", { code: ta("notAvailable") })}</span>
      </span>,
    ],
  ]
  if (r.submitted) rows.push([t("side.submitted"), `${r.submitted.at ? `${day(r.submitted.at)} · ` : ""}${tl("reference", { ref: ref(r.submitted.reference) })}`])
  return (
    <ReturnSideView
      kind={tl(`kind.${r.authority}`)}
      rows={rows}
      past={r.past.map((p) => ({
        id: p.id,
        period: period.title(p.period),
        line: tl("pastLine", { date: p.submitted_at ? day(p.submitted_at) : "", ref: ref(p.reference) }),
        onDownload: () => onDownload(p.id),
        loading: making === p.id,
        disabled: making !== null,
      }))}
    />
  )
}

/* ------------------------------------------------------------------ page */

function Loading({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-4 @[66rem]/rr:grid-cols-[minmax(0,1fr)_360px] @[66rem]/rr:items-start @[66rem]/rr:gap-6">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-36 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
      <div className="flex flex-col gap-4 max-md:order-first">
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    </div>
  )
}

/**
 * Return on the real session (REP-11). Signing off is ours; submitting to the authority waits for its connection, so after the sign-off the
 * button turns into "Submit to MOH", switched off (D49). A role that signs nothing does not see it.
 */
export function LiveReturnPage() {
  const t = useTranslations("reports.ret")
  const tl = useTranslations("reports.ret.live")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.reports")
  const tr = useTranslations("reports.returns.live")
  const ts = useTranslations("reports.submit")
  const tf = useTranslations("reports.frame")
  const ta = useTranslations("common.availability")
  const tc = useTranslations("common.actions")
  const day = useDay()
  const period = useReturnPeriod()
  const id = reportIdOf(useSearchParams().get("id"))
  const { data: r, failed, reload, set, note } = useReturn(id)
  const { making, download } = useReturnFile()
  const [open, setOpen] = React.useState(false)
  const signsMedical = useHolds("reports.return.sign")
  const signsFinance = useHolds("reports.return.sign_finance")

  if (failed) {
    const again = failed === "error"
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon={again ? "danger" : failed === "denied" ? "lock" : "document-text"}
            title={again ? tl("error") : failed === "denied" ? tf("noAccess") : t("notFound")}
            description={again ? tr("errorText") : failed === "denied" ? tf("noAccessText") : t("notFoundText")}
            className="py-16"
            actions={
              again ? (
                <Button onClick={reload}>{tc("tryAgain")}</Button>
              ) : (
                <Button variant="outline" asChild>
                  <Link href={RETURNS_HREF}>{t("backToList")}</Link>
                </Button>
              )
            }
          />
        </div>
      </PageContainer>
    )
  }

  const title = r ? tr(`title.${r.authority}`, { period: period.title(r.period) }) : ""
  const signable = r?.status === "ready" || r?.status === "draft"
  const actions = r && (
    <>
      <Button variant="outline" onClick={() => void download(r.id)} loading={making === r.id} disabled={making !== null}>
        <Icon name="document-download" size={20} />
        {t("download")}
      </Button>
      {r.status === "signed"
        ? r.sign.allowed && (
            <UnavailableTip reason="thirdParty">
              <Button disabled>
                <Icon name="send-2" size={20} />
                {ts(`to.${r.authority}`)}
              </Button>
            </UnavailableTip>
          )
        : r.status !== "submitted" &&
          (signsMedical || signsFinance) && (
            <Button data-flow="rp-sign" onClick={() => setOpen(true)} disabled={!signable || !r.sign.allowed}>
              <Icon name="send-2" size={20} />
              {t("signOff")}
            </Button>
          )}
    </>
  )

  return (
    <>
      <PageTitle
        title={title}
        crumbs={[
          { label: tn("reports"), href: "/reports" },
          { label: tt("returns"), href: RETURNS_HREF },
        ]}
        back={RETURNS_HREF}
      />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={RETURNS_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{r ? tl(`short.${r.authority}`) : ""}</h1>
        {r && (
          <ActionMenu
            title={title}
            trigger={
              <Button variant="ghost" size="icon" aria-label={t("more")}>
                <Icon name="more" size={20} />
              </Button>
            }
            groups={[[{ key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() }]]}
          />
        )}
      </div>
      <PageContainer className="@container/rr">
        <PageHeader actions={actions ?? undefined} />
        {!r ? (
          <Loading label={tl("loading")} />
        ) : (
          <>
            {r.status === "submitted" && (
              <div data-flow="rp-ret-done">
                <Strip tone="success" icon="tick-circle">
                  {tl("done", { date: r.submitted?.at ? day(r.submitted.at) : "", ref: r.submitted?.reference ? ltrRun(nb(r.submitted.reference)) : ta("notAvailable") })}
                </Strip>
              </div>
            )}
            {r.status === "signed" && r.signed && (
              <Strip tone="success" icon="tick-circle">
                {r.signed.by ? tl("signedStrip", { date: day(r.signed.at), name: r.signed.by }) : tl("signedNoName", { date: day(r.signed.at) })}
              </Strip>
            )}
            {signable && !r.sign.allowed && (
              <Strip tone="info" icon="info-circle">
                {t("cantSign", { role: t(`role.${AUTHORITY[r.authority].signer}`) })}
              </Strip>
            )}
            {r.status === "collecting" && (
              <Strip tone="info" icon="info-circle">
                {tl(`block.${r.period.kind}`)}
              </Strip>
            )}
            <div className="grid gap-4 @[66rem]/rr:grid-cols-[minmax(0,1fr)_360px] @[66rem]/rr:items-start @[66rem]/rr:gap-6">
              <div className="flex min-w-0 flex-col gap-4">
                <Progress r={r} />
                <Checks r={r} onNote={note} onMoved={reload} />
                <Sections r={r} />
              </div>
              <div className="max-md:order-first">
                <Side r={r} making={making} onDownload={(x) => void download(x)} />
              </div>
            </div>
          </>
        )}
        <span role="status" className="sr-only">
          {making !== null ? tr("preparing") : ""}
        </span>
      </PageContainer>
      {open && r && <LiveSignOffDialog r={r} onOpenChange={setOpen} onSigned={set} onMoved={reload} />}
    </>
  )
}
