"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { markImagingPrepPrinted, type ApiImagingCheckState, type ApiImagingOrderExam, type ApiImagingPrepExam, type ApiImagingPrepPage, type ApiImagingPrepScan, type ApiImagingTimelineLine } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Barcode } from "@/components/ds/barcode"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { NoAccessCard } from "@/components/shell/permissions"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { riyadhTime, useHolds } from "@/modules/labs/worklist-source"
import { IMAGING_HREF } from "../href"
import { ExamStatusBadge, ImgCard, Latin, ltrRun } from "../parts"
import { RESCAN_REASONS } from "../types"
import { ExamHeaderLive, ExamSideLive, useApiName } from "./header-live"
import { useImagingPrepPage } from "./images-source"
import { LivePage, LiveProblem, LiveSkeleton, MobileBarLive } from "./live-frame"
import { usePrepText } from "./prep-text"

const RescanLive = dynamic(() => import("./live/rescan").then((m) => m.RescanLive), { ssr: false })
const PrepSheet = dynamic(() => import("./live/prep-sheet").then((m) => m.PrepSheet), { ssr: false })

/**
 * Exam page · Prep & scan on the real API (`/imaging/exam/prep?no=…`): one read gives the header, every scan, the safety checks and the timeline. Nothing
 * here can be changed. Copy to CD needs PACS, which is not connected: the button is off and says so.
 */
export function ExamPrepLive() {
  const te = useTranslations("imaging.exam")
  const ts = useTranslations("imaging.start")
  const tn = useTranslations("shell.nav")
  const no = useSearchParams().get("no") ?? ""
  const all = useHolds("imaging.view")
  const own = useHolds("imaging.view.own")
  const allowed = all || own
  const { page, problem, retry, reload } = useImagingPrepPage(no, allowed)
  const name = useApiName()
  const title = <PageTitle title={page ? te("title", { no: page.order.no, name: name(page.order.patient) }) : no || te("mobileTitle")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} back={IMAGING_HREF} />

  if (!allowed || problem === "forbidden") {
    return (
      <>
        {title}
        <PageContainer>
          <NoAccessCard module="imaging" />
        </PageContainer>
      </>
    )
  }
  if (problem) {
    return (
      <>
        {title}
        <LiveProblem missing={problem === "missing"} failedTitle={ts("loadFailed")} onRetry={retry} />
      </>
    )
  }
  return (
    <>
      {title}
      <MobileBarLive no={no} />
      {page ? <PrepBody key={page.order.no} page={page} onChanged={() => void reload()} /> : <LiveSkeleton no={no} active="prep" />}
    </>
  )
}

function PrepBody({ page, onChanged }: { page: ApiImagingPrepPage; onChanged: () => void }) {
  const t = useTranslations("imaging.prep")
  const te = useTranslations("imaging.exam")
  const tw = useTranslations("imaging.write")
  const name = useApiName()
  const { order: o, exams, prep } = page
  const [asking, setAsking] = React.useState(false)
  const [printing, setPrinting] = React.useState(false)
  const scans = prep.exams.flatMap((e) => e.scans)
  const last = scans.reduce<ApiImagingPrepScan | null>((a, s) => (s.ended_at && (!a?.ended_at || s.ended_at > a.ended_at) ? s : a), null)

  const record = () => {
    markImagingPrepPrinted(o.no).catch(() => toast.error(tw("failed"), { description: tw("loadFailedText"), retry: record }))
  }

  return (
    <LivePage
      no={o.no}
      active="prep"
      actions={
        <>
          {exams.some((e) => e.can.rescan) && (
            <Button variant="outline" onClick={() => setAsking(true)}>
              <Icon name="close-circle" size={24} />
              {te("rescan")}
            </Button>
          )}
          <Button
            disabled={printing}
            onClick={() => {
              setPrinting(true)
              record()
            }}
          >
            <Icon name="printer" size={24} />
            {t("print")}
          </Button>
        </>
      }
    >
      <ExamHeaderLive order={o} progress={o.progress} criticals={page.critical?.total ?? 0} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <ImgCard
            title={t("scans")}
            text={last?.ended_at ? <bdi>{t("scansText", { n: exams.length, time: riyadhTime(last.ended_at), name: last.by ? name(last.by) : "—" })}</bdi> : t("scansNotIn", { n: exams.length })}
            action={
              scans.length > 0 && (
                <UnavailableTip reason="thirdParty">
                  <Button variant="outline" size="sm" disabled>
                    <Icon name="record-circle" size={20} />
                    {t("cd")}
                  </Button>
                </UnavailableTip>
              )
            }
          >
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {exams.map((e) => (
                <ScanCard key={e.exam_no} exam={e} scans={prep.exams.find((x) => x.exam_no === e.exam_no)?.scans ?? []} />
              ))}
            </ul>
          </ImgCard>
          <SafetyCard page={page} />
        </div>
        <ExamSideLive page={page} />
      </div>

      {asking && (
        <RescanLive
          order={page}
          onClose={() => setAsking(false)}
          onSaved={() => {
            setAsking(false)
            onChanged()
          }}
        />
      )}
      {printing && <PrepSheet page={page} onDone={() => setPrinting(false)} />}
    </LivePage>
  )
}

/** One exam with its barcode and every scan of it. An empty figure is left out, never shown as zero. */
function ScanCard({ exam: e, scans }: { exam: ApiImagingOrderExam; scans: ApiImagingPrepExam["scans"] }) {
  const t = useTranslations("imaging.prep")
  const tr = useTranslations("imaging.reason")
  const name = useApiName()
  const where = (s: ApiImagingOrderExam["scanner"]) => (s ? (s.is_partner ? t("partner") : ltrRun(s.code)) : null)
  const kind = e.contrast ? t("contrast") : t("plain")
  const line = (s: ApiImagingPrepScan) =>
    [
      scans.length > 1 ? riyadhTime(s.ended_at ?? s.started_at) : null,
      kind,
      s.images_count === null ? null : t("images", { n: s.images_count }),
      s.dose_msv === null ? null : ltrRun(t("dose", { n: s.dose_msv })),
      where(s.scanner),
    ]
      .filter(Boolean)
      .join(" · ")
  return (
    <li className="flex h-full flex-col gap-3 rounded-lg border p-3">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{name(e)}</span>
        <ExamStatusBadge status={e.status} />
      </div>
      <div className="flex flex-col items-start gap-1">
        <Barcode value={e.exam_no} height={32} label={e.exam_no} />
        <Latin className="text-xs text-muted-foreground">{e.exam_no}</Latin>
      </div>
      <div className="mt-auto flex flex-col gap-1 text-xs text-muted-foreground tabular-nums">
        {scans.length === 0 && <bdi>{[kind, where(e.scanner)].filter(Boolean).join(" · ")}</bdi>}
        {scans.map((s) => (
          <span key={s.no}>
            <bdi>{line(s)}</bdi>
            {s.rescan_reason && <span className="block text-warning-soft-foreground">{tr(s.rescan_reason)}</span>}
          </span>
        ))}
      </div>
    </li>
  )
}

const eventKey = (kind: ApiImagingTimelineLine["kind"]) => (kind === "checked_in" ? "checkedIn" : kind)
const dotOf = (l: ApiImagingTimelineLine) => (l.kind === "critical" || l.reaction ? "bg-destructive" : l.kind === "rescan" || l.passed ? "bg-warning" : "bg-success")

/** A green mark only for a good answer, or where nothing was needed. */
const MARK: Record<ApiImagingCheckState, { icon: "tick-circle" | "warning-2" | "info-circle"; cls: string }> = {
  ok: { icon: "tick-circle", cls: "text-success" },
  not_needed: { icon: "tick-circle", cls: "text-success" },
  passed: { icon: "warning-2", cls: "text-warning-soft-foreground" },
  pending: { icon: "warning-2", cls: "text-warning-soft-foreground" },
  not_asked: { icon: "warning-2", cls: "text-warning-soft-foreground" },
  none_on_file: { icon: "info-circle", cls: "text-muted-foreground" },
}

/** Safety checks: the saved events of the order, the oldest first, then the four checks with who answered and when. */
function SafetyCard({ page }: { page: ApiImagingPrepPage }) {
  const t = useTranslations("imaging.prep")
  const { prep } = page
  const text = usePrepText(page)
  return (
    <ImgCard title={t("safety")} text={t("safetyText")}>
      <ol className="flex flex-col">
        {prep.timeline.map((l, i) => (
          <TimelineLine key={`${l.kind}-${l.at}-${i}`} page={page} line={l} before={i === 0 ? null : prep.timeline[i - 1].at} last={i === prep.timeline.length - 1} />
        ))}
      </ol>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {prep.checks.map((c) => {
          const bad = c.answers.find((a) => MARK[a.state].icon === "warning-2")
          const mark = MARK[(bad ?? c.answers[0]).state]
          return (
            <div key={c.kind} className="flex items-start gap-2 rounded-lg border p-3">
              <Icon name={mark.icon} size={18} className={cn("mt-px shrink-0", mark.cls)} />
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-xs text-muted-foreground">{text.label[c.kind]}</dt>
                {c.answers.map((a, i) => {
                  const about = text.about(c.answers, a)
                  const value = text.value(c.kind, a)
                  const who = text.who(a)
                  return (
                    <dd key={i} className="flex flex-col gap-0.5">
                      {about && (
                        <span className="text-xs text-muted-foreground">
                          <bdi>{about}</bdi>
                        </span>
                      )}
                      <span className="text-sm wrap-break-word text-foreground">
                        <bdi>{value ?? who}</bdi>
                      </span>
                      {value && who && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          <bdi>{who}</bdi>
                        </span>
                      )}
                    </dd>
                  )
                })}
              </div>
            </div>
          )
        })}
      </dl>
    </ImgCard>
  )
}

function TimelineLine({ page, line: l, before, last }: { page: ApiImagingPrepPage; line: ApiImagingTimelineLine; before: string | null; last: boolean }) {
  const t = useTranslations("imaging.prep")
  const tr = useTranslations("imaging.reason")
  const dates = useDates()
  const name = useApiName()
  const day = dates.short(new Date(l.at))
  // The day only where it changes; the first line has it when the order is not of today.
  const newDay = day !== dates.short(before ? new Date(before) : new Date())
  const person = l.kind === "ordered" && page.order.doctor ? page.order.doctor : l.by
  const some = l.exam_nos.length > 0 && l.exam_nos.length < page.exams.length
  const reason = RESCAN_REASONS.find((r) => r === l.reason)
  const detail = [
    some
      ? page.exams
          .filter((e) => l.exam_nos.includes(e.exam_no))
          .map((e) => name(e))
          .join(" · ")
      : null,
    l.dose_msv === null ? null : ltrRun(t("dose", { n: l.dose_msv })),
    l.agent && l.ml !== null ? t("contrastGiven", { agent: l.agent, ml: l.ml }) : (l.agent ?? (l.ml !== null ? t("contrastGiven", { agent: "—", ml: l.ml }) : null)),
    l.kind === "rescan" && reason ? tr(reason) : null,
    l.passed ? t("check.passed", { name: person ? name(person) : "—", reason: l.reason ?? "—" }) : person ? name(person) : null,
  ]
    .filter(Boolean)
    .join(" · ")
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      {!last && <span aria-hidden className="absolute start-[5px] top-4 bottom-0 w-px bg-border" />}
      <span aria-hidden className={cn("mt-1.5 size-[11px] shrink-0 rounded-full", dotOf(l))} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm text-foreground">
          <span className="me-2 text-xs text-muted-foreground tabular-nums">
            {newDay && <bdi>{day} </bdi>}
            <Latin>{riyadhTime(l.at)}</Latin>
          </span>
          {t(`event.${eventKey(l.kind)}`)}
        </span>
        <span className="text-xs wrap-break-word text-muted-foreground">
          <bdi>{detail}</bdi>
        </span>
        {l.reaction && (
          <span className="text-xs wrap-break-word text-destructive">
            <bdi>{[t("reaction"), l.reaction_note].filter(Boolean).join(" · ")}</bdi>
          </span>
        )}
      </div>
    </li>
  )
}
