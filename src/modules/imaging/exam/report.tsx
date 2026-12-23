"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { formatDate } from "@/i18n/dates"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { QrCode } from "@/components/ds/qr-code"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { IMG_FACILITY, staffOf, timeOf } from "../data"
import { isActive } from "../machine"
import { FLAG_TEXT, Latin, ltrRun } from "../parts"
import { imgCan } from "../roles"
import { useImgText } from "../text"
import type { FindingFlag, ImagingOrder, ReportSection } from "../types"
import { ExamPage, useExam } from "./frame"
import { ExamHeader } from "./header"

/** Everything the printed report says, for the page and the PDF alike. */
function useReportModel(o: ImagingOrder) {
  const t = useTranslations("imaging.report")
  const tsex = useTranslations("imaging.exam.sex")
  const tf = useTranslations("imaging.flag")
  const { b, age, doctorName, examName, locale } = useImgText()
  const exams = o.exams.filter((e) => isActive(e) && (e.status === "to_sign" || e.status === "reported") && e.report)
  const final = exams.length > 0 && exams.every((e) => e.status === "reported")
  const checkedIn = o.exams.map((e) => e.checkedInAt).filter(Boolean).sort()[0]
  const signedBy = exams.map((e) => e.report?.signedBy).find(Boolean)
  const reportedAt = exams.map((e) => e.signedAt ?? e.reportedAt).filter(Boolean).sort().at(-1)
  // Documents show both calendars, main first (Settings › Numbering and formats).
  const doc = (iso: string) => formatDate(iso, locale, { withSecond: true })
  const groups: { title: string; rows: ReportSection[] }[] = []
  for (const e of exams) {
    for (const r of e.report!.sections) {
      const title = r.group ? b(r.group) : examName(e)
      const g = groups.find((x) => x.title === title)
      if (g) g.rows.push(r)
      else groups.push({ title, rows: [r] })
    }
  }
  const calls = exams
    .filter((e) => e.critical?.calledAt && e.critical.readBack)
    .map((e) => t("callLine", { doctor: doctorName(e.critical!.calledTo!), time: timeOf(e.critical!.calledAt!) }))
  const impression = [...exams.map((e) => b(e.report!.impression)), ...calls, ...(o.signNote ? [o.signNote] : [])].join(" ")
  const signer = signedBy ? staffOf(signedBy) : undefined
  const info: [string, string][] = [
    [t("patient"), b(o.patient.name)],
    [t("mrn"), o.patient.mrn],
    [t("ageSex"), `${age(o.patient)} · ${tsex(o.patient.sex)}`],
    [t("orderedBy"), doctorName(o.orderedBy)],
    [t("checkedIn"), checkedIn ? `${doc(checkedIn)} · ${timeOf(checkedIn)}` : "—"],
    [t("report"), t(final ? "final" : "preliminary", { no: o.id })],
  ]
  const line = (r: ReportSection) => [b(r.name), r.unit ? ltrRun(`${b(r.text) || "—"} ${r.unit}`) : b(r.text) || "—", r.where ? b(r.where) : null].filter(Boolean).join(" · ")
  return {
    t,
    groups,
    info,
    impression,
    line,
    flagText: (f?: FindingFlag) => (f && f !== "normal" ? tf(f) : ""),
    signedBy: signer ? `${b(signer.name)} · ${b(signer.title).toLowerCase()}` : null,
    date: reportedAt ? doc(reportedAt) : null,
    verify: t("verify", { url: IMG_FACILITY.verifyUrl, code: o.verifyCode }),
    verifyUrl: `https://${IMG_FACILITY.verifyUrl}?code=${encodeURIComponent(o.verifyCode)}`,
  }
}

/**
 * Widget / Radiology Report: the printable report (A4-width paper on desktop and tablet, a card on mobile) with the
 * shared document header, QR code, patient block, findings per exam with their flags, Impression (critical calls
 * and the signing note), Signed by, both dates (main calendar first) and the verify code.
 */
export function RadiologyReport({ order: o, className }: { order: ImagingOrder; className?: string }) {
  const { b } = useImgText()
  const m = useReportModel(o)
  const { t } = m
  return (
    <article data-img-report data-flow="im-report-paper" className={cn("@container/rp mx-auto flex w-full max-w-[816px] flex-col gap-5 rounded-xl border bg-card p-4 md:rounded-lg md:p-10 md:shadow-md", className)}>
      <header className="flex items-center gap-3 border-b pb-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon name="scan" size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-lg font-semibold text-foreground">{b(IMG_FACILITY.name)}</h2>
          <p className="text-xs text-muted-foreground">
            <bdi>{`${b(IMG_FACILITY.line)} · ${ltrRun(IMG_FACILITY.phone)}`}</bdi>
          </p>
          {m.date && (
            <p className="text-xs text-muted-foreground">
              <bdi>{t("date", { date: m.date })}</bdi>
            </p>
          )}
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

      {m.groups.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("nothing")}</p>
      ) : (
        m.groups.map((g) => (
          <section key={g.title} className="flex flex-col">
            <h3 className="pb-2 text-sm font-medium text-foreground">{g.title}</h3>
            <ul className="flex flex-col">
              {g.rows.map((r) => (
                <li key={r.key} className="flex items-baseline gap-3 border-b py-2 text-sm">
                  <span className="min-w-0 flex-1 text-foreground">
                    <bdi>{m.line(r)}</bdi>
                  </span>
                  {r.flag && r.flag !== "normal" && <span className={cn("shrink-0 text-xs font-medium", FLAG_TEXT[r.flag])}>{m.flagText(r.flag)}</span>}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {m.impression && (
        <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
          <span className="text-xs font-medium text-foreground">{t("impression")}</span>
          <span className="text-sm text-foreground">
            <bdi>{m.impression}</bdi>
          </span>
        </div>
      )}

      <footer className="flex flex-col gap-4 md:flex-row md:items-end">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{t("signedBy")}</span>
          <span className="text-sm font-medium text-foreground">{m.signedBy ?? t("notSigned")}</span>
        </div>
        <span className="text-xs text-muted-foreground">
          <bdi>{m.verify}</bdi>
        </span>
      </footer>
    </article>
  )
}

/** Download PDF: the same report drawn into an A4 PDF in the browser (lib/export/pdf). */
function useReportPdf(o: ImagingOrder) {
  const { b, ar } = useImgText()
  const m = useReportModel(o)
  const t = m.t
  const strip = (s: string) => s.replace(/[⁦⁩]/g, "")
  return async function run() {
    const name = `${o.id}-report.pdf`
    const blocks: PdfBlock[] = [
      { kind: "brand", title: b(IMG_FACILITY.name), subtitle: `${b(IMG_FACILITY.line)} · ${IMG_FACILITY.phone}` },
      ...(m.date ? [{ kind: "meta", text: strip(t("date", { date: m.date })) } as PdfBlock] : []),
      { kind: "kv", rows: m.info },
      ...m.groups.flatMap((g): PdfBlock[] => [
        { kind: "title", text: g.title },
        { kind: "table", head: [t("col.finding"), t("col.flag")], rows: g.rows.map((r) => [m.line(r), m.flagText(r.flag)]), weights: [4, 1] },
      ]),
      ...(m.impression ? [{ kind: "note", text: `${t("impression")}: ${strip(m.impression)}` } as PdfBlock] : []),
      { kind: "meta", text: `${t("signedBy")}: ${m.signedBy ?? t("notSigned")}` },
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

/** Exam page · Report: actions Download PDF · Send report; the header, then the report paper. */
export function ExamReport() {
  const t = useTranslations("imaging.report")
  const { order: o, open } = useExam()
  const download = useReportPdf(o)
  return (
    <ExamPage
      actions={
        <>
          <Button data-flow="im-pdf" variant="outline" onClick={() => void download()}>
            <Icon name="document-download" size={24} />
            {t("download")}
          </Button>
          {imgCan("send") && (
            <Button data-flow="im-send" onClick={() => open("send")}>
              <Icon name="send-2" size={24} />
              {t("send")}
            </Button>
          )}
        </>
      }
    >
      <ExamHeader order={o} />
      <RadiologyReport order={o} />
      {o.exams.some((e) => e.partnerPdf) && (
        <p className="text-center text-xs text-muted-foreground">
          <Latin>{o.exams.find((e) => e.partnerPdf)!.partnerPdf!}</Latin>
        </p>
      )}
    </ExamPage>
  )
}
