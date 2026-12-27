"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import type { ApiImagingPrepPage } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { Barcode } from "@/components/ds/barcode"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { Latin } from "../../parts"
import { useImgText } from "../../text"
import { useApiName } from "../header-live"
import { usePrepText } from "../prep-text"

/** The prep sheet on paper: exams with their preparation, the safety checks and room for signatures. It opens the browser's print window once and goes away. */
export function PrepSheet({ page, onDone }: { page: ApiImagingPrepPage; onDone: () => void }) {
  const t = useTranslations("imaging.prep")
  const te = useTranslations("imaging.exam")
  const ts = useTranslations("imaging.start")
  const tn = useTranslations("imaging.newOrder")
  const tc = useTranslations("imaging.call")
  const name = useApiName()
  const text = usePrepText(page)
  const { age } = useImgText()
  const dates = useDates()
  const { order: o, prep } = page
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
  const years = o.patient.age_months === null ? "—" : age({ ageMonths: o.patient.age_months })
  const cell = "border-b px-1.5 py-1.5 text-start align-top"
  const mri = prep.exams.some((e) => e.needs_safety_form)

  return createPortal(
    <div data-imaging-list className="hidden bg-white text-xs text-black print:block">
      <h1 className="text-base font-semibold">{name(o.patient)}</h1>
      <p>
        <bdi>
          {years} · {te(`sex.${o.patient.sex}`)} · <Latin>{o.patient.mrn}</Latin>
        </bdi>
      </p>
      <p className="pb-3">
        <bdi>
          <Latin>{o.no}</Latin>
          {o.doctor && ` · ${name(o.doctor)}`}
          {o.ordered_at && ` · ${dates.short(new Date(o.ordered_at))} ${riyadhTime(o.ordered_at)}`}
        </bdi>
      </p>
      {page.exams.map((e) => {
        const x = prep.exams.find((p) => p.exam_no === e.exam_no)
        const how = x ? name({ name_en: x.prep_en, name_ar: x.prep_ar }) : ""
        return (
          <section key={e.exam_no} className="flex break-inside-avoid items-start justify-between gap-4 border-b py-2">
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold">{name(e)}</h2>
              <p>{e.contrast ? t("contrast") : t("plain")}</p>
              {how && (
                <p>
                  <bdi>
                    {tn("prep")}: {how}
                  </bdi>
                </p>
              )}
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <Barcode value={e.exam_no} height={32} label={e.exam_no} />
              <Latin>{e.exam_no}</Latin>
            </div>
          </section>
        )
      })}
      <h2 className="pt-4 pb-1 text-sm font-semibold">{t("safety")}</h2>
      {mri && <p className="pb-1">{ts("metalMri")}</p>}
      <table className="w-full border-collapse">
        <tbody>
          {prep.checks.flatMap((c) =>
            c.answers.map((a, i) => (
              <tr key={`${c.kind}-${i}`} className="break-inside-avoid">
                <td className={`${cell} w-1/4 font-medium`}>{i === 0 ? text.label[c.kind] : null}</td>
                <td className={cell}>
                  <bdi>{[text.about(c.answers, a), text.value(c.kind, a), text.who(a)].filter(Boolean).join(" · ")}</bdi>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      <div className="grid break-inside-avoid grid-cols-2 gap-10 pt-16">
        {[tc("patient"), ts("tech")].map((who) => (
          <p key={who} className="border-t border-black pt-1">
            {who}
          </p>
        ))}
      </div>
    </div>,
    document.body
  )
}
