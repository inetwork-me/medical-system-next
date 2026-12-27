"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { ApiError, downloadImagingPaper, fetchImagingPartnerPdf, markImagingPartnerPdfSeen, type ApiImagingPaper, type ApiImagingPartnerExam } from "@/lib/api"
import { cn } from "@/lib/utils"
import { saveBlob } from "@/lib/export/files"
import type { PdfBlock } from "@/lib/export/pdf"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { NoAccessCard } from "@/components/shell/permissions"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useHolds } from "@/modules/labs/worklist-source"
import { IMAGING_HREF } from "../href"
import { FLAG_TEXT, Latin } from "../parts"
import { useImgText } from "../text"
import { ExamHeaderLive, useApiName } from "./header-live"
import { useImagingPaper } from "./images-source"
import { LivePage, LiveProblem, LiveSkeleton, MobileBarLive } from "./live-frame"
import type { PaperJob } from "./live/send-report"
import { usePaperText } from "./report-text"

const SendReportLive = dynamic(() => import("./live/send-report").then((m) => m.SendReportLive), { ssr: false })
const PaperCopies = dynamic(() => import("./live/paper-copies").then((m) => m.PaperCopies), { ssr: false })
const PartnerUpload = dynamic(() => import("./live/partner-upload").then((m) => m.PartnerUpload), { ssr: false })

/**
 * Exam page · Printed report on the real API (`/imaging/exam/report?no=…`): one read gives the header and the paper. The server gives the unsigned exams only
 * to who may read them; the paper then says it is preliminary and does not leave the screen (D383). The QR code and the check code are not shown (D29).
 */
export function ExamReportLive() {
  const te = useTranslations("imaging.exam")
  const tw = useTranslations("imaging.write")
  const tn = useTranslations("shell.nav")
  const no = useSearchParams().get("no") ?? ""
  const all = useHolds("imaging.view")
  const own = useHolds("imaging.view.own")
  const allowed = all || own
  const { page, problem, retry, reload } = useImagingPaper(no, allowed)
  const name = useApiName()
  const title = <PageTitle title={page ? te("title", { no: page.order.no, name: name(page.order.patient) }) : no || te("mobileTitle")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} back={IMAGING_HREF} />

  if (!allowed || problem === "forbidden") {
    return (
      <>
        {title}
        <PageContainer>
          <NoAccessCard module="imaging" />
        </PageContainer>
      </>
    )
  }
  if (problem) {
    return (
      <>
        {title}
        <LiveProblem missing={problem === "missing"} failedTitle={tw("loadFailed")} onRetry={retry} />
      </>
    )
  }
  return (
    <>
      {title}
      <MobileBarLive no={no} />
      {page ? <ReportBody key={page.order.no} page={page} reload={reload} /> : <LiveSkeleton no={no} active="report" />}
    </>
  )
}

function ReportBody({ page, reload }: { page: ApiImagingPaper; reload: () => Promise<ApiImagingPaper | null> }) {
  const t = useTranslations("imaging.report")
  const { order: o, can } = page
  const [sending, setSending] = React.useState(false)
  const [upload, setUpload] = React.useState<ApiImagingPartnerExam | null>(null)
  const [job, setJob] = React.useState<PaperJob | null>(null)
  const download = useDownload(o.no)
  const open = useOpenPdf(reload)
  const stale = () => {
    setSending(false)
    setUpload(null)
    void reload()
  }
  const downloadButton = (
    <Button variant="outline" onClick={download.run} disabled={!can.download || download.busy}>
      <Icon name="document-download" size={24} />
      {t("download")}
    </Button>
  )

  return (
    <LivePage
      no={o.no}
      active="report"
      actions={
        <>
          {can.download ? (
            downloadButton
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0} className="inline-flex cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  {downloadButton}
                </span>
              </TooltipTrigger>
              <TooltipContent>{t("notSignedPdf")}</TooltipContent>
            </Tooltip>
          )}
          {can.send && (
            <Button onClick={() => setSending(true)}>
              <Icon name="send-2" size={24} />
              {t("send")}
            </Button>
          )}
        </>
      }
    >
      <ExamHeaderLive order={o} criticals={page.criticals} progress={o.progress} />
      {page.partner.length > 0 && <PartnerExams page={page} onUpload={setUpload} onChanged={stale} />}
      <Paper report={page} onOpenPdf={open} className={page.final ? undefined : "print:hidden"} />

      {sending && (
        <SendReportLive
          report={page}
          onClose={() => setSending(false)}
          onStale={stale}
          onSent={async (sent) => {
            setSending(false)
            // What is printed is what is signed now. The send is recorded: when this read fails, the signed exams on the screen are printed.
            setJob({ ...sent, report: (await reload()) ?? page })
          }}
        />
      )}
      {upload && <PartnerUpload exam={upload} onClose={() => setUpload(null)} onSaved={stale} />}
      {job && <PaperCopies job={job} onDone={() => setJob(null)} />}
    </LivePage>
  )
}

/** The exams a partner centre made: its PDF comes in here, and a radiologist says it was seen (D384). */
function PartnerExams({ page, onUpload, onChanged }: { page: ApiImagingPaper; onUpload: (e: ApiImagingPartnerExam) => void; onChanged: () => void }) {
  const t = useTranslations("imaging.report")
  const ts = useTranslations("imaging.start")
  const tw = useTranslations("imaging.write")
  const tg = useTranslations("imaging.sign")
  const name = useApiName()
  const [busy, setBusy] = React.useState(false)

  const seen = async (e: ApiImagingPartnerExam, version: number) => {
    if (busy) return
    setBusy(true)
    try {
      await markImagingPartnerPdfSeen(e.exam_no, version)
      toast.success(t("partnerSeenToast"), { description: <bdi>{name(e)}</bdi> })
      onChanged()
    } catch (err) {
      const code = err instanceof ApiError ? err.refused?.code : undefined
      if (code === "critical_not_called") toast.warning(tg("blocked", { n: 1 }))
      else if (code || (err instanceof ApiError && err.status === 404)) {
        toast.warning(ts("changed"))
        onChanged()
      } else toast.error(tw("loadFailed"), { description: tw("loadFailedText"), retry: () => void seen(e, version) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <ul className="flex flex-col rounded-xl border bg-card">
      {page.partner.map((e) => {
        const pdf = page.exams.find((x) => x.exam_no === e.exam_no)?.pdf
        return (
          <li key={e.exam_no} className="flex flex-wrap items-center gap-3 border-b p-4 last:border-b-0">
            <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
              <bdi>{name(e)}</bdi>
            </span>
            {e.upload && (
              <Button variant="outline" size="sm" onClick={() => onUpload(e)}>
                <Icon name="document-upload" size={18} />
                {t("partnerUpload")}
              </Button>
            )}
            {e.seen && pdf && (
              <Button size="sm" disabled={busy} onClick={() => void seen(e, pdf.version)}>
                <Icon name="tick-circle" size={18} />
                {t("partnerSeen")}
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** The paper: A4 width on a computer, a card on a phone. Without `onOpenPdf` it is a printed copy. */
export function Paper({ report, onOpenPdf, className }: { report: ApiImagingPaper; onOpenPdf?: (examNo: string) => void; className?: string }) {
  const t = useTranslations("imaging.report")
  const m = usePaperText()(report)
  return (
    <article className={cn("@container/rp mx-auto flex w-full max-w-[816px] flex-col gap-5 rounded-xl border bg-card p-4 md:rounded-lg md:p-10 md:shadow-md", className)}>
      <header className="flex items-center gap-3 border-b pb-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon name="scan" size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-lg font-semibold text-foreground">{m.clinic}</h2>
          {[m.place, m.licences, m.date].filter(Boolean).map((text) => (
            <p key={text} className="text-xs text-muted-foreground">
              <bdi>{text}</bdi>
            </p>
          ))}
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

      {m.exams.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t("nothing")}</p>}
      {m.exams.map((e) => (
        <React.Fragment key={e.no}>
          {e.groups.map((g) => (
            <section key={g.title} className="flex flex-col">
              <h3 className="pb-2 text-sm font-medium text-foreground">{g.title}</h3>
              <ul className="flex flex-col">
                {g.rows.map((r) => (
                  <li key={r.key} className="flex break-inside-avoid items-baseline gap-3 border-b py-2 text-sm">
                    <span className="min-w-0 flex-1 whitespace-pre-line text-foreground">
                      <bdi>{r.text}</bdi>
                    </span>
                    {r.flagText && <span className={cn("shrink-0 text-xs font-medium", FLAG_TEXT[r.flag])}>{r.flagText}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {e.pdf && (
            <section className="flex flex-col">
              <h3 className="pb-2 text-sm font-medium text-foreground">{e.name}</h3>
              <p className="flex flex-wrap items-baseline gap-x-3 border-b py-2 text-sm">
                <span className="text-muted-foreground">{t("pdf")}</span>
                {onOpenPdf ? (
                  <button type="button" onClick={() => onOpenPdf(e.no)} className="min-w-0 rounded-sm text-start font-medium break-all text-primary outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <bdi>{e.pdf.name ?? e.no}</bdi>
                  </button>
                ) : (
                  <Latin>{e.pdf.name ?? e.no}</Latin>
                )}
              </p>
              {e.seen && (
                <p className="pt-2 text-xs text-muted-foreground">
                  <bdi>{e.seen}</bdi>
                </p>
              )}
            </section>
          )}
          {e.addenda.map((a) => (
            <section key={a.id} className="flex break-inside-avoid flex-col gap-1 text-sm">
              <h4 className="text-xs font-medium text-foreground">
                <bdi>{a.title}</bdi>
              </h4>
              <p dir="auto" className="text-xs whitespace-pre-line text-muted-foreground">
                {a.reason}
              </p>
              <p dir="auto" className="whitespace-pre-line text-foreground">
                {a.text}
              </p>
            </section>
          ))}
        </React.Fragment>
      ))}

      {m.impression && (
        <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
          <span className="text-xs font-medium text-foreground">{t("impression")}</span>
          <span className="text-sm whitespace-pre-line text-foreground">
            <bdi>{m.impression}</bdi>
          </span>
        </div>
      )}

      {m.signedBy && (
        <footer className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{t("signedBy")}</span>
          <span className="text-sm font-medium text-foreground">{m.signedBy}</span>
        </footer>
      )}
    </article>
  )
}

/** Download PDF: the server records it and gives the signed paper, which is drawn into an A4 PDF here. The PDF code loads on the first press. */
function useDownload(no: string) {
  const t = useTranslations("imaging.report")
  const { ar } = useImgText()
  const textOf = usePaperText()
  const [busy, setBusy] = React.useState(false)
  // Marks that only keep a run of Latin text together on the screen.
  const strip = (s: string) => s.replace(/[\u2066\u2069]/g, "")
  const run = async () => {
    if (busy) return
    setBusy(true)
    const file = `${no}-report.pdf`
    try {
      const { pdfDocument } = await import("@/lib/export/pdf")
      const { data } = await downloadImagingPaper(no, ar ? "ar" : "en")
      const m = textOf(data)
      const blocks: PdfBlock[] = [
        { kind: "brand", title: m.clinic, subtitle: strip(m.place) },
        ...[m.licences, m.date].filter((x): x is string => !!x).map((text): PdfBlock => ({ kind: "meta", text: strip(text) })),
        { kind: "kv", rows: m.info.map(([k, v]): [string, string] => [k, strip(v)]) },
        ...m.exams.flatMap((e): PdfBlock[] => [
          ...e.groups.flatMap((g): PdfBlock[] => [
            { kind: "title", text: g.title },
            { kind: "table", head: [t("col.finding"), t("col.flag")], rows: g.rows.map((r) => [strip(r.text), r.flagText]), weights: [4, 1] },
          ]),
          ...(e.pdf ? [{ kind: "title", text: e.name } as PdfBlock, { kind: "note", text: [`${t("pdf")}: ${e.pdf.name ?? e.no}`, e.seen && strip(e.seen)].filter(Boolean).join(" · ") } as PdfBlock] : []),
          ...e.addenda.flatMap((a): PdfBlock[] => [
            { kind: "meta", text: strip(a.title) },
            { kind: "note", text: `${a.reason}: ${a.text}` },
          ]),
        ]),
        ...(m.impression ? [{ kind: "note", text: `${t("impression")}: ${strip(m.impression)}` } as PdfBlock] : []),
        ...(m.signedBy ? [{ kind: "meta", text: `${t("signedBy")}: ${m.signedBy}` } as PdfBlock] : []),
      ]
      saveBlob(await pdfDocument(blocks, { dir: ar ? "rtl" : "ltr", title: file }), file)
      toast.success(t("pdf"), { description: file })
    } catch {
      toast.error(t("pdfFailed"), { description: t("pdfFailedText"), retry: () => void run() })
    } finally {
      setBusy(false)
    }
  }
  return { run: () => void run(), busy }
}

/** Opens a partner's PDF in a new tab. Its link ends after some minutes: the paper is read again for a fresh one. */
function useOpenPdf(reload: () => Promise<ApiImagingPaper | null>) {
  const tw = useTranslations("imaging.write")
  const run = async (examNo: string) => {
    // The tab is opened with the press, or the browser blocks it.
    const tab = window.open("", "_blank")
    if (tab) tab.opener = null
    try {
      const pdf = (await reload())?.exams.find((e) => e.exam_no === examNo)?.pdf
      if (!pdf) throw new Error("no pdf")
      const url = URL.createObjectURL(new Blob([await fetchImagingPartnerPdf(pdf)], { type: "application/pdf" }))
      if (tab) tab.location.href = url
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      tab?.close()
      toast.error(tw("loadFailed"), { description: tw("loadFailedText"), retry: () => void run(examNo) })
    }
  }
  return (examNo: string) => void run(examNo)
}
