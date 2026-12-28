"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import type { ApiPhysioPlanFrame, ApiPhysioProgram } from "@/lib/api"
import { org } from "@/lib/org"
import { riyadhToday } from "@/modules/labs/worklist-source"
import { Latin } from "../parts"
import { useProgramText } from "./program-text"

/**
 * The home program on paper for the patient: the clinic, both dates, each exercise with its Arabic and English name, dose and warning, and the aids and
 * advice. It never prints the diagnosis. It opens the browser's print window once and goes away.
 */
export function ProgramPaper({ plan: p, program, copies, onDone }: { plan: ApiPhysioPlanFrame; program: ApiPhysioProgram; copies: number; onDone: () => void }) {
  const t = useTranslations("physiotherapy.rx")
  const text = useProgramText()
  const dates = useDates()
  const clinic = org()
  const doneRef = React.useRef(onDone)
  React.useEffect(() => {
    doneRef.current = onDone
  })
  React.useEffect(() => {
    const done = () => doneRef.current()
    window.addEventListener("afterprint", done)
    let gone = false
    // The logo first: a picture that is still loading would be missing on the paper.
    const logos = [...document.querySelectorAll<HTMLImageElement>("[data-physio-list] img")].map((i) => i.decode().catch(() => undefined))
    void Promise.all(logos).then(() => window.setTimeout(() => !gone && window.print(), 0))
    return () => {
      gone = true
      window.removeEventListener("afterprint", done)
    }
  }, [])

  return createPortal(
    <div data-physio-list className="hidden bg-white text-sm text-black print:block">
      {Array.from({ length: copies }, (_, copy) => (
        <article key={copy} className={copy > 0 ? "break-before-page" : undefined}>
          <header className="flex items-start justify-between gap-4 border-b border-black pb-3">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- the clinic's own logo, any host, on paper only */}
              {clinic.logo && <img src={clinic.logo} alt="" className="size-12 object-contain" />}
              <div>
                <p className="font-semibold" dir="rtl" lang="ar">
                  {clinic.name.ar}
                </p>
                <p className="font-semibold" dir="ltr" lang="en">
                  {clinic.name.en}
                </p>
              </div>
            </div>
            <p>{dates.doc(riyadhToday())}</p>
          </header>
          <h1 className="pt-4 text-lg font-semibold">{t("program")}</h1>
          <p>
            <bdi>{p.patient.name_ar}</bdi> · <bdi>{p.patient.name_en}</bdi> · <Latin>{p.patient.mrn}</Latin> · <Latin>{p.no}</Latin>
          </p>
          <ol className="pt-3">
            {program.items.map((x) => (
              <li key={x.code} className="break-inside-avoid border-b py-2">
                <p className="font-semibold">
                  <bdi>{x.name_ar}</bdi> · <bdi>{x.name_en}</bdi> · <Latin>{x.code}</Latin>
                </p>
                <p>
                  <bdi>
                    {text.dose(x)} · {text.perDay(x)}
                  </bdi>
                </p>
                {x.pain_warning && (
                  <p className="font-medium">
                    <bdi>{x.pain_warning}</bdi>
                  </p>
                )}
              </li>
            ))}
          </ol>
          {program.aids.length > 0 && (
            <section className="pt-4">
              <h2 className="text-base font-semibold">{t("aids")}</h2>
              <ul>
                {program.aids.map((a) => (
                  <li key={a.id} className="break-inside-avoid py-1">
                    <span className="font-semibold">{t(`kinds.${a.kind}`)}</span>: <bdi>{a.text}</bdi>
                    {a.until && <> · {t("untilDay", { date: dates.doc(a.until) })}</>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      ))}
    </div>,
    document.body
  )
}
