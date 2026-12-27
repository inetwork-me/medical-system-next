"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import type { ApiImagingOrderPage } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { Latin } from "../../parts"
import { useImgText } from "../../text"
import { useApiName } from "../header-live"

/** The signed reports on paper, once per copy: next to the page and hidden on screen, it opens the browser's print window once and goes away. */
export function PrintedReports({ order: page, examNos, copies, onDone }: { order: ApiImagingOrderPage; examNos: string[]; copies: number; onDone: () => void }) {
  const t = useTranslations("imaging.exam")
  const tf = useTranslations("imaging.flag")
  const tw = useTranslations("imaging.write")
  const name = useApiName()
  const { age, ar } = useImgText()
  const dates = useDates()
  const { order: o } = page
  const exams = page.exams.filter((e) => examNos.includes(e.exam_no) && e.report?.state === "signed")
  const doneRef = React.useRef(onDone)
  React.useEffect(() => {
    doneRef.current = onDone
  })
  React.useEffect(() => {
    const done = () => doneRef.current()
    window.addEventListener("afterprint", done)
    const id = window.setTimeout(() => window.print(), 0)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener("afterprint", done)
    }
  }, [])
  const when = (at: string) => `${dates.short(new Date(at))} ${riyadhTime(at)}`
  const years = o.patient.age_months === null ? "—" : age({ ageMonths: o.patient.age_months })
  const cell = "border-b px-1.5 py-1.5 text-start align-top"

  return createPortal(
    <div data-imaging-list className="hidden bg-white text-xs text-black print:block">
      {Array.from({ length: copies }, (_, i) => (
        <article key={i} className="break-after-page last:break-after-auto">
          <h1 className="text-base font-semibold">{name(o.patient)}</h1>
          <p>
            <bdi>
              {years} · {t(`sex.${o.patient.sex}`)} · <Latin>{o.patient.mrn}</Latin>
            </bdi>
          </p>
          <p className="pb-3">
            <bdi>
              <Latin>{o.no}</Latin>
              {o.doctor && ` · ${name(o.doctor)}`}
              {o.clinic && ` · ${name(o.clinic)}`}
            </bdi>
          </p>
          {exams.map((e) => (
            <section key={e.exam_no} className="pb-4">
              <h2 className="pb-1 text-sm font-semibold">
                {name(e)} · <Latin>{e.exam_no}</Latin>
              </h2>
              <table className="w-full border-collapse">
                <tbody>
                  {e.report?.sections.map((s) => (
                    <tr key={s.key} className="break-inside-avoid">
                      <td className={`${cell} w-1/4 font-medium`}>{name(s) || t("findings.finding")}</td>
                      <td dir="auto" className={`${cell} whitespace-pre-line`}>
                        {[s.finding, s.place].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className={`${cell} w-24`}>{tf(s.flag)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {e.report?.impression && (
                <div className="pt-2">
                  <p className="font-semibold">{tw("impression")}</p>
                  <p dir="auto" className="whitespace-pre-line">
                    {e.report.impression}
                  </p>
                </div>
              )}
              {e.report?.addenda.map((a) => (
                <div key={a.id} className="pt-2">
                  <p className="font-semibold">
                    <bdi>{t("addendum.line", { name: a.signed_by ? name(a.signed_by) : "—", time: when(a.signed_at) })}</bdi>
                  </p>
                  <p dir="auto" className="whitespace-pre-line">
                    {a.text}
                  </p>
                </div>
              ))}
              {e.report?.signed_at && (
                <p className="pt-2">
                  <bdi>{[e.report.signed_by ? name(e.report.signed_by) : null, when(e.report.signed_at)].filter(Boolean).join(ar ? "، " : ", ")}</bdi>
                </p>
              )}
            </section>
          ))}
        </article>
      ))}
    </div>,
    document.body
  )
}
