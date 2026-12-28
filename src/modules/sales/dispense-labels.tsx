"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import type { ApiRxLabels } from "@/lib/api"
import { Latin } from "./parts"

/** The medicine labels on paper, one a page, in the patient's language and not the user's. It opens the browser's print once and shows on paper only. */
export function DispenseLabels({ sheet, onDone }: { sheet: ApiRxLabels; onDone: () => void }) {
  const done = React.useEffectEvent(onDone)

  React.useEffect(() => {
    const html = document.documentElement
    const clear = () => {
      html.removeAttribute("data-printing")
      done()
    }
    window.addEventListener("afterprint", clear, { once: true })
    const timer = window.setTimeout(() => {
      html.setAttribute("data-printing", "")
      window.print()
    }, 100)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("afterprint", clear)
      html.removeAttribute("data-printing")
    }
  }, [])

  const day = (iso: string) => <Latin>{iso.slice(0, 10).split("-").reverse().join("/")}</Latin>
  const { texts } = sheet
  return createPortal(
    <div data-print-area="copy" lang={sheet.language} dir={sheet.language === "ar" ? "rtl" : "ltr"} className="hidden w-80 bg-white text-xs text-black print:block">
      {sheet.labels.map((l, i) => (
        <section key={i} className="flex break-after-page break-inside-avoid flex-col gap-1 p-4 last:break-after-auto">
          <p className="text-base font-semibold">
            <bdi>{l.patient}</bdi>
          </p>
          <p className="text-sm font-semibold">
            <bdi>{l.medicine}</bdi>
          </p>
          <p className="text-sm">
            <bdi>{l.dose}</bdi> · {l.frequency} · {l.days}
          </p>
          {l.instructions && (
            <p className="text-sm">
              <bdi>{l.instructions}</bdi>
            </p>
          )}
          <p className="border-t pt-1">
            {texts.batch} <Latin>{l.batch_no}</Latin> · {texts.expiry} {day(l.expires_on)} · {texts.qty} {l.qty}
          </p>
          <p>
            {texts.date} {day(sheet.date)} · <bdi>{sheet.branch}</bdi>
          </p>
        </section>
      ))}
    </div>,
    document.body
  )
}
