"use client"

import * as React from "react"
import { NextIntlClientProvider, useTranslations } from "next-intl"
import { createPortal } from "react-dom"

import type { ApiPhysioPlanFrame, ApiPhysioReport, ApiPhysioReportLanguage, ApiPhysioReportPage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { TREND_TEXT } from "../parts"
import { useReportText } from "./report-text"

/**
 * The paper of the progress report: letterhead from Settings, the patient, the measures per group with their trend, Summary and plan, who signed it and
 * the addenda. `editor` takes the place of Summary and plan on a draft.
 */
export function ReportPaper({ plan, page, report: r, editor, className }: { plan: ApiPhysioPlanFrame; page: ApiPhysioReportPage; report: ApiPhysioReport; editor?: React.ReactNode; className?: string }) {
  const t = useTranslations("physiotherapy.report")
  const m = useReportText()(plan, page, r)
  return (
    <article data-pt-report className={cn("@container/rp mx-auto flex w-full max-w-[816px] flex-col gap-5 rounded-xl border bg-card p-4 md:rounded-lg md:p-10 md:shadow-md", className)}>
      <header className="flex items-center gap-3 border-b pb-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon name="activity" size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-lg font-semibold text-foreground">{m.clinic}</h2>
          {[m.place, m.licences].filter(Boolean).map((text) => (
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

      {m.groups.map((g) => (
        <section key={g.key} className="flex flex-col">
          <h3 className="pb-2 text-sm font-medium text-foreground">{g.title}</h3>
          <ul className="flex flex-col">
            {g.rows.map((x) => (
              <li key={x.key} className="flex items-baseline gap-3 border-b py-2.5 text-sm">
                <span className="min-w-0 flex-1 text-foreground">
                  <bdi>{x.text}</bdi>
                </span>
                {x.trend && x.trendText && <span className={cn("w-24 shrink-0 text-xs font-medium", TREND_TEXT[x.trend])}>{x.trendText}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {editor ?? (
        <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
          <span className="text-xs font-medium text-foreground">{t("summary")}</span>
          {[r.summary || "—", m.request, r.note].map(
            (text, i) =>
              text && (
                <span key={i} className="text-xs whitespace-pre-line text-muted-foreground">
                  <bdi>{text}</bdi>
                </span>
              )
          )}
        </div>
      )}

      <footer className="flex min-w-0 flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">{t("signedBy")}</span>
        <span className="text-sm font-medium text-foreground">
          <bdi>{m.signedBy ?? t("notSigned")}</bdi>
        </span>
      </footer>

      {m.addenda.map((a) => (
        <div key={a.id} className="flex flex-col gap-1 rounded-lg bg-muted p-3">
          <span className="text-xs font-medium text-foreground">
            <bdi>{a.title}</bdi>
          </span>
          <span className="text-xs text-muted-foreground">{a.reason}</span>
          <span className="text-xs whitespace-pre-line text-muted-foreground">
            <bdi>{a.text}</bdi>
          </span>
        </div>
      ))}
    </article>
  )
}

type PaperMessages = Record<"ar" | "en", React.ComponentProps<typeof NextIntlClientProvider>["messages"]>
export type ReportCopies = { language: ApiPhysioReportLanguage; copies: number; messages: PaperMessages }

/** The texts of the paper in both languages, for a copy in a language that is not the one of the screen. */
export async function loadPaperMessages(): Promise<PaperMessages> {
  const [ar, en, arRecords, enRecords] = await Promise.all([
    import("../../../../messages/ar/physiotherapy.json"),
    import("../../../../messages/en/physiotherapy.json"),
    import("../../../../messages/ar/records.json"),
    import("../../../../messages/en/records.json"),
  ])
  return { ar: { physiotherapy: ar.default, records: arRecords.default }, en: { physiotherapy: en.default, records: enRecords.default } }
}

/** The copies of one send, each language on its own page, for the printer only: opens the browser's print window once and goes away. */
export function ReportCopiesPrint({ job, plan, page, report, onDone }: { job: ReportCopies; plan: ApiPhysioPlanFrame; page: ApiPhysioReportPage; report: ApiPhysioReport; onDone: () => void }) {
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
  const langs = job.language === "both" ? (["ar", "en"] as const) : [job.language]
  return createPortal(
    <div data-imaging-list className="hidden bg-white print:block">
      {Array.from({ length: job.copies }, (_, i) => i).flatMap((copy) =>
        langs.map((lang) => (
          <NextIntlClientProvider key={`${copy}-${lang}`} locale={lang} messages={job.messages[lang]} timeZone="Asia/Riyadh">
            <div lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className="break-after-page last:break-after-auto">
              <ReportPaper plan={plan} page={page} report={report} className="max-w-none border-0 p-0 shadow-none md:p-0 md:shadow-none" />
            </div>
          </NextIntlClientProvider>
        ))
      )}
    </div>,
    document.body
  )
}
