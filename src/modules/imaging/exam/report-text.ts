"use client"

import { useTranslations } from "next-intl"

import type { ApiImagingPaper, ApiImagingPaperExam, ApiImagingPaperSection } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { ltrRun } from "../parts"
import { useImgText } from "../text"
import { useApiName } from "./header-live"

/** The day of a moment in Riyadh (UTC+3 all year). */
const riyadhDay = (at: string) => new Date(new Date(at).getTime() + 3 * 3_600_000).toISOString().slice(0, 10)

/** The part of the paper that may be downloaded, printed or sent: the signed exams (D383). */
export function signedPaper(r: ApiImagingPaper): ApiImagingPaper {
  const exams = r.exams.filter((e) => e.signed)
  return { ...r, exams, final: exams.length > 0, calls: r.calls.filter((c) => exams.some((e) => e.exam_no === c.exam_no)) }
}

/** Everything the paper says in the language of the page, for the screen, the printer and the PDF alike. Findings stay as they were typed. */
export function usePaperText() {
  const t = useTranslations("imaging.report")
  const te = useTranslations("imaging.exam")
  const tf = useTranslations("imaging.flag")
  const { age, ar } = useImgText()
  const dates = useDates()
  const name = useApiName()
  const moment = (at: string) => `${dates.doc(riyadhDay(at))} · ${riyadhTime(at)}`
  const line = (s: ApiImagingPaperSection) => [name(s), s.unit ? ltrRun(`${s.finding || "—"} ${s.unit}`) : s.finding || "—", s.place].filter(Boolean).join(" · ")
  /** The sections of an exam under their sub-headings, or under the name of the exam. */
  const groupsOf = (e: ApiImagingPaperExam) => {
    const out: { title: string; rows: { key: string; text: string; flag: ApiImagingPaperSection["flag"]; flagText: string }[] }[] = []
    for (const s of e.sections) {
      const title = name({ name_en: s.group_en, name_ar: s.group_ar }) || name(e)
      const row = { key: s.key, text: line(s), flag: s.flag, flagText: s.flag === "normal" ? "" : tf(s.flag) }
      const g = out.find((x) => x.title === title)
      if (g) g.rows.push(row)
      else out.push({ title, rows: [row] })
    }
    return out
  }

  return (r: ApiImagingPaper) => {
    const { order: o, letterhead: l } = r
    const last = r.exams.map((e) => e.at).filter((at): at is string => !!at).sort().at(-1)
    const signers = r.signers.map((s) => [name(s), (ar ? s.title_ar || s.title_en : s.title_en || s.title_ar)?.toLowerCase()].filter(Boolean).join(" · "))
    const calls = r.calls.map((c) => t("callLine", { doctor: c.doctor ? name(c.doctor) : "—", time: riyadhTime(c.at) }))
    const info: [string, string][] = [
      [t("patient"), name(o.patient)],
      [t("mrn"), ltrRun(o.patient.mrn)],
      [t("ageSex"), `${o.patient.age_months === null ? "—" : age({ ageMonths: o.patient.age_months })} · ${te(`sex.${o.patient.sex}`)}`],
      [t("orderedBy"), o.doctor ? name(o.doctor) : "—"],
      [t("checkedIn"), o.steps.checked_in ? moment(o.steps.checked_in) : "—"],
      [t("report"), t(r.final ? "final" : "preliminary", { no: ltrRun(o.no) })],
    ]
    return {
      clinic: (ar ? l.name_ar : l.name_en) || l.name_en,
      place: [ar ? l.branch_ar || l.branch_en : l.branch_en || l.branch_ar, (ar ? l.address_ar || l.address_en : l.address_en || l.address_ar) || (ar ? l.city_ar : l.city_en), l.phone && ltrRun(l.phone)]
        .filter(Boolean)
        .join(" · "),
      licences: [l.moh && `${t("moh")} ${ltrRun(l.moh)}`, l.cr && `${t("cr")} ${ltrRun(l.cr)}`].filter(Boolean).join(" · "),
      date: last ? t("date", { date: dates.doc(riyadhDay(last)) }) : null,
      info,
      exams: r.exams.map((e) => ({
        no: e.exam_no,
        name: name(e),
        groups: groupsOf(e),
        addenda: e.addenda.map((a) => ({ id: a.id, title: te("addendum.line", { name: a.signed_by ? name(a.signed_by) : "—", time: moment(a.signed_at) }), reason: a.reason, text: a.text })),
        pdf: e.pdf,
        seen: e.pdf?.seen_at ? t("partnerSeenBy", { name: e.pdf.seen_by ? name(e.pdf.seen_by) : "—", time: moment(e.pdf.seen_at) }) : null,
      })),
      impression: [...r.exams.map((e) => e.impression).filter(Boolean), ...calls, ...(r.note ? [r.note] : [])].join(" "),
      // The PDF of a partner centre carries its own signature: with nothing signed here the line says nothing about one.
      signedBy: signers.length ? signers.join(ar ? "، " : ", ") : r.final ? null : t("notSigned"),
    }
  }
}
