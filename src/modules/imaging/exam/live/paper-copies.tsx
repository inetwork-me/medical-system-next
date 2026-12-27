"use client"

import * as React from "react"
import { NextIntlClientProvider } from "next-intl"
import { createPortal } from "react-dom"

import { Paper } from "../report-live"
import { signedPaper } from "../report-text"
import type { PaperJob } from "./send-report"

/** The copies of one send, each language on its own page, for the printer only: opens the browser's print window once and goes away. */
export function PaperCopies({ job, onDone }: { job: PaperJob; onDone: () => void }) {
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
  const report = signedPaper(job.report)
  const langs = job.language === "both" ? (["ar", "en"] as const) : [job.language]
  return createPortal(
    <div data-imaging-list className="hidden bg-white print:block">
      {Array.from({ length: job.copies }, (_, i) => i).flatMap((copy) =>
        langs.map((lang) => (
          <NextIntlClientProvider key={`${copy}-${lang}`} locale={lang} messages={job.messages[lang]} timeZone="Asia/Riyadh">
            <div lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className="break-after-page last:break-after-auto">
              <Paper report={report} className="max-w-none border-0 p-0 shadow-none md:p-0 md:shadow-none" />
            </div>
          </NextIntlClientProvider>
        ))
      )}
    </div>,
    document.body
  )
}
