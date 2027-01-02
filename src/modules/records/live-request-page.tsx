"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import {
  ApiError,
  COPY_PARTS,
  MARKABLE_STEPS,
  getRequestPage,
  getRequestPaper,
  markRequestStep,
  recordRequestExport,
  setRequestCopy,
  type ApiCopyPart,
  type ApiMarkableStep,
  type ApiPerson,
  type ApiRequestActivity,
  type ApiRequestPage,
  type ApiRequestPaper,
  type ApiRequestStepKey,
} from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { REQUESTS_HREF } from "./href"
import { LiveReleaseDialog } from "./live-req-dialogs"
import { Latin, Strip, useB } from "./parts"
import { Card } from "./request-page"

/*
 * Records > Request page on the API (REC-12). The same screen as the sample page in request-page.tsx, from one read of
 * GET /api/records/requests/{no}. The server writes the "opened" audit entry. Mark done, the copy ticks, the paper download and
 * Download PDF each call the API and show what it answers; the page counts come from the server. Release is REC-11's dialog.
 */

const STEPS: ApiRequestStepKey[] = ["received", "identity", "consent", "prepared", "review", "released"]
const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)
const isMarkable = (s: ApiRequestStepKey): s is ApiMarkableStep => (MARKABLE_STEPS as readonly string[]).includes(s)

type State = { kind: "loading" } | { kind: "ready"; page: ApiRequestPage } | { kind: "notFound" } | { kind: "noAccess" } | { kind: "error" }

function useRequestPage(no: string) {
  const [state, setState] = React.useState<{ no: string; attempt: number; value: State }>({ no: "", attempt: -1, value: { kind: "loading" } })
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    if (!no) return
    const ctl = new AbortController()
    getRequestPage(no, ctl.signal)
      .then((res) => setState({ no, attempt, value: { kind: "ready", page: res.data } }))
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        const kind = e instanceof ApiError && e.status === 404 ? "notFound" : e instanceof ApiError && e.status === 403 ? "noAccess" : "error"
        setState({ no, attempt, value: { kind } })
      })
    return () => ctl.abort()
  }, [no, attempt])
  const value: State = !no ? { kind: "notFound" } : state.no === no && state.attempt === attempt ? state.value : { kind: "loading" }
  /** Replace what the page shows with the server's newer copy (after a step, a tick or a release). */
  const put = React.useCallback((page: ApiRequestPage) => setState((s) => ({ ...s, no: page.number, value: { kind: "ready", page } })), [])
  return { state: value, put, reload: () => setAttempt((n) => n + 1) }
}

/** A person's name in the page language. */
function usePerson() {
  const b = useB()
  return (p: ApiPerson | null) => (p ? b({ en: p.name_en, ar: p.name_ar }) : "")
}

const kb = (n: number | null) => (n === null ? "" : n < 1024 * 100 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
const typeOf = (mime: string | null) => (mime === "application/pdf" ? "PDF" : mime?.startsWith("image/") ? mime.slice(6).toUpperCase() : (mime ?? "").toUpperCase())

/** The step being worked on: the first of the six not done; none once released or rejected. */
function currentOf(page: ApiRequestPage): ApiRequestStepKey | undefined {
  if (page.status === "rejected") return undefined
  const done = new Set(page.steps.map((s) => s.step))
  return STEPS.find((s) => !done.has(s))
}

/** Release needs the doctor's review and at least one part ticked. */
const releasable = (page: ApiRequestPage) => page.status === "ready" && page.part_rows.some((p) => p.included)

/* ------------------------------------------------------------------ progress */

/** Sending by link or email is not connected yet (D49): the release line keeps its wording and says so. */
function useNotSent() {
  const ta = useTranslations("common.availability")
  return (via: string) => (via === "printed" ? "" : ` · ${ta("thirdParty")}`)
}

function useStepLine() {
  const t = useTranslations("records.request")
  const tl = useTranslations("records.request.live")
  const notSent = useNotSent()
  const dates = useDates()
  const person = usePerson()
  return (page: ApiRequestPage, s: ApiRequestStepKey): string => {
    const d = page.steps.find((x) => x.step === s)
    if (!d) return ""
    const date = dates.dayMonth(new Date(d.at))
    switch (s) {
      case "received":
        return tl("received", { date })
      case "identity":
        return tl("identityDone", { date, name: person(d.by) })
      case "consent": {
        const by = d.detail === "guardian" || d.detail === "court" ? d.detail : "patient"
        return tl(`consentDone.${by}`, { date })
      }
      case "prepared":
        return tl("preparedDone", { n: page.pages ?? 0, name: person(d.by) })
      case "review":
        return tl("reviewDone", { name: person(d.by) })
      default:
        return page.released ? t(`releasedVia.${page.released.via}`, { date: dates.dayMonth(page.released.at) }) + notSent(page.released.via) : tl("releasedDone", { date })
    }
  }
}

function useDueText() {
  const t = useTranslations("records.request")
  const dates = useDates()
  return (page: ApiRequestPage) => {
    if (!page.open || page.due_in === null) return dates.dayMonth(page.closed_at ?? page.due_at)
    const n = page.due_in
    return `${dates.dayMonth(page.due_at)} · ${n < 0 ? t("late", { n: -n }) : n === 0 ? t("today") : n === 1 ? t("tomorrow") : t("inDays", { n })}`
  }
}

function Progress({ page, canWork, busy, onMark, onRelease, canRelease }: { page: ApiRequestPage; canWork: boolean; busy: boolean; onMark: (s: ApiMarkableStep) => void; onRelease: () => void; canRelease: boolean }) {
  const t = useTranslations("records.request")
  const tl = useTranslations("records.request.live")
  const dates = useDates()
  const line = useStepLine()
  const cur = currentOf(page)
  const done = page.steps.length
  const due = useDueText()
  const subtitle = page.status === "rejected" ? (page.rejected_reason ? t("rejectedLine", { why: page.rejected_reason }) : tl("rejectedNoReason")) : page.open ? t("progressText", { n: done, due: due(page) }) : t("doneLine")
  return (
    <Card id="req-progress" flow="rc-req-progress" title={t("progress")} subtitle={subtitle}>
      <ol className="flex flex-col gap-3">
        {STEPS.map((s, i) => {
          const d = page.steps.find((x) => x.step === s)
          const isCur = s === cur
          return (
            <li key={s} className="flex items-start gap-3">
              {d ? (
                <Icon name="tick-circle" size={26} variant="bold" className="shrink-0 text-success" />
              ) : (
                <span
                  aria-hidden
                  className={cn("mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums", isCur ? "border-primary text-primary" : "text-muted-foreground")}
                >
                  {i + 1}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn("text-sm", d || isCur ? "text-foreground" : "text-muted-foreground")}>
                  {t(`steps.${s}`)}
                  <span className="sr-only"> · {t(d ? "stepDone" : isCur ? "stepNow" : "stepLater")}</span>
                </span>
                <span className="text-xs text-muted-foreground">{d ? line(page, s) : isCur ? (s === "released" ? t("dueOn", { date: dates.dayMonth(page.due_at) }) : t(`waiting.${s}`)) : ""}</span>
              </span>
              {isCur && page.open && canWork && isMarkable(s) && (
                <Button data-flow="rc-req-mark" variant="outline" size="sm" disabled={busy} onClick={() => onMark(s)}>
                  <Icon name="tick-circle" size={18} />
                  {busy ? tl("marking") : t("markDone")}
                </Button>
              )}
              {isCur && s === "released" && page.open && canRelease && releasable(page) && !page.logged_by_me && (
                <Button variant="outline" size="sm" onClick={onRelease}>
                  <Icon name="send-2" size={18} />
                  {t("releaseNow")}
                </Button>
              )}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

/* ------------------------------------------------------------------ copy */

function Copy({ page, locked, busy, onToggle }: { page: ApiRequestPage; locked: boolean; busy: boolean; onToggle: (part: ApiCopyPart, on: boolean) => void }) {
  const t = useTranslations("records.request")
  const tl = useTranslations("records.request.live")
  const dates = useDates()
  const id = React.useId()
  const consent = page.steps.some((s) => s.step === "consent")
  const prepared = page.steps.some((s) => s.step === "prepared")
  const rows = new Map(page.part_rows.map((p) => [p.part, p]))
  const subtitle = !consent
    ? t("copyWaiting")
    : page.period_from
      ? page.period_from.slice(0, 4) === page.period_to.slice(0, 4)
        ? t("copyText", { from: dates.dayMonth(page.period_from), to: dates.dayMonth(page.period_to) })
        : t("copyText", { from: dates.short(page.period_from), to: dates.short(page.period_to) })
      : t("copyTextAll")
  return (
    <Card id="req-copy" flow="rc-req-copy" title={t("copy")} subtitle={subtitle}>
      <ul className="flex flex-col gap-3">
        {COPY_PARTS.map((part) => {
          const row = rows.get(part)
          const ok = !!row?.consent_covers
          const pages = row?.pages ?? null
          const detail =
            part === "mental" && !ok
              ? t("mentalNever")
              : !ok
                ? consent
                  ? t("notCovered")
                  : t("notYet")
                : pages === null
                  ? t("notPrepared")
                  : pages === 0
                    ? tl("pagesNone")
                    : part === "notes" && row?.visits
                      ? t("visitsPages", { v: row.visits, n: pages })
                      : t("pages", { n: pages })
          return (
            <li key={part}>
              <label htmlFor={`${id}-${part}`} className={cn("flex items-start gap-2 text-sm", ok && !locked ? "cursor-pointer" : "cursor-default", !ok && "text-muted-foreground")}>
                <Checkbox id={`${id}-${part}`} className="mt-0.5" checked={!!row?.included} disabled={!ok || locked || busy} onCheckedChange={(v) => onToggle(part, v === true)} />
                <span className={cn(ok ? "text-foreground" : "text-foreground/80")}>
                  {t(`parts.${part}`)} · {detail}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      {prepared && page.open && <p className="text-xs text-muted-foreground">{t("copyTotal", { n: page.pages ?? 0 })}</p>}
    </Card>
  )
}

/* ------------------------------------------------------------------ papers + side */

function Papers({ page, onDownload }: { page: ApiRequestPage; onDownload: (p: ApiRequestPaper) => void }) {
  const t = useTranslations("records.request")
  const tl = useTranslations("records.request.live")
  return (
    <Card id="req-papers" title={t("papers")}>
      {page.papers.length ? (
        <ul className="flex flex-col">
          {page.papers.map((p) => (
            <li key={p.id} className="flex items-center gap-3 border-b py-3 last:border-b-0">
              <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                <Icon name="document-text" size={20} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm text-foreground">{tl(`paperKind.${p.kind}`)}</span>
                <span className="text-xs text-muted-foreground">{tl("paperMeta", { type: typeOf(p.mime), size: kb(p.size) })}</span>
              </span>
              <Button variant="ghost" size="icon" onClick={() => onDownload(p)} aria-label={t("downloadPaper", { name: tl(`paperKind.${p.kind}`) })}>
                <Icon name="document-download" size={24} />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noPapers")}</p>
      )}
    </Card>
  )
}

function useActivityLine() {
  const tl = useTranslations("records.request.live.act")
  const person = usePerson()
  const notSent = useNotSent()
  return (page: ApiRequestPage, a: ApiRequestActivity): string => {
    const name = person(a.by)
    switch (a.kind) {
      case "received":
        return tl("received", { who: page.asked_by })
      case "identity":
        return tl("identity", { name })
      case "consent": {
        const by = a.meta?.by === "guardian" || a.meta?.by === "court" ? a.meta.by : "patient"
        return tl(`consent.${by}`)
      }
      case "prepared":
        return tl("prepared", { n: a.meta?.pages ?? 0, name })
      case "review":
        return tl("review", { name })
      case "copy":
        return tl("copy", { n: a.meta?.pages ?? 0, name })
      default: {
        const via = a.meta?.via === "link" || a.meta?.via === "email" ? a.meta.via : "printed"
        return tl(`released.${via}`) + notSent(via)
      }
    }
  }
}

function Side({ page }: { page: ApiRequestPage }) {
  const t = useTranslations("records.request")
  const tp = useTranslations("records.newRequest.purposes")
  const dates = useDates()
  const b = useB()
  const due = useDueText()
  const notSent = useNotSent()
  const line = useActivityLine()
  const rows: [string, React.ReactNode, string?][] = [
    [
      t("patient"),
      page.patient ? (
        <span key="p">
          {b({ en: page.patient.name_en, ar: page.patient.name_ar })} · <Latin>{page.patient.mrn}</Latin>
        </span>
      ) : (
        ""
      ),
    ],
    [t("from"), page.asked_by],
    [t("why"), page.purpose ? tp(page.purpose) : ""],
    [t("due"), due(page), page.due_soon ? "text-warning-soft-foreground" : undefined],
  ]
  if (page.released) rows.push([t("released"), t(`releasedVia.${page.released.via}`, { date: dates.dayMonth(page.released.at) }) + notSent(page.released.via)])
  const activity = page.activity.map((a) => ({ at: a.at, text: line(page, a) }))
  if (page.status === "rejected" && page.rejected_reason) activity.push({ at: page.closed_at ?? page.due_at, text: t("rejectedActivity", { why: page.rejected_reason }) })
  return (
    <div className="flex flex-col gap-4">
      <Card id="req-side" title={t("sideTitle")} subtitle={<Latin>{page.number}</Latin>}>
        <dl className="flex flex-col">
          {rows.map(([k, v, cls], i) => (
            <div key={i} className="flex items-start gap-3 border-b py-3.5 last:border-b-0">
              <dt className="w-[130px] shrink-0 pt-0.5 text-xs text-muted-foreground">{k}</dt>
              <dd className={cn("min-w-0 flex-1 text-sm text-foreground", cls)}>{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card id="req-activity" title={t("activity")}>
        <ol className="flex flex-col gap-3">
          {activity.map((a, i) => (
            <li key={i} className="flex gap-4 text-xs">
              <span className="w-16 shrink-0 text-muted-foreground">{dates.dayMonth(new Date(a.at))}</span>
              <span className="text-foreground">{a.text}</span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ actions */

/** Download PDF: the export is logged first, then the PDF is made in the browser from what the page shows. */
function useExportPdf() {
  const t = useTranslations("records.request")
  const tl = useTranslations("records.request.live")
  const locale = useLocale()
  const b = useB()
  const tp = useTranslations("records.newRequest.purposes")
  return async function run(page: ApiRequestPage): Promise<void> {
    const name = `${page.number}.pdf`
    try {
      await recordRequestExport(page.number)
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return
      toast.error(tl("exportNotLogged"), { description: tl("exportNotLoggedText"), retry: () => void run(page) })
      return
    }
    try {
      const patient = page.patient ? `${b({ en: page.patient.name_en, ar: page.patient.name_ar })} · ${page.patient.mrn}` : ""
      const blocks: PdfBlock[] = [
        { kind: "title", text: t("sideTitle") },
        { kind: "meta", text: t("watermark", { no: page.number }) },
        { kind: "kv", rows: [[t("patient"), patient], [t("from"), page.asked_by], [t("why"), page.purpose ? tp(page.purpose) : ""]] },
        { kind: "note", text: t("watermark", { no: page.number }) },
      ]
      saveBlob(await pdfDocument(blocks, { dir: locale === "ar" ? "rtl" : "ltr", title: name }), name)
      toast.success(t("pdfToast"), { description: t("pdfToastText") })
    } catch {
      toast.error(t("pdfFailed"), { description: t("pdfFailedText"), retry: () => void run(page) })
    }
  }
}

function NotFound() {
  const t = useTranslations("records.request")
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="folder-open"
          title={t("notFound")}
          description={t("notFoundText")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={REQUESTS_HREF}>
                <Icon name="arrow-left" size={16} />
                {t("backToList")}
              </Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}

/**
 * Request on the API (`/records/requests/request?no=REQ-2611-014`): header Back · "Medical records / Requests" over "REQ-2611-014 ·
 * Lina Haddad"; Download PDF · Release records. Main: Progress, What goes in the copy, Papers; side: Request, Activity.
 */
export function LiveRequestPage() {
  const t = useTranslations("records.request")
  const tl = useTranslations("records.request.live")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.records")
  const b = useB()
  const no = useSearchParams().get("no") ?? ""
  const { state, put, reload } = useRequestPage(no)
  const canEdit = useHolds("records.request.edit")
  const canApprove = useHolds("records.request.approve")
  const [busy, setBusy] = React.useState(false)
  const [releasing, setReleasing] = React.useState(false)
  const page = state.kind === "ready" ? state.page : null
  const exportPdf = useExportPdf()

  /** A 4xx means the request moved on under us: read it again and say so. */
  const refused = React.useCallback(
    (e: unknown, again: () => void, failed: string, failedText: string) => {
      if (e instanceof ApiError && e.status === 401) return
      if (e instanceof ApiError && (e.status === 422 || e.status === 404)) {
        toast.warning(tl("stepRefused"), { description: tl("stepRefusedText") })
        reload()
        return
      }
      toast.error(failed, { description: failedText, retry: again })
    },
    [reload, tl]
  )

  const mark = React.useCallback(
    async function run(step: ApiMarkableStep): Promise<void> {
      if (!no || busy) return
      setBusy(true)
      try {
        put((await markRequestStep(no, step)).data)
      } catch (e) {
        refused(e, () => void run(step), tl("markFailed"), tl("markFailedText"))
      } finally {
        setBusy(false)
      }
    },
    [no, busy, put, refused, tl]
  )

  const toggle = React.useCallback(
    async function run(part: ApiCopyPart, on: boolean): Promise<void> {
      if (!page || busy) return
      const next = page.part_rows.filter((p) => p.included && p.part !== part).map((p) => p.part)
      if (on) next.push(part)
      setBusy(true)
      try {
        put((await setRequestCopy(page.number, next)).data)
      } catch (e) {
        refused(e, () => void run(part, on), tl("copyFailed"), tl("copyFailedText"))
      } finally {
        setBusy(false)
      }
    },
    [page, busy, put, refused, tl]
  )

  const download = React.useCallback(
    async function run(p: ApiRequestPaper): Promise<void> {
      if (!page) return
      try {
        const file = await getRequestPaper(page.number, p.id)
        saveBlob(file, `${page.number}-${p.kind}.${p.mime === "application/pdf" ? "pdf" : (p.mime?.split("/")[1] ?? "bin")}`)
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return
        toast.error(tl("paperFailed"), { description: tl("paperFailedText"), retry: () => void run(p) })
      }
    },
    [page, tl]
  )

  if (state.kind === "loading") {
    return (
      <PageContainer>
        <div className="grid gap-4 @[66rem]/rq:grid-cols-[minmax(0,1fr)_360px]">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </PageContainer>
    )
  }
  if (state.kind === "notFound") return <NotFound />
  if (state.kind === "noAccess" || state.kind === "error" || !page) {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="danger"
            title={state.kind === "noAccess" ? tl("noAccess") : tl("loadFailed")}
            description={state.kind === "noAccess" ? tl("noAccessText") : tl("loadFailedText")}
            className="py-16"
            actions={
              state.kind === "error" ? (
                <Button variant="outline" onClick={reload}>
                  {tl("retry")}
                </Button>
              ) : undefined
            }
          />
        </div>
      </PageContainer>
    )
  }

  const name = page.patient ? b({ en: page.patient.name_en, ar: page.patient.name_ar }) : ""
  const showRelease = canApprove && page.open
  const mine = page.logged_by_me
  const canRelease = releasable(page) && !mine
  const actions = (
    <>
      <Button variant="outline" onClick={() => void exportPdf(page)}>
        <Icon name="document-download" size={24} />
        {t("download")}
      </Button>
      {showRelease && (
        <Button
          data-flow="rc-req-release"
          onClick={() => setReleasing(true)}
          disabled={!canRelease}
          title={mine ? tl("loggedByYou") : page.status === "ready" && !releasable(page) ? tl("releaseNone") : undefined}
        >
          <Icon name="send-2" size={20} />
          {t("release")}
        </Button>
      )}
    </>
  )

  return (
    <>
      <PageTitle
        title={t("title", { no: page.number, name })}
        crumbs={[
          { label: tn("records"), href: "/records" },
          { label: tt("requests"), href: REQUESTS_HREF },
        ]}
        back={REQUESTS_HREF}
      />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={REQUESTS_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
        <ActionMenu
          title={page.number}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[[{ key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() }]]}
        />
      </div>
      <PageContainer className="@container/rq">
        <PageHeader actions={actions} />
        {page.status === "ready" && !canApprove && (
          <Strip tone="info" icon="info-circle">
            {t("readyOther")}
          </Strip>
        )}
        <div className="grid gap-4 @[66rem]/rq:grid-cols-[minmax(0,1fr)_360px] @[66rem]/rq:items-start @[66rem]/rq:gap-6">
          <div className="order-2 flex min-w-0 flex-col gap-4 @[66rem]/rq:order-1">
            <Progress page={page} canWork={canEdit} busy={busy} onMark={(s) => void mark(s)} onRelease={() => setReleasing(true)} canRelease={canApprove} />
            <Copy page={page} locked={!page.open || !canEdit} busy={busy} onToggle={(p, on) => void toggle(p, on)} />
            <Papers page={page} onDownload={(p) => void download(p)} />
          </div>
          <div className="order-1 @[66rem]/rq:order-2">
            <Side page={page} />
          </div>
        </div>
      </PageContainer>
      {releasing && <LiveReleaseDialog row={page} onOpenChange={setReleasing} onReleased={() => reload()} />}
    </>
  )
}
