"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { getPhysioReport, recordPhysioReportCopy, savePhysioReport, type ApiPhysioReport, type ApiPhysioReportPage } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import type { PdfBlock } from "@/lib/export/pdf"
import { isModuleEnabled } from "@/lib/modules"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useHolds } from "@/modules/labs/worklist-source"
import { UnsavedDialog, useLeaveGuard } from "@/modules/patients/edit/leave-guard"
import { useStepError } from "../dialogs/step-error"
import { Notice, PtCard, ltrRun } from "../parts"
import { usePtText } from "../text"
import { PlanPageLive, riyadhDay, useApiName, usePlanLive } from "./frame-live"
import { ReportPaper, type ReportCopies } from "./report-paper"
import { useReportText } from "./report-text"

const SignReportLive = dynamic(() => import("../dialogs/report-live").then((m) => m.SignReportLive), { ssr: false })
const SendReportLive = dynamic(() => import("../dialogs/report-live").then((m) => m.SendReportLive), { ssr: false })
const ReportAddendumLive = dynamic(() => import("../dialogs/report-live").then((m) => m.ReportAddendumLive), { ssr: false })
const ReportCopiesPrint = dynamic(() => import("./report-paper").then((m) => m.ReportCopiesPrint), { ssr: false })

/** A report is due after this many sessions. */
const EVERY = 6
const MORE = Array.from({ length: 12 }, (_, i) => i + 1)
const RHYTHM = [2, 3]
type Draft = { summary: string; more: number | null; week: number | null }
const draftOf = (r: ApiPhysioReport | null): Draft => ({ summary: r?.summary ?? "", more: r?.more_sessions ?? null, week: r?.per_week ?? null })
const sameDraft = (a: Draft, b: Draft) => a.summary === b.summary && a.more === b.more && (a.more === null || a.week === b.week)

/** Plan page · Progress report on the real API: `?report=PT-0242-R1` opens an older one. */
export function PlanReportLive() {
  const { plan } = usePlanLive()
  const wanted = useSearchParams().get("report")
  return <ReportBody key={`${plan.no}|${wanted ?? ""}`} wanted={wanted} />
}

/** Download PDF: the copy is recorded first, then the paper of the screen is drawn into an A4 PDF in the browser. */
function useDownload(page: ApiPhysioReportPage | null) {
  const t = useTranslations("physiotherapy.report")
  const { ar } = usePtText()
  const { plan } = usePlanLive()
  const textOf = useReportText()
  const [busy, setBusy] = React.useState(false)
  // Marks that only keep a run of Latin text together on the screen.
  const strip = (s: string) => s.replace(/[\u2066\u2069]/g, "")
  const run = async () => {
    const r = page?.report
    if (!page || !r || r.id === null || busy) return
    setBusy(true)
    const file = `${r.no}.pdf`
    try {
      const { pdfDocument } = await import("@/lib/export/pdf")
      await recordPhysioReportCopy(r.id, ar ? "ar" : "en")
      const m = textOf(plan, page, r)
      const blocks: PdfBlock[] = [
        { kind: "brand", title: m.clinic, subtitle: strip(m.place) },
        ...(m.licences ? [{ kind: "meta", text: strip(m.licences) } as PdfBlock] : []),
        { kind: "kv", rows: m.info.map(([k, v]): [string, string] => [k, strip(v)]) },
        ...m.groups.flatMap((g): PdfBlock[] => [
          { kind: "title", text: g.title },
          { kind: "table", head: [t("col.measure"), t("col.trend")], rows: g.rows.map((x) => [strip(x.text), x.trendText]), weights: [4, 1] },
        ]),
        ...[`${t("summary")}: ${r.summary ?? "—"}`, m.request, r.note].filter((x): x is string => !!x).map((text): PdfBlock => ({ kind: "note", text: strip(text) })),
        { kind: "meta", text: `${t("signedBy")}: ${strip(m.signedBy ?? "—")}` },
        ...m.addenda.flatMap((a): PdfBlock[] => [
          { kind: "meta", text: strip(a.title) },
          { kind: "note", text: `${a.reason}: ${a.text}` },
        ]),
      ]
      saveBlob(await pdfDocument(blocks, { dir: ar ? "rtl" : "ltr", title: file }), file)
      toast.success(t("pdf"), { description: file })
    } catch {
      toast.error(t("pdfFailed"), { description: t("pdfFailedText"), retry: () => void run() })
    } finally {
      setBusy(false)
    }
  }
  return { busy, run: () => void run() }
}

function ReportBody({ wanted }: { wanted: string | null }) {
  const t = useTranslations("physiotherapy.report")
  const third = useTranslations("common.availability")("thirdParty")
  const tcm = useTranslations("common")
  const { plan: p, refresh } = usePlanLive()
  const name = useApiName()
  const failedStep = useStepError()
  const maySend = useHolds("physiotherapy.reports.send")
  const [page, setPage] = React.useState<ApiPhysioReportPage | null>(null)
  const [form, setForm] = React.useState<Draft>(() => draftOf(null))
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [dialog, setDialog] = React.useState<"sign" | "send" | "addendum" | null>(null)
  const [job, setJob] = React.useState<ReportCopies | null>(null)
  const download = useDownload(page)

  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioReport(p.no, wanted, ctl.signal).then(
      ({ data }) => {
        setPage(data)
        setForm(draftOf(data.report))
        setFailed(false)
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [p.no, wanted, attempt])

  const r = page?.report ?? null
  const draft = page?.state === "draft"
  const writes = draft && !!page?.can.write
  const dirty = writes && !sameDraft(form, draftOf(r))
  const guard = useLeaveGuard(dirty)
  const again = () => {
    setPage(null)
    setFailed(false)
    setAttempt((n) => n + 1)
  }
  const show = (next: ApiPhysioReportPage) => {
    setPage(next)
    setForm(draftOf(next.report))
    setTried(false)
  }
  const refused = (e: unknown, retry: () => void) => failedStep(e, { again: retry, changed: again })

  const save = async (d: Draft, version: number) => {
    const { data } = await savePhysioReport(p.no, { version, summary: d.summary.trim() || null, more_sessions: d.more, per_week: d.more === null ? null : d.week })
    show(data)
    return data
  }
  /** Save the draft, or start one before it is due. */
  const store = async (start = false) => {
    if (busy) return
    setBusy(true)
    try {
      await save(start ? draftOf(null) : form, start ? 0 : (r?.version ?? 0))
      if (!start) toast.success(t("saved"), { description: ltrRun(p.no) })
    } catch (e) {
      refused(e, () => void store(start))
    } finally {
      setBusy(false)
    }
  }
  /** What is signed is what is saved: a draft with changes is saved first. */
  const toSign = async () => {
    if (!r || busy) return
    setTried(true)
    if (!form.summary.trim() || !r.fresh) return
    setBusy(true)
    try {
      if (writes && (dirty || r.id === null)) await save(form, r.version)
      setDialog("sign")
    } catch (e) {
      refused(e, () => void toSign())
    } finally {
      setBusy(false)
    }
  }

  const signs = draft && !!page?.can.sign
  const sends = page?.state === "signed" && page.can.send
  const label = p.payer && isModuleEnabled("billing") ? t("sendBoth", { payer: name(p.payer) }) : t("sendDoctor")
  const sendButton = (
    <Button onClick={() => (signs ? void toSign() : setDialog("send"))} disabled={busy}>
      <Icon name="send-2" size={24} />
      {label}
    </Button>
  )
  const downloadButton = (
    <Button variant="outline" onClick={download.run} disabled={!page?.can.download || download.busy}>
      <Icon name="document-download" size={24} />
      {t("download")}
    </Button>
  )
  const early = page && page.can.write && page.state !== "draft" && p.status !== "discharged" && (
    <Button variant="outline" onClick={() => void store(true)} disabled={busy}>
      <Icon name="document-text" size={24} />
      {t("writeEarly")}
    </Button>
  )
  const step = r && page ? { plan: p, page, report: r, onOpenChange: (open: boolean) => !open && setDialog(null), onFailed: refused } : null

  return (
    <PlanPageLive
      actions={
        page &&
        r && (
          <>
            {page.state === "signed" && early}
            {page.can.download ? (
              downloadButton
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="inline-flex cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    {downloadButton}
                  </span>
                </TooltipTrigger>
                <TooltipContent>{t("notSigned")}</TooltipContent>
              </Tooltip>
            )}
            {(signs || sends) &&
              (p.payer && isModuleEnabled("billing") ? (
                <Tooltip>
                  <TooltipTrigger asChild>{sendButton}</TooltipTrigger>
                  <TooltipContent>
                    <bdi>{name(p.payer)}</bdi> · {third}
                  </TooltipContent>
                </Tooltip>
              ) : (
                sendButton
              ))}
          </>
        )
      }
    >
      {!page ? (
        failed ? (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="danger"
              title={t("loadFailed")}
              className="py-12"
              actions={
                <Button variant="outline" size="sm" onClick={again}>
                  {tcm("actions.tryAgain")}
                </Button>
              }
            />
          </div>
        ) : (
          <div role="status" aria-label={t("loading")}>
            <SkeletonCard />
          </div>
        )
      ) : !r ? (
        <div className="rounded-xl border bg-card">
          <EmptyState icon="document-text" title={t("none")} description={t("noneText", { n: EVERY })} className="py-12" actions={early || undefined} />
        </div>
      ) : (
        <>
          {r.sent.length > 0 && (
            <Notice tone="success">
              <bdi>{t("sentTo", { list: r.sent.map((x) => t(`to.${x === "doctor" ? "doctor" : "patient"}`)).join(t("and")) })}</bdi>
            </Notice>
          )}
          {(writes || signs) && !r.fresh && <Notice tone="warning">{t("needMeasure")}</Notice>}
          <ReportPaper
            plan={p}
            page={page}
            report={r}
            className={draft ? "print:hidden" : undefined}
            editor={writes ? <Editor form={form} setForm={setForm} error={tried && !form.summary.trim()} busy={busy} dirty={dirty} onSave={() => void store()} /> : undefined}
          />
        </>
      )}
      {page?.can.addendum && r && (
        <div className="mx-auto flex w-full max-w-[816px] justify-end">
          <Button variant="outline" size="sm" onClick={() => setDialog("addendum")}>
            {t("addendum")}
          </Button>
        </div>
      )}
      {page && (page.older.length > 0 || wanted) && <Older older={page.older} leave={guard.leave} />}
      {step && dialog === "sign" && (
        <SignReportLive
          {...step}
          onDone={(next, copies) => {
            show(next)
            if (copies) setJob(copies)
            // The report is not due any more, and the plan may have more sessions.
            refresh()
          }}
        />
      )}
      {step && dialog === "send" && maySend && (
        <SendReportLive
          {...step}
          onDone={(next, copies) => {
            show(next)
            if (copies) setJob(copies)
          }}
        />
      )}
      {step && dialog === "addendum" && <ReportAddendumLive {...step} onDone={show} />}
      {job && page && r && page.state === "signed" && <ReportCopiesPrint job={job} plan={p} page={page} report={r} onDone={() => setJob(null)} />}
      <UnsavedDialog guard={guard} count={[form.summary !== draftOf(r).summary, form.more !== draftOf(r).more || (form.more !== null && form.week !== draftOf(r).week)].filter(Boolean).length} />
    </PlanPageLive>
  )
}

/** The fields of a draft, in the place of Summary and plan (D409, D410). */
function Editor({ form, setForm, error, busy, dirty, onSave }: { form: Draft; setForm: React.Dispatch<React.SetStateAction<Draft>>; error: boolean; busy: boolean; dirty: boolean; onSave: () => void }) {
  const t = useTranslations("physiotherapy.report")
  const tn = useTranslations("physiotherapy.note")
  const pick = (label: string, value: number | null, options: number[], onPick: (n: number | null) => void, none: boolean, off = false) => (
    <Field label={label}>
      {(f) => (
        <Select value={value === null ? "none" : String(value)} onValueChange={(v) => onPick(v === "none" ? null : Number(v))} disabled={off}>
          <SelectTrigger {...f} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(none || value === null) && <SelectItem value="none">—</SelectItem>}
            {options.map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
  return (
    <div className="flex flex-col gap-4 rounded-lg bg-muted p-3">
      <Field label={t("summaryField")} required error={error ? t("needSummary") : undefined}>
        {(f) => <Textarea {...f} rows={4} maxLength={5000} className="bg-card" value={form.summary} onChange={(e) => setForm((d) => ({ ...d, summary: e.target.value }))} />}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        {pick(t("moreSessions"), form.more, MORE, (n) => setForm((d) => ({ ...d, more: n, week: d.week ?? RHYTHM[0] })), true)}
        {pick(t("perWeek"), form.week, RHYTHM, (n) => setForm((d) => ({ ...d, week: n })), false, form.more === null)}
      </div>
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={onSave} disabled={busy || !dirty}>
          {tn("save")}
        </Button>
      </div>
    </div>
  )
}

/** The signed reports before this one. */
function Older({ older, leave }: { older: ApiPhysioReportPage["older"]; leave: (href: string) => void }) {
  const t = useTranslations("physiotherapy.report")
  const { plan: p } = usePlanLive()
  const dates = useDates()
  const wanted = useSearchParams().get("report")
  const go = (no: string | null) => leave(`${window.location.pathname}?no=${encodeURIComponent(p.no)}${no ? `&report=${encodeURIComponent(no)}` : ""}`)
  const row = "flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-3 text-start text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
  return (
    <PtCard
      title={t("older")}
      action={
        wanted && (
          <Button variant="outline" size="sm" onClick={() => go(null)}>
            {t("latest")}
          </Button>
        )
      }
    >
      <ul className="flex flex-col">
        {older.map((o) => (
          <li key={o.no} className="border-b last:border-b-0">
            <button type="button" className={row} onClick={() => go(o.no)}>
              <span className="min-w-0 flex-1 font-medium text-foreground">
                <bdi>{ltrRun(o.no)}</bdi>
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                <bdi>{dates.short(riyadhDay(o.signed_at))}</bdi>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </PtCard>
  )
}
