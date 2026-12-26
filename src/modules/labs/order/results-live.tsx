"use client"

import { useTranslations } from "next-intl"

import type { ApiOrderPage, ApiOrderPageTest, ApiOrderResult } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { patientHref } from "@/modules/patients/href"
import { orderHref } from "../href"
import { FLAG_TEXT, FlagChip, LabStatusBadge, Latin, PriorityChip, TrendIcon, ltrRun } from "../parts"
import { RejectLive } from "../reject-live"
import { useLabText } from "../text"
import { riyadhTime, riyadhToday, useHolds } from "../worklist-source"
import { CallLive } from "./call-live"
import { canEnterFor, cardTests, criticalCount, firstCritical, hemolysisSensitive, numText, pendingState, pendingTests, raisedIn, rangeText, rejectTubeOf, shownTrend, stepsOf } from "./live"
import { ReleaseLive } from "./release-live"
import { OrderSideLive } from "./side-live"
import { useName, useNow } from "./use-live"

/** The dialog that is open on the page. */
export type OrderDialog = "reject" | "release" | "call" | null

/** Working on a result needs the right to see it before its release, and a branch in reach. */
const useMayCall = (o: ApiOrderPage) => useHolds("lab.results.call") && o.in_reach && o.call_doctors !== null

/** Reject sample and Validate & release, for who holds the right. A sample is rejected in its own branch only. */
export function OrderActionsLive({ order: o, onOpen }: { order: ApiOrderPage; onOpen: (dialog: OrderDialog) => void }) {
  const t = useTranslations("labs.order")
  const mayReject = useHolds("lab.samples.reject")
  const validates = useHolds("lab.results.validate")
  const releases = useHolds("lab.results.release")
  return (
    <>
      {mayReject && o.in_session_branch && rejectTubeOf(o) && (
        <Button variant="outline" onClick={() => onOpen("reject")}>
          <Icon name="close-circle" size={24} />
          {t("reject")}
        </Button>
      )}
      {validates && releases && o.in_reach && (
        <Button data-flow="lb-validate" onClick={() => onOpen("release")}>
          <Icon name="tick-circle" size={24} />
          {t("validate")}
        </Button>
      )}
    </>
  )
}

/** The open dialog. After a save, `reload` brings the order as it is now. */
export function OrderDialogsLive({ order: o, dialog, onOpen, reload }: { order: ApiOrderPage; dialog: OrderDialog; onOpen: (dialog: OrderDialog) => void; reload: () => void }) {
  const nameOf = useName()
  const mayCall = useMayCall(o)
  const close = () => onOpen(null)
  const saved = () => {
    close()
    reload()
  }
  if (dialog === "call") return <CallLive order={o} onClose={close} onSaved={saved} />
  if (dialog === "release") return <ReleaseLive order={o} mayCall={mayCall} onClose={close} onLogCall={() => onOpen("call")} onSaved={saved} />
  const tube = dialog === "reject" ? rejectTubeOf(o) : null
  if (!tube) return null
  const raised = raisedIn(o, tube)
  return (
    <RejectLive
      orderNo={o.no}
      tubeNo={tube.no}
      tubeType={tube.type}
      barcode={tube.barcode}
      doctor={o.doctor ? nameOf(o.doctor) : null}
      raised={raised && { name: nameOf(raised), value: numText(raised.value, raised.decimals) }}
      onClose={(done) => (done ? saved() : close())}
    />
  )
}

/** Lab order page · Results on the real API: the header with its six steps, the results, the clinical details and earlier orders. */
export function OrderResultsLive({ order: o, onOpen }: { order: ApiOrderPage; onOpen: (dialog: OrderDialog) => void }) {
  return (
    <>
      <HeaderLive order={o} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div data-flow="lb-results" className="@container/res flex min-w-0 flex-col gap-4">
          <CriticalBannerLive order={o} onLog={() => onOpen("call")} />
          {cardTests(o).map((x) => (
            <TestCard key={x.code} test={x} />
          ))}
          <PendingLive order={o} />
        </div>
        <OrderSideLive order={o} />
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ header */

export function HeaderLive({ order: o }: { order: ApiOrderPage }) {
  const t = useTranslations("labs.order")
  const ts = useTranslations("labs.step")
  const { age } = useLabText()
  const nameOf = useName()
  const steps = stepsOf(o)
  const nowIdx = steps.findIndex((s) => s.state === "now")
  const crit = criticalCount(o)
  const linked = isModuleEnabled("patients") && can("patients")
  const name = nameOf(o.patient)
  const sub = { age: o.patient.age_months === null ? "—" : age({ ageMonths: o.patient.age_months }), sex: t(`sex.${o.patient.sex}`), mrn: o.patient.mrn }

  return (
    <section data-flow="lb-order-header" className="@container/oh flex flex-col gap-4 rounded-xl border bg-card p-5 @4xl/oh:gap-5">
      <div className="flex flex-col gap-4 @4xl/oh:flex-row @4xl/oh:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <Avatar className="size-10 @4xl/oh:size-12">
            <AvatarFallback className="@4xl/oh:text-sm">{o.patient.initials}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-1">
            {linked ? (
              <Link href={patientHref(String(o.patient.id))} className="w-fit rounded-sm text-lg font-semibold outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 @4xl/oh:text-xl">
                {name}
              </Link>
            ) : (
              <span className="text-lg font-semibold @4xl/oh:text-xl">{name}</span>
            )}
            <span className="text-sm text-muted-foreground tabular-nums">{o.payer ? t("header.subPayer", { ...sub, payer: nameOf(o.payer) }) : t("header.sub", sub)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {t("header.line", { no: o.no, doctor: o.doctor ? nameOf(o.doctor) : "—", clinic: o.clinic ? nameOf(o.clinic) : "—", time: riyadhTime(o.created_at) })}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <PriorityChip priority={o.priority} statOnly />
          <LabStatusBadge status={o.status} />
          {crit > 0 && <StatusBadge tone="destructive">{t("header.critical", { n: crit })}</StatusBadge>}
        </div>
      </div>

      <ol className="flex">
        {steps.map((s, i) => (
          <li key={s.key} className={cn("flex min-w-0 flex-col gap-1.5", i < steps.length - 1 ? "flex-1" : "shrink-0 items-end text-end")} aria-current={s.state === "now" ? "step" : undefined}>
            <div className="flex items-center gap-1.5">
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full",
                  s.state === "done" && "bg-success text-primary-foreground",
                  s.state === "now" && "bg-primary",
                  s.state === "todo" && "border bg-muted"
                )}
              >
                {s.state === "done" && (
                  <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                    <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
                {s.state === "now" && <span className="size-2 rounded-full bg-primary-foreground" />}
              </span>
              {i < steps.length - 1 && <span className={cn("h-0.5 flex-1 rounded-full", s.state === "done" ? "bg-success" : "bg-border")} />}
            </div>
            <span className={cn("text-xs font-medium", s.state === "todo" ? "text-muted-foreground" : "text-foreground", s.state !== "now" && "hidden @4xl/oh:block")}>
              {ts(s.key)}
              <span className="sr-only">{s.state === "done" ? " ✓" : ""}</span>
            </span>
            {s.at && <span className="hidden text-xs text-muted-foreground tabular-nums @4xl/oh:block">{riyadhTime(s.at)}</span>}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground @4xl/oh:hidden">
        {t("header.stepOf", { n: nowIdx === -1 ? 6 : nowIdx + 1, text: t(`header.now.${nowIdx === -1 ? "done" : steps[nowIdx].key}`) })}
      </p>
    </section>
  )
}

/* ------------------------------------------------------------------ critical banner */

/** The first critical value nobody has called in (D186), with the call deadline. */
function CriticalBannerLive({ order: o, onLog }: { order: ApiOrderPage; onLog: () => void }) {
  const t = useTranslations("labs.order.banner")
  const nameOf = useName()
  const now = useNow()
  const mayLog = useMayCall(o)
  const c = firstCritical(o, now)
  if (!c) return null
  const name = nameOf(c.result)
  // "potassium" inside the sentence; abbreviations (HbA1c, LDL) and Arabic stay as they are.
  const inSentence = /[A-Z].*[A-Z0-9]/.test(name) || /[\u0600-\u06FF]/.test(name) ? name : name.toLowerCase()
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-destructive bg-destructive-soft p-4 @2xl/res:flex-row @2xl/res:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-2.5 text-destructive-soft-foreground">
        <Icon name="danger" size={22} className="shrink-0" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">
            <bdi>{t("title", { analyte: inSentence, value: ltrRun(`${numText(c.result.value, c.result.decimals)} ${c.result.unit ?? ""}`.trim()) })}</bdi>
          </span>
          <span className="text-xs">
            <bdi>{t(c.overdue ? "overdue" : "text", { doctor: o.doctor ? nameOf(o.doctor) : "—", time: riyadhTime(c.callBy) })}</bdi>
            {hemolysisSensitive(c.result) && <> {t("hemolysis")}</>}
          </span>
        </div>
      </div>
      {mayLog && (
        <Button variant="destructive" size="sm" onClick={onLog}>
          <Icon name="call-calling" size={24} />
          {t("log")}
        </Button>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ one submitted or released test */

function TestCard({ test: x }: { test: ApiOrderPageTest }) {
  const t = useTranslations("labs.order.panel")
  const nameOf = useName()
  const dates = useDates()
  const meta = x.resulted_at ? (x.instrument ? t("meta", { time: riyadhTime(x.resulted_at), instrument: x.instrument }) : t("metaNoInst", { time: riyadhTime(x.resulted_at) })) : ""
  const before = (r: ApiOrderResult) => {
    if (!r.previous) return null
    const v = numText(r.previous.value, r.decimals)
    return r.previous.date ? `${v} · ${dates.month(r.previous.date)}` : v
  }
  const th = "h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 @2xl/res:p-5">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-semibold text-foreground">{nameOf(x)}</h3>
        <StatusBadge tone="success">{x.state === "released" ? t("released") : t("resulted")}</StatusBadge>
        {meta && (
          <span className="hidden flex-1 text-end text-xs text-muted-foreground tabular-nums @2xl/res:block">
            <bdi>{meta}</bdi>
          </span>
        )}
      </header>
      {meta && (
        <span className="text-xs text-muted-foreground tabular-nums @2xl/res:hidden">
          <bdi>{meta}</bdi>
        </span>
      )}

      {x.results.length === 0 ? (
        <p className="text-xs text-muted-foreground">—</p>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border @2xl/res:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col />
                <col className="w-[102px]" />
                <col className="w-[102px]" />
                <col className="w-[92px]" />
                <col className="w-[112px]" />
                <col className="w-[142px]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["test", "result", "flag", "unit", "ref", "prev"] as const).map((k) => (
                    <th key={k} className={th}>
                      {t(`col.${k}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {x.results.map((r) => {
                  const trend = shownTrend(r)
                  return (
                    <tr key={r.key} className={cn("border-t", r.flag === "C" && "bg-destructive-soft")}>
                      <td className={td}>{nameOf(r)}</td>
                      <td className={cn(td, r.flag ? cn("text-lg font-semibold", FLAG_TEXT[r.flag]) : "font-medium")}>
                        <Latin>{numText(r.value, r.decimals)}</Latin>
                      </td>
                      <td className={td}>
                        <FlagChip flag={r.flag} />
                      </td>
                      <td className={cn(td, "text-muted-foreground")}>
                        <Latin>{r.unit}</Latin>
                      </td>
                      <td className={cn(td, "text-muted-foreground")}>
                        <Latin>{rangeText(r)}</Latin>
                      </td>
                      <td className={td}>
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                          {before(r) ?? "—"}
                          {trend && <TrendIcon dir={trend} flag={r.flag} />}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @2xl/res:hidden">
            {x.results.map((r) => {
              const prev = before(r)
              return (
                <li key={r.key} className={cn("flex flex-col gap-1 px-2 py-2.5", r.flag === "C" ? "rounded-lg bg-destructive-soft" : "border-b last:border-b-0")}>
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm font-medium">{nameOf(r)}</span>
                    <span className={cn("text-sm font-medium", r.flag ? FLAG_TEXT[r.flag] : "text-foreground")}>
                      <Latin>
                        {numText(r.value, r.decimals)} {r.unit}
                      </Latin>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-xs text-muted-foreground tabular-nums">
                      {prev ? <bdi>{t("refLine", { ref: rangeText(r), prev })}</bdi> : t("refOnly", { ref: rangeText(r) })}
                    </span>
                    <FlagChip flag={r.flag} hideNormal />
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ pending */

function PendingLive({ order: o }: { order: ApiOrderPage }) {
  const t = useTranslations("labs.order.pending")
  const tp = useTranslations("labs.order.panel")
  const tav = useTranslations("common.availability")
  const nameOf = useName()
  const dates = useDates()
  const enters = useHolds("lab.results.enter")
  const submits = useHolds("lab.results.submit")
  const pending = pendingTests(o)
  if (!pending.length) return null
  // The time alone means today; another day comes with its date.
  const dueText = (at: string) => {
    const day = riyadhToday(new Date(at).getTime())
    return day === riyadhToday() ? riyadhTime(at) : `${dates.dayMonth(day)} ${riyadhTime(at)}`
  }
  return (
    <ul className="flex flex-col rounded-xl border bg-card px-4 py-1 @2xl/res:px-5">
      {pending.map((x) => {
        const state = pendingState(x)
        const text = state === "released" ? tp("released") : x.due_at && state !== "collect" ? t("due", { state: t(state), time: dueText(x.due_at) }) : t(state)
        return (
          <li key={x.code} className="flex items-center gap-2.5 border-b py-3 last:border-b-0">
            <Icon name="timer-1" size={18} className="shrink-0 text-muted-foreground" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium text-foreground">{nameOf(x)}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{text}</span>
              {/* The analyzer is an outside device: its results do not come in by themselves yet. */}
              {state === "analyzer" && <span className="text-xs text-muted-foreground">{tav("thirdParty")}</span>}
            </div>
            {canEnterFor(x) && (enters || submits) && (
              <Button variant="outline" size="sm" asChild>
                <Link href={orderHref(o.no, "entry", { test: x.code })}>{t("enter")}</Link>
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
