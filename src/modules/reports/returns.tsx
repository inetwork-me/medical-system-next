"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { useAuthMode } from "@/components/shell/session"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import type { Bi } from "@/lib/mock/bi"
import { PEOPLE, REP_NOW, REP_TODAY, addDays, daysBetween } from "./data"
import { RETURNS_HREF, returnHref } from "./href"
import { ltrRun, useB } from "./parts"
import { ReturnChecksView, ReturnProgressView, ReturnSectionsView, ReturnSideView, capital, nb } from "./return-views"
import { LiveReturnPage } from "./return-live"
import { ReturnsView } from "./returns-view"
import { AUTHORITY, FACILITY_CODE, RETURNS, type Check, type OfficialReturn, type ReturnStatus } from "./returns-data"
import { missingHref } from "@/modules/records/href"
import { inPeriod, missingCounts } from "@/modules/records/visit-rules"
import { useVisitCtx } from "@/modules/records/visits"
import { allVisits } from "@/modules/records/visits-data"
import type { RepRole } from "./roles"
import { addReturnNote, logReport, useRepRole, useReturnNotes, useSubmitted } from "./store"
import { Strip } from "./strip"
import { SubmitReturnDialog } from "./submit-dialog"

/* ------------------------------------------------------------------ state */

/** A return as this session sees it: submitted here → submitted, with the portal's reference. */
export type ReturnView = OfficialReturn & { state: ReturnStatus; checks: (Check & { count?: number })[]; warnings?: number }

/**
 * Visit-data checks count live from Medical records › Visits (period + branch of the return): adding a nationality
 * there updates the check, the warnings and the status without a reload; a check with nothing left drops out.
 */
export function useReturns(): ReturnView[] {
  const submitted = useSubmitted()
  const ctx = useVisitCtx()
  return React.useMemo(
    () =>
      RETURNS.map((r) => {
        const live = r.checks.some((c) => c.rule) && r.month && !submitted[r.id]
        const counts = live ? missingCounts(allVisits().filter((v) => inPeriod(v, r.month!, r.branch)), ctx) : null
        const checks = counts ? r.checks.flatMap((c) => (c.rule ? (counts[c.rule].visits ? [{ ...c, count: counts[c.rule].visits }] : []) : [c])) : r.checks
        const warnings = counts ? checks.length : undefined
        return submitted[r.id] ? { ...r, checks, state: "submitted" as const, submitted: submitted[r.id] } : { ...r, checks, warnings, state: r.status }
      }),
    [submitted, ctx]
  )
}

/** A check's line: live visit-data checks say how many visits are left ("37 visits have no nationality"). */
export function useCheckText() {
  const t = useTranslations("reports.ret.checks.rule")
  const b = useB()
  return (c: ReturnView["checks"][number]) => (c.rule && c.count !== undefined ? t(c.rule, { n: c.count }) : b(c.text))
}

/** Where a check's button goes: visit-data rules open Visits · missing data for the return's period and branch. */
export function checkHref(r: ReturnView, c: Check) {
  if (c.rule && r.month) return missingHref(c.rule, r.month, { branch: r.branch, from: r.id })
  return c.fix?.href ?? ""
}
const checkFixOn = (c: Check) => !!c.fix && isModuleEnabled(c.fix.module) && (!c.rule || isTabEnabled("records", "visits"))
/** The tab count: returns that need someone (ready to submit, or a draft with warnings). */
export const useOpenReturns = () => useReturns().filter((r) => r.state === "ready" || r.state === "draft").length

/** Who signs a return off: the authority's named role (MOH / HESN: the medical director; CCHI / ZATCA: finance). */
export const canSignOff = (role: RepRole, r: OfficialReturn) => role === "lead" || role === AUTHORITY[r.authority].signer

export const personName = (id: string) => PEOPLE.find((p) => p.id === id)

/** "Tomorrow" (red) / "Today" (red) / "10 Dec". */
function useDueText() {
  const t = useTranslations("reports.returns")
  const dates = useDates()
  return (r: ReturnView) => {
    if (r.state === "submitted") return { text: dates.dayMonth(r.due), urgent: false, soon: false }
    if (r.due === REP_TODAY) return { text: t("today"), urgent: true, soon: true }
    if (r.due === addDays(REP_TODAY, 1)) return { text: t("tomorrow"), urgent: true, soon: true }
    return { text: dates.dayMonth(r.due), urgent: false, soon: false }
  }
}

function useStatusText() {
  const t = useTranslations("reports.returns")
  const b = useB()
  const tw = useTranslations("reports.ret.checks.rule")
  const dates = useDates()
  return (r: ReturnView): { text: string; tone: StatusTone } => {
    if (r.state === "submitted") return { text: t("status.submitted", { date: dates.dayMonth(r.submitted!.at.slice(0, 10)) }), tone: "success" }
    const base = t(`status.${r.state}`)
    const detail = r.warnings !== undefined ? (r.warnings ? tw("detail", { n: r.warnings }) : "") : r.detail ? b(r.detail) : ""
    const text = detail ? t("withDetail", { status: base, detail }) : base
    return { text, tone: r.state === "collecting" ? "info" : "warning" }
  }
}

/** Download a return (or one from its history) as a PDF: aggregates only; every download is logged. */
export function useReturnDownload() {
  const t = useTranslations("reports.returns")
  const tr = useTranslations("reports.ret")
  const ts = useTranslations("reports.submit")
  const b = useB()
  const locale = useLocale()
  return async (r: ReturnView, past?: { period: Bi; ref: string }) => {
    const file = `${past ? past.ref : r.submitted?.ref ?? r.id}.pdf`
    const blocks: PdfBlock[] = [
      { kind: "title", text: past ? `${b(r.kind)} · ${b(past.period)}` : b(r.title) },
      { kind: "meta", text: b(r.scope) },
      {
        kind: "kv",
        rows: [
          [ts("return"), b(r.kind)],
          [ts("period"), past ? b(past.period) : r.span ? `${b(r.periodLong)} · ${b(r.span)}` : b(r.periodLong)],
          [tr("side.through"), tr("side.throughValue", { portal: b(AUTHORITY[r.authority].portal), code: FACILITY_CODE })],
          ...(past || r.submitted ? ([[tr("side.submitted"), past ? past.ref : r.submitted!.ref]] as [string, string][]) : []),
        ],
      },
    ]
    if (!past) blocks.push({ kind: "table", head: [tr("goes.title"), ""], rows: r.sections.map((s) => [b(s.name), b(s.value)]) })
    blocks.push({ kind: "note", text: locale === "ar" ? "أرقام مجمّعة بس — بدون أسماء أو أرقام مرضى." : "Aggregates only — no patient names or IDs." })
    saveBlob(await pdfDocument(blocks, { dir: locale === "ar" ? "rtl" : "ltr", title: file }), file)
    logReport({ at: REP_NOW, kind: "export", what: r.id, detail: file })
    toast.success(t("downloaded"), { description: t("downloadedText") })
  }
}

/* ------------------------------------------------------------------ tab */

/**
 * Widget / Rep Official: "Official returns · Filled from the system · checked · signed off before they go". Table:
 * Return, To chip (MOH, HESN, CCHI, ZATCA), Period, Due (red when tomorrow, the row tinted), Status (Ready · 3 cases,
 * Draft · 2 warnings, Collecting, Submitted 28 Oct) and Submit / Open / Download. Compact: rows that open the return,
 * "HESN · Week 47 · due tomorrow" and the status.
 */
export function ReturnsList() {
  const t = useTranslations("reports.returns")
  const b = useB()
  const list = useReturns()
  const due = useDueText()
  const status = useStatusText()
  const role = useRepRole()
  const download = useReturnDownload()
  const [submit, setSubmit] = React.useState<ReturnView | null>(null)
  // The MOH monthly return still to send (the guided workflow opens it).
  const moh = list.find((r) => r.authority === "MOH" && r.state !== "submitted")?.id
  const dueLine = (r: ReturnView) => {
    const d = due(r)
    return r.state === "submitted" || !d.soon ? t("dueLine", { date: d.text }) : t("dueTomorrow")
  }

  const action = (r: ReturnView) => {
    const name = b(r.title)
    if (r.state === "ready" && canSignOff(role, r))
      return (
        <Button size="sm" onClick={() => setSubmit(r)} aria-label={t("submitLabel", { name })}>
          {t("submit")}
        </Button>
      )
    if (r.state === "submitted")
      return (
        <Button size="sm" variant="outline" onClick={() => download(r)} aria-label={t("downloadLabel", { name })}>
          {t("download")}
        </Button>
      )
    return (
      <Button size="sm" variant="outline" asChild>
        <Link href={returnHref(r.id)} aria-label={t("openLabel", { name })}>
          {t("open")}
        </Link>
      </Button>
    )
  }

  return (
    <ReturnsView
      rows={list.map((r) => ({
        id: r.id,
        name: b(r.name),
        href: returnHref(r.id),
        flow: r.id === moh ? "rp-ret-moh" : undefined,
        to: b(AUTHORITY[r.authority].name),
        period: b(r.period),
        due: due(r),
        dueLine: dueLine(r),
        status: status(r),
        action: action(r),
      }))}
    >
      {submit && <SubmitReturnDialog r={submit} onOpenChange={(o) => !o && setSubmit(null)} />}
    </ReturnsView>
  )
}

/* ------------------------------------------------------------------ return page */

/** Progress of a sample return: "2 of 4 done · due 10 Dec". */
export function ReturnProgress({ r }: { r: ReturnView }) {
  const t = useTranslations("reports.ret.progress")
  const tr = useTranslations("reports.ret")
  const b = useB()
  const dates = useDates()
  const at = (iso: string) => `${dates.dayMonth(iso.slice(0, 10))} ${iso.slice(11, 16)}`
  const signer = personName(r.signer)
  return (
    <ReturnProgressView
      done={r.state === "submitted" ? 4 : r.state === "collecting" ? 0 : 2}
      due={dates.dayMonth(r.due)}
      steps={[
        { key: "collected", label: t("collected"), sub: r.collected && r.state !== "collecting" ? at(r.collected) : t("collecting") },
        { key: "checked", label: t("checked"), sub: r.state === "collecting" ? t("notChecked") : t("warnings", { n: r.checks.length }) },
        { key: "signed", label: t("signed"), sub: r.state === "submitted" && signer ? `${b(signer.name)}` : capital(tr(`role.${AUTHORITY[r.authority].signer}`)) },
        { key: "submitted", label: t("submitted"), sub: r.state === "submitted" ? r.submitted!.ref : b(AUTHORITY[r.authority].portal) },
      ]}
    />
  )
}

export function ReturnChecks({ r }: { r: ReturnView }) {
  const b = useB()
  const checkText = useCheckText()
  const notes = useReturnNotes(r.id)
  return (
    <ReturnChecksView
      checks={r.checks.map((c) => ({
        id: c.id,
        text: checkText(c),
        note: notes[c.id],
        explain: c.explain,
        fix: checkFixOn(c) && (
          <Button size="sm" variant="outline" className="bg-card" asChild>
            <Link href={checkHref(r, c)}>{b(c.fix!.label)}</Link>
          </Button>
        ),
      }))}
      locked={r.state === "submitted"}
      onSave={(id, note) => {
        addReturnNote(r.id, id, note)
        return true
      }}
    />
  )
}

export function ReturnSections({ r }: { r: ReturnView }) {
  const t = useTranslations("reports.ret.goes")
  const b = useB()
  return (
    <ReturnSectionsView
      scope={b(r.scope)}
      span={r.span && b(r.span)}
      collecting={r.state === "collecting" ? t("collecting") : undefined}
      rows={r.sections.map((s) => ({ id: s.id, name: b(s.name), value: b(s.value), warn: s.warn, vs: r.vs && s.change ? t("vs", { change: ltrRun(s.change), month: b(r.vs) }) : undefined }))}
    />
  )
}

export function ReturnSide({ r }: { r: ReturnView }) {
  const t = useTranslations("reports.ret")
  const b = useB()
  const dates = useDates()
  const download = useReturnDownload()
  const days = daysBetween(REP_TODAY, r.due)
  const prepared = personName(r.preparedBy)
  const signer = personName(r.signer)
  const rows: [string, React.ReactNode][] = [
    [t("side.due"), r.state === "submitted" ? dates.dayMonth(r.due) : days === 1 ? t("side.dueTomorrow", { date: dates.dayMonth(r.due) }) : t("side.dueIn", { date: dates.dayMonth(r.due), n: days })],
    [t("side.prepared"), prepared ? b(prepared.name) : ""],
    [t("side.signs"), signer ? t("side.signsValue", { name: b(signer.name), role: t(`role.${AUTHORITY[r.authority].signer}`) }) : ""],
    [t("side.through"), t("side.throughValue", { portal: b(AUTHORITY[r.authority].portal), code: nb(FACILITY_CODE) })],
  ]
  if (r.submitted) rows.push([t("side.submitted"), t("side.submittedValue", { date: dates.dayMonth(r.submitted.at.slice(0, 10)), ref: nb(r.submitted.ref) })])
  return (
    <ReturnSideView
      kind={b(r.kind)}
      rows={rows}
      past={r.past.map((p) => ({ id: p.ref, period: b(p.period), line: t("past.line", { date: dates.dayMonth(p.submitted), ref: nb(p.ref) }), onDownload: () => void download(r, p) }))}
    />
  )
}

/**
 * Return (`/reports/returns/return?id=moh-monthly-2611`): header Back · "Reports / Official returns" over the return's
 * title; Download · Sign off and submit (the named role only; a collecting return can't be signed yet). Progress,
 * Checks and What goes in beside the side cards; mobile: Back · "MOH return" · ⋯, the side cards first.
 */
export function ReturnPage() {
  return useAuthMode() === "api" ? <LiveReturnPage /> : <SampleReturnPage />
}

function SampleReturnPage() {
  const t = useTranslations("reports.ret")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.reports")
  const b = useB()
  const dates = useDates()
  const role = useRepRole()
  const id = useSearchParams().get("id") ?? ""
  const r = useReturns().find((x) => x.id === id)
  const download = useReturnDownload()
  const [open, setOpen] = React.useState(false)
  if (!r) {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="document-text"
            title={t("notFound")}
            description={t("notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href={RETURNS_HREF}>{t("backToList")}</Link>
              </Button>
            }
          />
        </div>
      </PageContainer>
    )
  }
  const signable = r.state === "ready" || r.state === "draft"
  const may = canSignOff(role, r)
  const actions = (
    <>
      <Button variant="outline" onClick={() => download(r)}>
        <Icon name="document-download" size={20} />
        {t("download")}
      </Button>
      {r.state !== "submitted" && (
        <Button data-flow="rp-sign" onClick={() => setOpen(true)} disabled={!signable || !may}>
          <Icon name="send-2" size={20} />
          {t("signOff")}
        </Button>
      )}
    </>
  )
  return (
    <>
      <PageTitle
        title={b(r.title)}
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
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{b(r.short)}</h1>
        <ActionMenu
          title={b(r.title)}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[[{ key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() }]]}
        />
      </div>
      <PageContainer className="@container/rr">
        <PageHeader actions={actions} />
        {r.state === "submitted" && r.submitted && (
          <div data-flow="rp-ret-done">
            <Strip tone="success" icon="tick-circle">
              {t("done", { date: dates.dayMonth(r.submitted.at.slice(0, 10)), ref: nb(r.submitted.ref) })}
            </Strip>
          </div>
        )}
        {signable && !may && (
          <Strip tone="info" icon="info-circle">
            {t("cantSign", { role: t(`role.${AUTHORITY[r.authority].signer}`) })}
          </Strip>
        )}
        {r.state === "collecting" && (
          <Strip tone="info" icon="info-circle">
            {t("collectingBlock")}
          </Strip>
        )}
        <div className="grid gap-4 @[66rem]/rr:grid-cols-[minmax(0,1fr)_360px] @[66rem]/rr:items-start @[66rem]/rr:gap-6">
          <div className="flex min-w-0 flex-col gap-4">
            <ReturnProgress r={r} />
            <ReturnChecks r={r} />
            <ReturnSections r={r} />
          </div>
          <div className="max-md:order-first">
            <ReturnSide r={r} />
          </div>
        </div>
      </PageContainer>
      {open && <SubmitReturnDialog r={r} onOpenChange={setOpen} />}
    </>
  )
}
