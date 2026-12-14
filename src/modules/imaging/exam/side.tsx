"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { patientHref } from "@/modules/patients/href"
import { MODALITY, PREVIOUS_IMAGING } from "../data"
import { isActive } from "../machine"
import { ImgCard, KvRow, Latin } from "../parts"
import { useImgText } from "../text"
import type { ImagingOrder } from "../types"

/**
 * Widget / Imaging Exam Side: Clinical details (diagnosis with ICD-10, contrast, medicines, allergies, payer, the
 * doctor's note) and Previous imaging (last 12 months; All → the patient file).
 */
export function ExamSide({ order: o }: { order: ImagingOrder }) {
  const t = useTranslations("imaging.exam.side")
  const { b, doctorName } = useImgText()
  const dates = useDates()
  const history = PREVIOUS_IMAGING[o.patient.mrn] ?? []
  const linked = o.patient.patientId && isModuleEnabled("patients")
  const ex = o.exams.filter(isActive)
  const contrast = ex.some((e) => e.contrast)
  const types = [...new Set(ex.map((e) => b(MODALITY[e.modality].short)))].join(" · ")
  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      <ImgCard title={t("clinical")} text={t("clinicalText")}>
        <dl className="flex flex-col">
          <KvRow label={t("diagnosis")}>
            {o.diagnosis ? b(o.diagnosis) : "—"}
            {o.diagnosisIcd10 && (
              <>
                {" · "}
                <Latin>{o.diagnosisIcd10}</Latin>
              </>
            )}
          </KvRow>
          <KvRow label={t("contrast")}>
            {contrast
              ? o.patient.kidney
                ? <bdi>{t("contrastYes", { date: dates.short(o.patient.kidney.at), egfr: o.patient.kidney.egfr })}</bdi>
                : t("contrastNoTest")
              : t("contrastNo", { types })}
          </KvRow>
          <KvRow label={t("medicines")}>{o.patient.medicines ? b(o.patient.medicines) : "—"}</KvRow>
          <KvRow label={t("allergies")}>{o.patient.allergies ? b(o.patient.allergies) : "—"}</KvRow>
          <KvRow label={t("payer")}>{o.patient.payer ? t("payerApproved", { payer: b(o.patient.payer) }) : t("cash")}</KvRow>
        </dl>
        {o.note && (
          <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
            <span className="text-xs font-medium text-foreground">{doctorName(o.orderedBy)}</span>
            <span className="text-xs text-muted-foreground">{b(o.note)}</span>
          </div>
        )}
      </ImgCard>

      <ImgCard
        title={t("history")}
        text={t("historyText")}
        action={
          linked && (
            <Button variant="outline" size="sm" asChild>
              <Link href={patientHref(o.patient.patientId!)}>
                {t("all")}
                <Icon name="arrow-right-1" size={20} />
              </Link>
            </Button>
          )
        }
      >
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("noHistory")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {history.map((h) => (
              <li key={h.no} className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground tabular-nums">
                  {dates.short(h.date)} · <Latin>{h.no}</Latin>
                </span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{b(h.summary)}</bdi>
                </span>
              </li>
            ))}
          </ul>
        )}
      </ImgCard>
    </div>
  )
}
