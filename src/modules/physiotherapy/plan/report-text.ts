"use client"

import { useTranslations } from "next-intl"

import type { ApiPhysioPlanFrame, ApiPhysioReport, ApiPhysioReportPage, ApiPhysioReportRow } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { ltrRun } from "../parts"
import { usePtText } from "../text"
import { riyadhDay, useApiName } from "./frame-live"

/** Areas that name a part of the body, so the first group can say "Shoulder range of motion". */
const BODY = ["knee", "back_neck", "shoulder", "hip", "ankle"]

/** Everything the paper says in the language of the page, for the screen, the printer and the PDF alike. What a person typed stays as it was typed. */
export function useReportText() {
  const t = useTranslations("physiotherapy.report")
  const tx = useTranslations("physiotherapy.plan.sex")
  const tt = useTranslations("physiotherapy.trend")
  const tg = useTranslations("physiotherapy.groupLong")
  const tm = useTranslations("physiotherapy.plan.measures")
  const ta = useTranslations("physiotherapy.area")
  const ts = useTranslations("physiotherapy.measure")
  const tr = useTranslations("records.addendum.reasons")
  const { ar, age } = usePtText()
  const dates = useDates()
  const name = useApiName()

  // A sign stays with the number; a word unit follows it in the line's own direction.
  const withUnit = (r: ApiPhysioReportRow, v: number) => {
    const u = r.unit ?? ""
    if (u === "°" || u === "%" || u.startsWith("/")) return ltrRun(`${v}${u}`)
    if (u === "0–10") return ltrRun(`${v}/10`)
    return u && u !== "—" ? `${ltrRun(String(v))} ${u}` : ltrRun(String(v))
  }
  const line = (r: ApiPhysioReportRow) => {
    const label = [name(r), r.side && ts(`sides.${r.side}`)].filter(Boolean).join(" · ")
    const now = withUnit(r, r.now)
    const start = withUnit(r, r.start)
    return r.goal === null ? t("lineText", { name: label, now, start }) : t("line", { name: label, now, start, goal: withUnit(r, r.goal) })
  }

  return (p: ApiPhysioPlanFrame, page: ApiPhysioReportPage, r: ApiPhysioReport) => {
    const { letterhead: l, branch: b } = page
    const area = p.clinical?.area ?? ""
    const titles = { rom: BODY.includes(area) ? tm("romOf", { area: ta(area as "knee") }) : tm("rom"), strength: tg("strength"), function: tg("function") }
    const info: [string, string][] = [
      [t("patient"), name(p.patient)],
      [t("mrn"), ltrRun(p.patient.mrn)],
      [t("ageSex"), `${p.patient.age_months === null ? "—" : age({ ageMonths: p.patient.age_months })} · ${tx(p.patient.sex)}`],
      [t("referredBy"), p.doctor ? name(p.doctor) : "—"],
      [t("assessed"), r.assessed_at ? dates.doc(riyadhDay(r.assessed_at)) : "—"],
      [t("report"), t("reportNo", { no: ltrRun(p.no), n: r.session, of: r.of })],
    ]
    return {
      clinic: (ar ? l.name_ar : l.name_en) || l.name_en,
      place: b
        ? [ar ? b.name_ar || b.name_en : b.name_en || b.name_ar, (ar ? b.address_ar || b.address_en : b.address_en || b.address_ar) || b.city, b.phone && ltrRun(b.phone)].filter(Boolean).join(" · ")
        : "",
      licences: [l.moh && `${t("moh")} ${ltrRun(l.moh)}`, l.cr && `${t("cr")} ${ltrRun(l.cr)}`].filter(Boolean).join(" · "),
      info,
      groups: r.groups.map((g) => ({
        key: g.group,
        title: titles[g.group],
        rows: g.rows.map((x, i) => ({ key: `${i}-${x.name_en}-${x.side}`, text: line(x), trend: x.trend, trendText: x.trend && x.trend !== "on" ? tt(x.trend) : "" })),
      })),
      request: r.more_sessions === null ? null : [`${t("moreSessions")}: ${r.more_sessions}`, r.per_week !== null && `${t("perWeek")}: ${r.per_week}`].filter(Boolean).join(" · "),
      signedBy: r.signed_at ? [r.signed_by && name(r.signed_by), t("seniorTitle"), dates.doc(riyadhDay(r.signed_at))].filter(Boolean).join(" · ") : null,
      addenda: r.addenda.map((a) => ({
        id: a.id,
        title: [t("addendumLine"), a.signed_by && name(a.signed_by), dates.doc(riyadhDay(a.signed_at))].filter(Boolean).join(" · "),
        reason: tr(a.reason),
        text: a.text,
      })),
    }
  }
}
