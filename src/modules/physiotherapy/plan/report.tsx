"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { formatDate } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { QrCode } from "@/components/ds/qr-code"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { MEASURES, PT_FACILITY, PT_TODAY, therapistOf } from "../data"
import { reportDue } from "../machine"
import { Notice, TREND_TEXT, ltrRun } from "../parts"
import { ptCan } from "../roles"
import { useReports } from "../store"
import { usePtText } from "../text"
import type { Measure, MeasureGroup, PlanOfCare, ProgressReport, Trend } from "../types"
import { PlanPage, usePlanPage } from "./frame"

const GROUPS: MeasureGroup[] = ["rom", "strength", "function"]

/** Everything the printed progress report says, for the page and the PDF alike. */
function useReportModel(p: PlanOfCare, r: ProgressReport) {
  const t = useTranslations("physiotherapy.report")
  const tsex = useTranslations("physiotherapy.plan.sex")
  const ttr = useTranslations("physiotherapy.trend")
  const tg = useTranslations("physiotherapy.groupLong")
  const { b, age, doctorName, val, locale } = usePtText()
  // Documents show both calendars, main first (Settings › Numbering and formats).
  const doc = (iso: string) => formatDate(iso, locale, { withSecond: true })
  const measures = (MEASURES[p.id] ?? []).filter((m) => r.measures.includes(m.key))
  const unit = (m: Measure) => (typeof m.unit === "string" ? (m.unit === "—" || m.unit === "0–10" ? "" : m.unit) : b(m.unit))
  const withUnit = (m: Measure, v: Measure["current"]) => {
    const u = unit(m)
    const s = val(v)
    if (typeof v !== "number") return s.toLowerCase()
    // Symbols stay with the number; a word unit (cm / سم, s / ث) follows it in the line's own direction.
    if (u === "°" || u.startsWith("/")) return ltrRun(`${s}${u}`)
    if (u) return `${ltrRun(s)} ${u}`
    return ltrRun(m.unit === "0–10" ? `${s}/10` : s)
  }
  const line = (m: Measure) =>
    typeof m.current === "number"
      ? t("line", { name: b(m.label), now: withUnit(m, m.current), start: withUnit(m, m.start), goal: withUnit(m, m.goal) })
      : t("lineText", { name: b(m.label), now: withUnit(m, m.current), start: withUnit(m, m.start) })
  const groups = GROUPS.map((g) => ({ title: tg(g), rows: measures.filter((m) => m.group === g) })).filter((g) => g.rows.length)
  const signer = therapistOf(r.signedBy)
  const info: [string, string][] = [
    [t("patient"), b(p.patient.name)],
    [t("mrn"), p.patient.mrn],
    [t("ageSex"), `${age(p.patient)} · ${tsex(p.patient.sex)}`],
    [t("referredBy"), doctorName(p.referral.doctorId)],
    [t("assessed"), doc(r.signedAt ?? PT_TODAY)],
    [t("report"), t("reportNo", { no: p.id, n: p.sessionsUsed, of: p.sessionsPlanned })],
  ]
  return {
    t,
    info,
    groups,
    line,
    flag: (tr: Trend) => (tr === "on" ? "" : ttr(tr)),
    summary: b(r.summary),
    signedBy: signer ? `${b(signer.name)} · ${t(signer.senior ? "seniorTitle" : "title")}` : null,
    verify: t("verify", { url: PT_FACILITY.verifyUrl, code: r.code }),
    verifyUrl: `https://${PT_FACILITY.verifyUrl}?code=${encodeURIComponent(r.code)}`,
  }
}

/**
 * Widget / Progress Report: the printable report (A4-width paper on desktop and tablet, a card on mobile) with the shared
 * document header, QR code, patient block (both dates, Hijri first), the measures per group with their trend, Summary
 * and plan, Signed by and the verify code.
 */
function ProgressReportPaper({ plan: p, report: r }: { plan: PlanOfCare; report: ProgressReport }) {
  const { b } = usePtText()
  const m = useReportModel(p, r)
  const { t } = m
  return (
    <article data-pt-report data-flow="pt-report-paper" className="@container/rp mx-auto flex w-full max-w-[816px] flex-col gap-5 rounded-xl border bg-card p-4 md:rounded-lg md:p-10 md:shadow-md">
      <header className="flex items-center gap-3 border-b pb-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon name="activity" size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-lg font-semibold text-foreground">{b(PT_FACILITY.name)}</h2>
          <p className="text-xs text-muted-foreground">
            <bdi>{`${b(PT_FACILITY.line)} · ${ltrRun(PT_FACILITY.phone)}`}</bdi>
          </p>
        </div>
        <QrCode value={m.verifyUrl} size={64} quiet={2} label={t("qr")} className="shrink-0 rounded-md border bg-white p-1" />
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-3">
        {m.info.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-sm font-medium text-foreground">
              <bdi>{v}</bdi>
            </dd>
          </div>
        ))}
      </dl>

      {m.groups.map((g) => (
        <section key={g.title} className="flex flex-col">
          <h3 className="pb-2 text-sm font-medium text-foreground">{g.title}</h3>
          <ul className="flex flex-col">
            {g.rows.map((x) => (
              <li key={x.key} className="flex items-baseline gap-3 border-b py-2.5 text-sm">
                <span className="min-w-0 flex-1 text-foreground">
                  <bdi>{m.line(x)}</bdi>
                </span>
                {x.trend !== "on" && <span className={cn("w-24 shrink-0 text-xs font-medium", TREND_TEXT[x.trend])}>{m.flag(x.trend)}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
        <span className="text-xs font-medium text-foreground">{t("summary")}</span>
        <span className="text-xs text-muted-foreground">
          <bdi>{m.summary}</bdi>
        </span>
        {r.note && (
          <span className="text-xs text-muted-foreground">
            <bdi>{r.note}</bdi>
          </span>
        )}
      </div>

      <footer className="flex flex-col gap-4 md:flex-row md:items-end">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{t("signedBy")}</span>
          <span className="text-sm font-medium text-foreground">{r.signedAt ? m.signedBy : t("notSigned")}</span>
        </div>
        <span className="text-xs text-muted-foreground">
          <bdi>{m.verify}</bdi>
        </span>
      </footer>
    </article>
  )
}

/** Download PDF: the same report drawn into an A4 PDF in the browser (lib/export/pdf). */
function useReportPdf(p: PlanOfCare, r: ProgressReport | undefined) {
  const { b, ar } = usePtText()
  const m = useReportModel(p, r ?? { planId: p.id, atSession: 0, measures: [], summary: { en: "", ar: "" }, signedBy: "", code: "", sentTo: [] })
  const t = m.t
  const strip = (s: string) => s.replace(/[⁦⁩]/g, "")
  return async function run() {
    const name = `${p.id}-progress-report.pdf`
    const blocks: PdfBlock[] = [
      { kind: "brand", title: b(PT_FACILITY.name), subtitle: `${b(PT_FACILITY.line)} · ${PT_FACILITY.phone}` },
      { kind: "kv", rows: m.info.map(([k, v]) => [k, strip(v)] as [string, string]) },
      ...m.groups.flatMap((g): PdfBlock[] => [
        { kind: "title", text: g.title },
        { kind: "table", head: [t("col.measure"), t("col.trend")], rows: g.rows.map((x) => [strip(m.line(x)), m.flag(x.trend)]), weights: [4, 1] },
      ]),
      { kind: "note", text: `${t("summary")}: ${m.summary}` },
      { kind: "meta", text: `${t("signedBy")}: ${r?.signedAt ? m.signedBy : t("notSigned")}` },
      { kind: "meta", text: m.verify },
    ]
    try {
      saveBlob(await pdfDocument(blocks, { dir: ar ? "rtl" : "ltr", title: name }), name)
      toast.success(t("pdf"), { description: name })
    } catch {
      toast.error(t("pdfFailed"), { description: t("pdfFailedText"), retry: () => void run() })
    }
  }
}

/** Plan page · Progress report: actions Download PDF · Send to doctor & insurer; the header, then the report paper. */
export function PlanReport() {
  const t = useTranslations("physiotherapy.report")
  const { plan: p, open } = usePlanPage()
  const { b } = usePtText()
  const r = useReports()[p.id]
  const download = useReportPdf(p, r)
  const insurer = p.insurer && isModuleEnabled("billing") ? b(p.insurer) : null
  const due = reportDue(p)
  return (
    <PlanPage
      actions={
        r && (
          <>
            <Button variant="outline" onClick={() => void download()}>
              <Icon name="document-download" size={24} />
              {t("download")}
            </Button>
            {ptCan("send") && (
              <Button onClick={() => open(due || !r.signedAt ? "sign" : "send")} data-flow="pt-send-report">
                <Icon name="send-2" size={24} />
                {insurer ? t("sendBoth", { payer: insurer }) : t("sendDoctor")}
              </Button>
            )}
          </>
        )
      }
    >
      {!r ? (
        <div className="rounded-xl border bg-card">
          <EmptyState icon="document-text" title={t("none")} description={t("noneText", { n: p.reportEvery })} className="py-12" />
        </div>
      ) : (
        <>
          {r.sentTo.length > 0 && !due && (
            <div data-flow="pt-report-sent">
              <Notice tone="success">
                <bdi>{t("sentTo", { list: r.sentTo.map((x) => t(`to.${x}`)).join(t("and")) })}</bdi>
              </Notice>
            </div>
          )}
          <ProgressReportPaper plan={p} report={r} />
        </>
      )}
    </PlanPage>
  )
}
