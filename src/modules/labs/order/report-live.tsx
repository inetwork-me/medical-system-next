"use client"

import * as React from "react"
import { NextIntlClientProvider, useTranslations } from "next-intl"
import { createPortal } from "react-dom"

import { downloadLabReport, getLabReport, type ApiLabReport, type ApiOrderPage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { FLAG_TEXT, Latin, ltrRun } from "../parts"
import { useLabText } from "../text"
import { riyadhTime, useHolds } from "../worklist-source"
import { numText, rangeText } from "./live"
import { HeaderLive } from "./results-live"
import { SendLive, type PrintJob } from "./send-live"
import { useName } from "./use-live"

type Lang = "ar" | "en"

/** Everything the report says in the language of the page, for the paper and the PDF alike. */
function useReportText() {
  const t = useTranslations("labs.report")
  const tsex = useTranslations("labs.order.sex")
  const { ar, age } = useLabText()
  const nameOf = useName()
  const dates = useDates()
  return (r: ApiLabReport) => {
    const { patient: p, lab } = r
    const info: [string, string][] = [
      [t("patient"), nameOf(p)],
      [t("mrn"), p.mrn],
      [t("ageSex"), `${p.age_months === null ? "—" : age({ ageMonths: p.age_months })} · ${tsex(p.sex)}`],
      [t("orderedBy"), r.doctor ? nameOf(r.doctor) : "—"],
      [t("collected"), r.collected_at ? `${dates.doc(r.collected_at.slice(0, 10))} · ${riyadhTime(r.collected_at)}` : "—"],
      [t("report"), t(r.final ? "final" : "preliminary", { no: r.order_no })],
    ]
    const calls = r.calls.map((c) =>
      t("callLine", { analyte: nameOf(c), value: ltrRun(numText(c.value, c.decimals)), doctor: c.doctor ? nameOf(c.doctor) : "—", time: riyadhTime(c.at) })
    )
    const validators = r.validated_by.map((v) => [nameOf(v), (ar ? v.title_ar : v.title_en)?.toLowerCase()].filter(Boolean).join(" · "))
    return {
      lab: t("labName", { name: nameOf(lab) }),
      line: [ar ? lab.city_ar : lab.city_en, lab.phone && ltrRun(lab.phone)].filter(Boolean).join(" · "),
      info,
      comment: [...calls, ...r.received_notes.map((note) => t("receivedNote", { note })), ...r.comments].join(" "),
      validatedBy: validators.length ? validators.join(ar ? "، " : ", ") : null,
      empty: t(r.withheld ? "withheld" : "nothing"),
    }
  }
}

/** The report paper on the real API: released results only. `watermark` marks a printed copy with the order number. */
function PaperLive({ report: r, onScreen, watermark, className }: { report: ApiLabReport; onScreen?: boolean; watermark?: boolean; className?: string }) {
  const t = useTranslations("labs.report")
  const nameOf = useName()
  const m = useReportText()(r)
  return (
    <article
      data-lab-report={onScreen ? "" : undefined}
      className={cn("@container/rp relative mx-auto flex w-full max-w-[816px] flex-col gap-5 rounded-xl border bg-card p-4 md:rounded-lg md:p-10 md:shadow-md", className)}
    >
      {watermark && (
        <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
          <Latin className="-rotate-30 text-6xl font-semibold whitespace-nowrap text-foreground opacity-5">{r.order_no}</Latin>
        </span>
      )}
      <header className="flex items-center gap-3 border-b pb-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon name="glass" size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-lg font-semibold text-foreground">{m.lab}</h2>
          <p className="text-xs text-muted-foreground">
            <bdi>{m.line}</bdi>
          </p>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-3 print:grid-cols-3">
        {m.info.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-sm font-medium text-foreground">
              <bdi>{v}</bdi>
            </dd>
          </div>
        ))}
      </dl>

      {r.tests.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{m.empty}</p>
      ) : (
        r.tests.map((x) => (
          <section key={x.code} className="flex flex-col">
            <h3 className="pb-2 text-sm font-medium text-foreground">{nameOf(x)}</h3>
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col />
                <col className="w-14 md:w-[76px] print:w-[76px]" />
                <col className="hidden w-[76px] md:table-column print:table-column" />
                <col className="w-16 md:w-20 print:w-20" />
              </colgroup>
              <thead className="sr-only">
                <tr>
                  <th>{t("col.test")}</th>
                  <th>{t("col.result")}</th>
                  <th>{t("col.unit")}</th>
                  <th>{t("col.range")}</th>
                </tr>
              </thead>
              <tbody>
                {x.results.map((v) => (
                  <tr key={v.key} className="border-b">
                    <td className="py-2 pe-3 text-foreground">{nameOf(v)}</td>
                    <td className={cn("py-2", v.flag ? cn("font-medium", FLAG_TEXT[v.flag]) : "text-foreground")}>
                      <Latin>{`${numText(v.value, v.decimals)}${v.flag ? ` ${v.flag}` : ""}`}</Latin>
                    </td>
                    <td className="hidden py-2 text-xs text-muted-foreground md:table-cell print:table-cell">
                      <Latin>{v.unit}</Latin>
                    </td>
                    <td className="py-2 text-xs text-muted-foreground">
                      <Latin>{rangeText(v)}</Latin>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))
      )}

      {m.comment && (
        <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
          <span className="text-xs font-medium text-foreground">{t("comment")}</span>
          <span className="text-xs text-muted-foreground">
            <bdi>{m.comment}</bdi>
          </span>
        </div>
      )}

      {!r.withheld && (
        <footer className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{t("validatedBy")}</span>
          <span className="text-sm font-medium text-foreground">{m.validatedBy ?? t("notValidated")}</span>
        </footer>
      )}
    </article>
  )
}

/** The copies of one send, each language on its own page, drawn for the printer only. Opens the print window once. */
function PrintCopies({ job, onDone }: { job: PrintJob; onDone: () => void }) {
  const done = React.useEffectEvent(onDone)
  React.useEffect(() => {
    const finish = () => done()
    window.addEventListener("afterprint", finish)
    const id = window.setTimeout(() => window.print(), 100)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener("afterprint", finish)
    }
  }, [])
  const langs: Lang[] = job.language === "both" ? ["ar", "en"] : [job.language]
  return createPortal(
    <div data-lab-report="" className="hidden print:block">
      {Array.from({ length: job.copies }, (_, i) => i).flatMap((copy) =>
        langs.map((lang) => (
          <NextIntlClientProvider key={`${copy}-${lang}`} locale={lang} messages={job.messages[lang]} timeZone="Asia/Riyadh">
            <div lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className="break-after-page last:break-after-auto">
              <PaperLive report={job.report} watermark className="max-w-none border-0 p-0 shadow-none" />
            </div>
          </NextIntlClientProvider>
        ))
      )}
    </div>,
    document.body
  )
}

/** Download PDF: the server records it first and gives the report, which is drawn into an A4 PDF here. Nothing is handed out unrecorded. */
function useDownload(no: string) {
  const t = useTranslations("labs.report")
  const { ar } = useLabText()
  const nameOf = useName()
  const textOf = useReportText()
  const [busy, setBusy] = React.useState(false)
  const run = async () => {
    if (busy) return
    setBusy(true)
    const name = `${no}-report.pdf`
    try {
      const { data: r } = await downloadLabReport(no)
      const m = textOf(r)
      const blocks: PdfBlock[] = [
        { kind: "brand", title: m.lab, subtitle: m.line },
        { kind: "kv", rows: m.info },
        ...r.tests.flatMap((x): PdfBlock[] => [
          { kind: "title", text: nameOf(x) },
          {
            kind: "table",
            head: [t("col.test"), t("col.result"), t("col.unit"), t("col.range")],
            rows: x.results.map((v) => [nameOf(v), `${numText(v.value, v.decimals)}${v.flag ? ` ${v.flag}` : ""}`, v.unit ?? "", rangeText(v)]),
            weights: [3, 1.2, 1.2, 1.4],
          },
        ]),
        ...(r.tests.length ? [] : [{ kind: "note", text: m.empty } as PdfBlock]),
        ...(m.comment ? [{ kind: "note", text: `${t("comment")}: ${m.comment.replace(/[\u2066\u2069]/g, "")}` } as PdfBlock] : []),
        { kind: "meta", text: `${t("validatedBy")}: ${m.validatedBy ?? t("notValidated")}` },
      ]
      saveBlob(await pdfDocument(blocks, { dir: ar ? "rtl" : "ltr", title: name }), name)
      toast.success(t("pdf"), { description: name })
    } catch {
      toast.error(t("pdfFailed"), { description: t("pdfFailedText"), retry: () => void run() })
    } finally {
      setBusy(false)
    }
  }
  return { run: () => void run(), busy }
}

/** Lab order page · Report on the real API: Download PDF and Send results for who holds the right, the header, then the report paper. */
export function ReportLive({ order: o, onSent, children }: { order: ApiOrderPage; onSent: () => void; children: (body: React.ReactNode, actions: React.ReactNode) => React.ReactNode }) {
  const t = useTranslations("labs.report")
  const tw = useTranslations("labs.worklist")
  const tc = useTranslations("common.actions")
  const mayDownload = useHolds("lab.reports.download")
  const maySend = useHolds("lab.reports.send")
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<{ key: string; report: ApiLabReport | null } | null>(null)
  const [sending, setSending] = React.useState(false)
  const [job, setJob] = React.useState<PrintJob | null>(null)
  const download = useDownload(o.no)

  const key = `${o.no}|${attempt}`
  React.useEffect(() => {
    const ctl = new AbortController()
    getLabReport(o.no, ctl.signal).then(
      (res) => setData({ key, report: res.data }),
      () => {
        if (!ctl.signal.aborted) setData({ key, report: null })
      }
    )
    return () => ctl.abort()
  }, [o.no, key])
  const loaded = data?.key === key ? data : null
  const report = loaded?.report ?? null

  const actions = report && (
    <>
      {mayDownload && !report.withheld && (
        <Button variant="outline" onClick={download.run} disabled={download.busy}>
          <Icon name="document-download" size={24} />
          {t("download")}
        </Button>
      )}
      {maySend && report.reach && (
        <Button onClick={() => setSending(true)}>
          <Icon name="send-2" size={24} />
          {t("send")}
        </Button>
      )}
    </>
  )

  const body = (
    <>
      <HeaderLive order={o} />
      {report ? (
        <PaperLive report={report} onScreen={!job} />
      ) : loaded ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="glass"
            title={tw("loadFailed")}
            description={tw("loadFailedText")}
            className="py-16"
            actions={
              <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
                {tc("tryAgain")}
              </Button>
            }
          />
        </div>
      ) : (
        <div aria-busy>
          <SkeletonCard />
        </div>
      )}
      {sending && report?.reach && (
        <SendLive
          order={o}
          reach={report.reach}
          released={report.released > 0}
          onClose={() => setSending(false)}
          onStale={() => {
            setSending(false)
            setAttempt((n) => n + 1)
          }}
          onSent={(next) => {
            setSending(false)
            setData({ key, report: next.report })
            setJob(next)
            onSent()
          }}
        />
      )}
      {job && <PrintCopies job={job} onDone={() => setJob(null)} />}
    </>
  )
  return children(body, actions)
}
