"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiImagingCritical, ApiImagingOrderPage, ApiImagingReportPage, ApiImagingStep } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { useNow } from "@/modules/labs/order/use-live"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { patientHref } from "@/modules/patients/href"
import { MODALITY } from "../data"
import { ImgCard, KvRow, Latin, Notice, OrderStatusBadge, PriorityChip, ltrRun } from "../parts"
import { useImgText } from "../text"

type Order = ApiImagingReportPage["order"]
type Named = { name_en: string | null; name_ar: string | null }

/** Name of an API row in the page's language, the other one when it is empty. */
export function useApiName() {
  const { ar } = useImgText()
  return (v: Named) => (ar ? v.name_ar || v.name_en : v.name_en || v.name_ar) ?? ""
}

const STEPS: { from: ApiImagingStep; key: "ordered" | "checkedIn" | "scanned" | "reported" | "signed" | "sent" }[] = [
  { from: "ordered", key: "ordered" },
  { from: "checked_in", key: "checkedIn" },
  { from: "scanned", key: "scanned" },
  { from: "reported", key: "reported" },
  { from: "signed", key: "signed" },
  { from: "sent", key: "sent" },
]

/**
 * Widget / Imaging Exam Header on the real API: patient, order line, tags and the six steps with the time of each. A step is done when every exam that is
 * not cancelled has reached it; until then `progress` words how many have.
 */
export function ExamHeaderLive({ order: o, criticals, progress }: { order: Order; criticals: number; progress?: ApiImagingOrderPage["order"]["progress"] }) {
  const t = useTranslations("imaging.exam")
  const ts = useTranslations("imaging.step")
  const { age } = useImgText()
  const name = useApiName()
  const linked = isModuleEnabled("patients") && can("patients")
  const nowIdx = STEPS.findIndex((s) => !o.steps[s.from])
  const countOf = (step: ApiImagingStep) => (progress && step !== "ordered" && progress[step] > 0 && progress[step] < progress.total ? t("header.countOf", { n: progress[step], m: progress.total }) : null)
  const nowText = [t(`header.now.${nowIdx === -1 ? "done" : STEPS[nowIdx].key}`), nowIdx === -1 ? null : countOf(STEPS[nowIdx].from)].filter(Boolean).join(" · ")
  const sub = { age: o.patient.age_months === null ? "—" : age({ ageMonths: o.patient.age_months }), sex: t(`sex.${o.patient.sex}`), mrn: ltrRun(o.patient.mrn) }

  return (
    <section className="@container/oh flex flex-col gap-4 rounded-xl border bg-card p-5 @4xl/oh:gap-5">
      <div className="flex flex-col gap-4 @4xl/oh:flex-row @4xl/oh:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <Avatar className="size-10 @4xl/oh:size-12">
            <AvatarFallback className="@4xl/oh:text-sm">{o.patient.initials}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-1">
            {linked ? (
              <Link href={patientHref(String(o.patient.id))} className="w-fit rounded-sm text-lg font-semibold outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 @4xl/oh:text-xl">
                {name(o.patient)}
              </Link>
            ) : (
              <span className="text-lg font-semibold @4xl/oh:text-xl">{name(o.patient)}</span>
            )}
            <span className="text-sm text-muted-foreground tabular-nums">
              <bdi>{o.payer ? t("header.subPayer", { ...sub, payer: name(o.payer) }) : t("header.sub", sub)}</bdi>
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              <bdi>
                {t("header.line", {
                  no: ltrRun(o.no),
                  doctor: o.doctor ? name(o.doctor) : "—",
                  clinic: o.clinic ? name(o.clinic) : "—",
                  time: o.steps.ordered ? riyadhTime(o.steps.ordered) : "—",
                })}
              </bdi>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <PriorityChip priority={o.priority} statOnly />
          <OrderStatusBadge status={o.status} />
          {criticals > 0 && <StatusBadge tone="destructive">{t("header.critical", { n: criticals })}</StatusBadge>}
        </div>
      </div>

      <ol className="flex">
        {STEPS.map((s, i) => {
          const at = o.steps[s.from]
          const state = at ? "done" : i === nowIdx ? "now" : "todo"
          const last = i === STEPS.length - 1
          return (
            <li key={s.key} className={cn("flex min-w-0 flex-col gap-1.5", last ? "shrink-0 items-end text-end" : "flex-1")} aria-current={state === "now" ? "step" : undefined}>
              <div className="flex items-center gap-1.5">
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full",
                    state === "done" && "bg-success text-primary-foreground",
                    state === "now" && "bg-primary",
                    state === "todo" && "border bg-muted"
                  )}
                >
                  {state === "done" && (
                    <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                      <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                  {state === "now" && <span className="size-2 rounded-full bg-primary-foreground" />}
                </span>
                {!last && <span className={cn("h-0.5 flex-1 rounded-full", state === "done" ? "bg-success" : "bg-border")} />}
              </div>
              <span className={cn("text-xs font-medium", state === "todo" ? "text-muted-foreground" : "text-foreground", state !== "now" && "hidden @4xl/oh:block")}>
                {ts(s.key)}
                <span className="sr-only">{state === "done" ? " ✓" : ""}</span>
              </span>
              {state !== "todo" && <span className="hidden text-xs text-muted-foreground tabular-nums @4xl/oh:block">{at ? riyadhTime(at) : (countOf(s.from) ?? t("header.nowStep"))}</span>}
            </li>
          )
        })}
      </ol>
      <p className="text-xs text-muted-foreground @4xl/oh:hidden">{t("header.stepOf", { n: nowIdx === -1 ? 6 : nowIdx + 1, text: nowText })}</p>
    </section>
  )
}

/** Critical banner on the real API: the earliest finding nobody called in, then the next. `onLog` is left out for a reader who may not log the call. */
export function CriticalBannerLive({ order: o, critical, onLog }: { order: Order; critical: ApiImagingCritical; onLog?: () => void }) {
  const t = useTranslations("imaging.exam.critical")
  const tc = useTranslations("imaging.call")
  const now = useNow()
  const name = useApiName()
  if (!critical.next) return null
  const time = riyadhTime(critical.next.call_by)
  const late = Math.floor((now - new Date(critical.next.call_by).getTime()) / 60_000)
  const doctor = o.doctor ? name(o.doctor) : "—"
  return (
    <Notice
      tone="destructive"
      title={<bdi>{t("title", { text: critical.next.text })}</bdi>}
      action={
        onLog && (
          <Button data-flow="im-exam-call" variant="destructive" onClick={onLog} className="shrink-0">
            <Icon name="call-calling" size={20} />
            {t("log")}
          </Button>
        )
      }
    >
      <bdi>{late > 0 ? `${doctor} · ${tc("callBy")} ${tc("overdue", { time, n: late })}` : t("text", { doctor, time })}</bdi>
    </Notice>
  )
}

/** Widget / Imaging Exam Side on the real API. The clinical rows and the history stay out for a file the reader may not see. */
export function ExamSideLive({ page }: { page: Pick<ApiImagingReportPage, "order" | "clinical" | "previous"> }) {
  const t = useTranslations("imaging.exam.side")
  const tp = useTranslations("patients.edit.fields")
  const { b, ar } = useImgText()
  const name = useApiName()
  const dates = useDates()
  const { order: o, clinical: c, previous } = page
  const linked = isModuleEnabled("patients") && can("patients")
  const list = (xs: string[]) => xs.join(ar ? "، " : ", ")

  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      <ImgCard title={t("clinical")} text={t("clinicalText")}>
        <dl className="flex flex-col">
          {c && (
            <KvRow label={t("diagnosis")}>
              {name(c.diagnosis) && `${name(c.diagnosis)} · `}
              <Latin>{c.diagnosis.code}</Latin>
            </KvRow>
          )}
          {!o.has_contrast && <KvRow label={t("contrast")}>{t("contrastNo", { types: o.modalities.map((m) => b(MODALITY[m].short)).join(" · ") })}</KvRow>}
          {o.has_contrast && c && (
            <KvRow label={t("contrast")}>
              {c.kidney?.at && c.kidney.egfr !== null ? <bdi>{t("contrastYes", { date: dates.short(new Date(c.kidney.at)), egfr: c.kidney.egfr })}</bdi> : t("contrastNoTest")}
            </KvRow>
          )}
          {c && (
            <>
              <KvRow label={t("medicines")}>{c.medicines.length ? list(c.medicines.map(name)) : "—"}</KvRow>
              <KvRow label={t("allergies")}>{c.allergies.length ? list(c.allergies) : c.no_known_allergies ? tp("noAllergies") : "—"}</KvRow>
            </>
          )}
          <KvRow label={t("payer")}>{o.payer ? name(o.payer) : t("cash")}</KvRow>
        </dl>
        {c?.note && (
          <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
            {o.doctor && <span className="text-xs font-medium text-foreground">{name(o.doctor)}</span>}
            <span dir="auto" className="text-xs whitespace-pre-line text-muted-foreground">
              {c.note}
            </span>
          </div>
        )}
      </ImgCard>

      {previous && (
        <ImgCard
          title={t("history")}
          text={t("historyText")}
          action={
            linked && (
              <Button variant="outline" size="sm" asChild>
                <Link href={patientHref(String(o.patient.id), "files")}>
                  {t("all")}
                  <Icon name="arrow-right-1" size={20} />
                </Link>
              </Button>
            )
          }
        >
          {previous.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("noHistory")}</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {previous.map((h) => (
                <li key={h.exam_no} className="flex flex-col gap-0.5">
                  <span className="text-xs font-medium text-foreground tabular-nums">
                    {dates.short(new Date(h.signed_at))} · <Latin>{h.exam_no}</Latin>
                  </span>
                  <span dir="auto" className="text-xs text-muted-foreground">
                    {h.impression || "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ImgCard>
      )}
    </div>
  )
}
