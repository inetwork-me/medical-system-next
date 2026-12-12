"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import type { ApiFrequency, ApiMedication } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { pickName } from "./file-source"
import { useFile } from "./live"
import { usePatientMedical } from "./medical-source"
import { PrescribeDialog } from "./prescribe-live"
import { MiniBars } from "./overview"
import { PCard } from "./side"
import { Table, TRow } from "./tabs"

/**
 * Patients > Patient file > Medical on the real session (PAT-07). The same screen as the sample tab: allergies, diagnoses,
 * medications with a Prescribe button, vitals with the weight chart, and the labs card. Results come from Lab, which is not built
 * yet, so the labs card shows its empty text and the PDF button is switched off and labelled. The Prescribe button shows only to
 * a user who holds records.prescription.create (the API says so in `meta.can_prescribe`; the API checks it again, D2).
 */
const MCOLS = "grid-cols-[minmax(0,1fr)_10.5rem_8rem_7.5rem_5.5rem]"

export const freqKey = (f: ApiFrequency) => (f === "as_needed" ? "asNeeded" : f)

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-muted p-4 text-center text-xs text-muted-foreground">{children}</p>
}

export function LiveMedicalTab() {
  const file = useFile()
  const t = useTranslations("patients.page")
  const tr = useTranslations("patients.ov.rx")
  const na = useTranslations("common.availability")("notAvailable")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const dates = useDates()
  const med = usePatientMedical(String(file.id))
  const [prescribing, setPrescribing] = React.useState(false)
  const pair = "grid gap-4 @min-[45rem]/tab:grid-cols-2 @min-[45rem]/tab:gap-6"

  if (med.status === "loading") {
    return (
      <div className="flex flex-col gap-4 md:gap-6" role="status" aria-busy="true">
        <div className={pair}>
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
        <Skeleton className="h-56 w-full rounded-xl" />
        <div className={pair}>
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      </div>
    )
  }
  if (med.status === "error" || med.status === "forbidden" || !med.data) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">{med.status === "forbidden" ? t("medical.noAccess") : t("medical.loadFailed")}</p>
        {med.status !== "forbidden" && (
          <Button variant="outline" size="sm" onClick={med.reload}>
            {tryAgain}
          </Button>
        )}
      </div>
    )
  }

  const { allergies, diagnoses, medications, vitals } = med.data
  const active = medications.filter((m) => m.status === "active").length
  const vit: [string, string][] = [
    [t("medical.weight"), vitals.weight ? t("medical.kg", { v: vitals.weight }) : "—"],
    [t("medical.height"), vitals.height ? t("medical.cm", { v: vitals.height }) : "—"],
    [t("medical.bmi"), vitals.bmi ? String(vitals.bmi) : "—"],
    [t("medical.spo2"), vitals.spo2 ? `${vitals.spo2}%` : "—"],
  ]
  const hist = vitals.history
  const doseOf = (m: ApiMedication) => `${m.dose} · ${tr(`freq.${freqKey(m.frequency)}`)}`
  const byOf = (m: ApiMedication) => pickName(locale, m.by.name_en ?? "", m.by.name_ar ?? "") || "—"
  const nameOf = (m: ApiMedication) => pickName(locale, m.medicine.name_en, m.medicine.name_ar)

  return (
    <>
      <div className={pair}>
        <PCard title={t("medical.allergies")} description={t("medical.allergiesText")}>
          {allergies.length ? (
            <ul className="flex flex-col gap-2">
              {allergies.map((a) => (
                <li key={a.id} className="flex items-center gap-3 rounded-lg bg-warning-soft p-3 text-warning-soft-foreground">
                  <Icon name="danger" size={20} className="shrink-0" />
                  <span className="min-w-0 text-sm font-medium">{a.name}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t("medical.noAllergies")}</Empty>
          )}
        </PCard>
        <PCard title={t("medical.diagnoses")} description="ICD-10">
          {diagnoses.length ? (
            <ul>
              {diagnoses.map((d) => (
                <li key={d.id} className="flex items-center gap-3 border-b py-2.5 last:border-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">{pickName(locale, d.name_en, d.name_ar)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi dir="ltr">{d.icd10_code}</bdi> · {t("medical.since", { date: dates.short(d.since) })}
                    </span>
                  </div>
                  <StatusBadge tone={d.status === "active" ? "warning" : d.status === "treated" ? "success" : "neutral"}>{t(`status.${d.status}`)}</StatusBadge>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t("medical.noDiagnoses")}</Empty>
          )}
        </PCard>
      </div>

      <PCard
        className="@min-[45rem]/tab:p-6"
        title={t("medical.medications")}
        description={medications.length ? t("medical.medsCount", { active, stopped: medications.length - active }) : undefined}
        action={
          med.canPrescribe ? (
            <Button variant="ghost" size="sm" onClick={() => setPrescribing(true)}>
              <Icon name="note-2" size={16} />
              {t("medical.prescribe")}
            </Button>
          ) : undefined
        }
      >
        {medications.length ? (
          <>
            <Table cols={MCOLS} head={[t("medical.medication"), t("medical.dose"), t("medical.started"), t("medical.by"), t("medical.status")]}>
              {medications.map((m) => (
                <TRow key={m.id} cols={MCOLS}>
                  <span className="font-medium">{nameOf(m)}</span>
                  <span>{doseOf(m)}</span>
                  <span className="tabular-nums">{dates.short(m.started_on)}</span>
                  <span className="truncate">{byOf(m)}</span>
                  <StatusBadge tone={m.status === "active" ? "success" : "destructive"}>{t(`status.${m.status}`)}</StatusBadge>
                </TRow>
              ))}
            </Table>
            <ul className="@min-[45rem]/tab:hidden">
              {medications.map((m) => (
                <li key={m.id} className="flex items-center gap-3 border-b py-2.5 last:border-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">{nameOf(m)}</span>
                    <span className="text-xs">{doseOf(m)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {dates.short(m.started_on)} · {byOf(m)}
                    </span>
                  </div>
                  <StatusBadge tone={m.status === "active" ? "success" : "destructive"}>{t(`status.${m.status}`)}</StatusBadge>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Empty>{t("medical.noMeds")}</Empty>
        )}
      </PCard>

      <div className={pair}>
        <PCard title={t("medical.vitals")} description={hist.length ? t("medical.vitalsText", { count: hist.length }) : undefined}>
          <dl className="grid grid-cols-4 gap-2">
            {vit.map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5 rounded-lg bg-muted p-2.5">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="text-sm font-medium tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {hist.length > 0 && (
            <MiniBars
              values={hist.map((h) => h.kg)}
              labels={hist.map((h) => dates.month(h.date))}
              vmax={Math.ceil(Math.max(...hist.map((h) => h.kg)) / 20) * 20}
              highlight={hist.length - 1}
              height={110}
              ariaLabel={hist.map((h) => `${dates.month(h.date)}: ${h.kg}`).join(", ")}
            />
          )}
        </PCard>
        <PCard
          title={t("medical.labs")}
          action={
            <span className="inline-flex cursor-not-allowed" title={na}>
              <Button variant="ghost" size="sm" disabled aria-label={`PDF, ${na}`}>
                <Icon name="document-download" size={16} />
                PDF
              </Button>
            </span>
          }
        >
          <Empty>{t("medical.noLabs")}</Empty>
          <p className={cn("text-xs text-muted-foreground")}>{na}</p>
        </PCard>
      </div>

      {prescribing && (
        <PrescribeDialog
          patientId={String(file.id)}
          name={pickName(locale, file.name_en, file.name_ar)}
          age={file.age}
          weight={vitals.weight}
          allergies={allergies.map((a) => a.name)}
          onClose={() => setPrescribing(false)}
          onAdded={med.added}
        />
      )}
    </>
  )
}
