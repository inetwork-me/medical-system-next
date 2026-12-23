"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiOrderPage, ApiPreviousOrder } from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { patientHref } from "@/modules/patients/href"
import { Latin, ltrRun } from "../parts"
import { LabCard } from "../samples"
import { useLabText } from "../text"
import { numText } from "./live"

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-3 border-b py-3.5 first:pt-0 last:border-b-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  )
}

/**
 * Clinical details and Previous orders of the order page on the real API. Diagnosis, medicines, allergies and the note come only
 * to a reader who may see clinical content; without them those rows are not shown.
 */
export function OrderSideLive({ order: o }: { order: ApiOrderPage }) {
  const t = useTranslations("labs.order.side")
  const tp = useTranslations("patients.edit.fields")
  const { ar, list } = useLabText()
  const dates = useDates()
  const name = (v: { name_en: string | null; name_ar: string | null }) => (ar ? v.name_ar : v.name_en) ?? ""
  const linked = isModuleEnabled("patients") && can("patients")
  const c = o.clinical
  const summary = (h: ApiPreviousOrder) =>
    h.results.length
      ? h.results.map((r) => `${name(r)} ${ltrRun(`${numText(r.value, r.decimals)}${r.unit === "%" ? "%" : ""}`)}`).join(" · ")
      : list(h.tests.map(name))

  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      <LabCard title={t("clinical")} text={t("clinicalText")}>
        <dl className="flex flex-col">
          {c && (
            <Row label={t("diagnosis")}>
              {c.diagnosis ? (
                <>
                  {name(c.diagnosis) && `${name(c.diagnosis)} · `}
                  <Latin>{c.diagnosis.code}</Latin>
                </>
              ) : (
                "—"
              )}
            </Row>
          )}
          <Row label={t("fasting")}>{o.fasting ? t("fastingYesNoH") : t("fastingNo")}</Row>
          {c && (
            <>
              <Row label={t("medicines")}>{c.medicines.length ? list(c.medicines.map(name)) : "—"}</Row>
              <Row label={t("allergies")}>{c.allergies.length ? list(c.allergies) : c.no_known_allergies ? tp("noAllergies") : "—"}</Row>
            </>
          )}
          <Row label={t("payer")}>{o.payer ? name(o.payer) : "—"}</Row>
        </dl>
        {c?.note && (
          <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
            {o.doctor && <span className="text-xs font-medium text-foreground">{name(o.doctor)}</span>}
            <span className="text-xs text-muted-foreground">{c.note}</span>
          </div>
        )}
      </LabCard>

      <LabCard
        title={t("history")}
        text={t("historyText")}
        action={
          linked && (
            <Button variant="outline" size="sm" asChild>
              <Link href={patientHref(String(o.patient.id))}>
                {t("all")}
                <Icon name="arrow-right-1" size={20} />
              </Link>
            </Button>
          )
        }
      >
        {o.previous.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("noHistory")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {o.previous.map((h) => (
              <li key={h.no} className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground tabular-nums">
                  {dates.short(h.date)} · <Latin>{h.no}</Latin>
                </span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{summary(h)}</bdi>
                </span>
              </li>
            ))}
          </ul>
        )}
      </LabCard>
    </div>
  )
}
