"use client"


import { asset } from "@/lib/static"
import * as React from "react"
import Image from "next/image"
import { useFormatter, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ds/button-group"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { PCard } from "../profile/side"
import { usePatient, useText } from "../profile/use-patient"
import { dentalSummary, patientShare, specialtyHref, type DentalChartRecord, type InsuranceStatus, type PlanItem, type PreApproval } from "./data"
import type { HistoryRow } from "./dental-chart-layout"
import { clinicTime, useDentalRecord } from "./dental-store"
import { DentalChartView, DentalLegend } from "./tooth"

/**
 * Patients · Patient page · Dental (Widget / Patient Tab · Dental, Wide | Compact): 4 tiles, the dental chart (Mini on
 * desktop, Compact on tablet / mobile) + legend, treatment plan (+ the 3D mouth card on desktop) and the dental history.
 * Mobile is view-only: Open dental chart and Add treatment are hidden; 3D view stays (view-only there too).
 * This is the sample build; the real session draws the same cards from dental-tab-live.tsx.
 */
export function DentalTab() {
  const { b } = useText()
  const data = usePatient()
  const rec = useDentalRecord(data?.patient.id ?? "")
  if (!data) return null
  const id = data.patient.id
  if (!rec) return <NoDentalRecord id={id} canStart />
  const h = rec.history
  return (
    <DentalCards
      id={id}
      rec={rec}
      preApproval={rec.preApproval}
      tooth={rec.chart.selected}
      canAdd
      history={{ rows: h.map((v) => ({ key: v.date + v.title.en, date: v.date, title: b(v.title), by: b(v.doctor) })), visits: h.length, since: h.length ? h[h.length - 1].date : null }}
    />
  )
}

/** The empty state. `canStart` false = the role may not start a chart. */
export function NoDentalRecord({ id, canStart }: { id: string; canStart: boolean }) {
  const t = useTranslations("specialties.dental.empty")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon="health"
        title={t("title")}
        description={t("text")}
        className="py-16"
        actions={
          canStart && (
            <Button asChild className="max-md:hidden">
              <Link href={specialtyHref.dentalChart(id)}>{t("start")}</Link>
            </Button>
          )
        }
      />
    </div>
  )
}

type TabPreApproval = Pick<PreApproval, "teeth" | "steps" | "status">
/** `paging` is the "Show more" of a long history on the real session (D84). */
type TabHistory = {
  rows: HistoryRow[]
  visits: number
  since: string | null
  paging?: { total: number; hasMore: boolean; loading: boolean; failed: boolean; more: () => void }
}

/**
 * The cards of the tab. `live` is the real session: the 3D view is not on the API and no insurer is connected, so both stay visible and
 * say so (D49). `tooth` is the tooth the chart opens with.
 */
export function DentalCards({
  id,
  rec,
  preApproval,
  tooth,
  history,
  canAdd,
  live,
}: {
  id: string
  rec: DentalChartRecord
  preApproval: TabPreApproval | null
  tooth?: number
  history: TabHistory
  canAdd: boolean
  live?: boolean
}) {
  const t = useTranslations("specialties.dental")
  return (
    <>
      <Tiles rec={rec} preApproval={preApproval} live={live} />
      <PCard title={t("chart.title")} description={<bdi>{t("chart.description")}</bdi>} className="max-md:p-4">
        <DentalChartView chart={rec.chart} size="mini" className="hidden @min-[45rem]/tab:flex" />
        <DentalChartView chart={rec.chart} size="compact" className="@min-[45rem]/tab:hidden" />
        <DentalLegend />
        <ButtonGroup className="*:flex-1 @min-[45rem]/tab:*:flex-none @min-[45rem]/tab:ltr:justify-start @min-[45rem]/tab:rtl:justify-end">
          {live ? (
            <UnavailableTip>
              <Button variant="outline" disabled className="w-full">
                <Icon name="3dcube" size={20} />
                {t("chart.view3d")}
              </Button>
            </UnavailableTip>
          ) : (
            <Button variant="outline" asChild>
              <Link href={specialtyHref.dental3d(id)}>
                <Icon name="3dcube" size={20} />
                {t("chart.view3d")}
              </Link>
            </Button>
          )}
          <Button asChild className="max-md:hidden">
            <Link href={specialtyHref.dentalChart(id, tooth)}>
              {t("chart.open")}
              <Icon name="arrow-right-1" size={20} />
            </Link>
          </Button>
        </ButtonGroup>
      </PCard>
      <div className="grid items-start gap-4 @min-[45rem]/tab:grid-cols-[minmax(0,1fr)_300px] @min-[45rem]/tab:gap-6">
        <PlanCompact rec={rec} addHref={canAdd ? specialtyHref.dentalPlan(id) : undefined} />
        <Mouth3dCard id={id} live={live} className="hidden @min-[45rem]/tab:flex" />
      </div>
      <DentalHistory {...history} />
    </>
  )
}

/* ---------------------------------------------------------------- tiles */

function Tiles({ rec, preApproval: pa, live }: { rec: DentalChartRecord; preApproval: TabPreApproval | null; live?: boolean }) {
  const t = useTranslations("specialties.dental.tiles")
  const thirdParty = useTranslations("common.availability")("thirdParty")
  const dates = useDates()
  const format = useFormatter()
  const n = (v: number) => format.number(v, "integer")
  const sar = useSarFn()
  const s = dentalSummary(rec)
  const sentAt = pa?.steps.find((x) => x.key === "sent")?.at
  const paCaption = (teeth: string) => {
    if (!sentAt) return t("preApprovalReady", { tooth: teeth })
    // The sample was always sent today; a real request says its day.
    return live && sentAt.slice(0, 10) !== clinicTime(new Date()).slice(0, 10) ? t("preApprovalSentOn", { tooth: teeth, date: dates.dayMonth(sentAt) }) : t("preApprovalCaption", { tooth: teeth })
  }
  const tiles: { icon: IconName; label: string; value: string; caption: string; note?: string; tone?: string }[] = [
    { icon: "health", label: t("teeth"), value: n(s.teeth), caption: t("teethCaption", { unerupted: s.unerupted, missing: s.missing }) },
    { icon: "clipboard-text", label: t("planned"), value: n(s.planned), caption: t("plannedCaption", { amount: n(s.plannedFees) }) },
    ...(pa
      ? [
          {
            icon: "shield-tick" as IconName,
            label: t("preApproval"),
            value: t(pa.status),
            caption: paCaption(pa.teeth.join(", ")),
            note: live && sentAt ? thirdParty : undefined,
            tone: pa.status === "pending" ? "text-warning-soft-foreground" : pa.status === "approved" ? "text-success-soft-foreground" : "text-destructive",
          },
        ]
      : []),
    { icon: "wallet-money", label: t("patientPays"), value: sar(s.patientPays), caption: t("patientPaysCaption") },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 @min-[45rem]/tab:grid-cols-4">
      {tiles.map((x) => (
        <div key={x.label} className="flex min-w-0 flex-col gap-1.5 rounded-xl border bg-card p-4">
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Icon name={x.icon} size={18} className="shrink-0" />
            <span className="truncate">{x.label}</span>
          </span>
          <span className={cn("text-xl font-semibold tracking-tight tabular-nums", x.tone ?? "text-foreground")}>
            <bdi>{x.value}</bdi>
          </span>
          <span className="text-xs text-muted-foreground">{x.caption}</span>
          {x.note && <span className="text-xs text-muted-foreground">{x.note}</span>}
        </div>
      ))}
    </div>
  )
}

/** "SAR 1,590" / "1,590 ر.س". */
export function useSarFn() {
  const t = useTranslations("specialties")
  const format = useFormatter()
  return (v: number) => t("sar", { amount: format.number(v, "integer") })
}

/* ---------------------------------------------------------------- treatment plan (compact) */

export const INS_TONE: Record<InsuranceStatus, StatusTone> = { pending: "warning", covered: "success", claimSent: "info", selfPay: "neutral" }

/** `addHref` left out = the role may not add treatments. */
export function PlanCompact({ rec, addHref, className }: { rec: DentalChartRecord; addHref?: string; className?: string }) {
  const t = useTranslations("specialties.dental.plan")
  const { b } = useText()
  const sar = useSarFn()
  const s = dentalSummary(rec)
  return (
    <PCard
      title={t("title")}
      description={
        rec.insurance.insured
          ? t("description", { planned: s.planned, done: s.doneToday, payer: b(rec.insurance.payerShort), cls: rec.insurance.className })
          : t("descriptionSelf", { planned: s.planned, done: s.doneToday })
      }
      className={cn("max-md:p-4", className)}
      action={
        addHref && (
          <Button variant="outline" size="sm" asChild className="max-md:hidden">
            <Link href={addHref}>
              <Icon name="add" size={16} />
              {t("add")}
            </Link>
          </Button>
        )
      }
    >
      {!rec.plan.length && <p className="text-sm text-muted-foreground">{t("empty")}</p>}
      <ul>
        {rec.plan.map((i: PlanItem) => {
          const sel = i.teeth.includes(rec.chart.selected)
          return (
            <li key={i.id} className="flex items-start gap-3 border-b py-3 last:border-0">
              <span
                dir="ltr"
                className={cn(
                  "flex h-8 w-11 shrink-0 items-center justify-center rounded-lg text-xs font-medium tabular-nums",
                  sel ? "bg-accent text-primary" : "bg-muted text-foreground",
                )}
                title={i.teeth.join(" · ")}
              >
                {i.teeth.length > 1 ? `×${i.teeth.length}` : i.teeth[0]}
              </span>
              <div className="flex min-w-0 flex-1 flex-col items-start gap-[3px]">
                <span className="text-sm font-medium">{b(i.procedure)}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi dir="ltr">{i.cdt}</bdi> · {sar(i.fee)}
                </span>
                <StatusBadge tone={INS_TONE[i.insuranceStatus]}>{t(`ins.${i.insuranceStatus}`)}</StatusBadge>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5 text-end">
                <span className="text-sm font-medium tabular-nums">{sar(patientShare(i))}</span>
                <span className="text-xs text-muted-foreground">{t("patient")}</span>
              </div>
            </li>
          )
        })}
      </ul>
    </PCard>
  )
}

/* ---------------------------------------------------------------- 3D card */

/** The still is the same for every patient; `live` says the view is not there yet. */
function Mouth3dCard({ id, live, className }: { id: string; live?: boolean; className?: string }) {
  const t = useTranslations("specialties.dental.card3d")
  return (
    <section className={cn("flex-col overflow-hidden rounded-xl border bg-card", className)}>
      <div className="relative h-[200px] bg-slate-900">
        <Image src={asset("/specialties/dent_card.png")} alt={live ? "" : t("alt")} fill sizes="300px" className="object-cover" />
      </div>
      <div className="flex flex-col gap-2.5 p-4">
        <h2 className="text-base font-semibold">{t("title")}</h2>
        <p className="text-xs text-muted-foreground">{t("text")}</p>
        {live && <p className="text-xs text-muted-foreground">{t("viewOff")}</p>}
        {live ? (
          <UnavailableTip className="flex w-full cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <Button variant="outline" disabled className="w-full">
              <Icon name="3dcube" size={20} />
              {t("open")}
            </Button>
          </UnavailableTip>
        ) : (
          <Button variant="outline" asChild className="w-full">
            <Link href={specialtyHref.dental3d(id)}>
              <Icon name="3dcube" size={20} />
              {t("open")}
            </Link>
          </Button>
        )}
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- history */

function DentalHistory({ rows, visits, since, paging }: TabHistory) {
  const t = useTranslations("specialties.dental.history")
  const ts = useTranslations("specialties.tooth.status")
  const dates = useDates()
  return (
    <PCard title={t("title")} description={visits && since ? t("description", { count: visits, since: dates.monthYear(since) }) : t("none")} className="max-md:p-4">
      <ul>
        {rows.map((v) => (
          <li key={v.key} className="flex items-center gap-3 border-b py-3 last:border-0">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium">{v.title}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {dates.short(v.date)} · {v.by}
              </span>
            </div>
            {v.status && v.status !== "done" ? (
              <StatusBadge tone={v.status === "planned" ? "warning" : "neutral"}>{ts(v.status)}</StatusBadge>
            ) : (
              <StatusBadge tone="success">{t("done")}</StatusBadge>
            )}
          </li>
        ))}
      </ul>
      {paging?.hasMore && (
        <div className="flex items-center gap-3">
          <p className="flex-1 text-xs text-muted-foreground tabular-nums">{t("showing", { shown: rows.length, total: paging.total })}</p>
          {paging.failed && (
            <p role="alert" className="text-xs text-destructive">
              {t("moreFailed")}
            </p>
          )}
          <Button variant="outline" size="sm" loading={paging.loading} onClick={paging.more}>
            {t("showMore")}
          </Button>
        </div>
      )}
    </PCard>
  )
}
