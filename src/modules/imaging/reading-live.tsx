"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { saveBlob } from "@/lib/export/files"
import { exportImagingReading, type ApiImagingReadingRow } from "@/lib/api"
import { TAB_PERMISSIONS } from "@/config/modules"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { NoAccessCard } from "@/components/shell/permissions"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { minutesSince, riyadhTime, riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { patientHref } from "@/modules/patients/href"
import { ImagingFrame } from "./frame"
import { IMAGING_HREF, examHref } from "./href"
import { ImgChip, Latin, Notice, PriorityChip, ReadFlagChip } from "./parts"
import { useReadingList, type ReadingSource } from "./reading-source"
import { useImgText } from "./text"

const CallFromReport = dynamic(() => import("./exam/live/call").then((m) => m.CallFromReport), { ssr: false })

/** Reading target: a scanned exam should be read within 1 hour. */
const TARGET_MIN = 60

/**
 * Imaging · Reading ("Exams to read") on the real API: the orders of the branch with an exam to report or to sign, STAT first, then the earliest scan.
 * The red banner shows the critical finding whose call is due first; after a logged call the next one shows. The page asks again every 60 seconds.
 * On a restricted (VIP) file that is closed to the reader, Log call is switched off and says why.
 */
export function ReadingLive() {
  const t = useTranslations("imaging.reading")
  const tl = useTranslations("physiotherapy.plans")
  const tw = useTranslations("imaging.worklist")
  const tn = useTranslations("shell.nav")
  const tr = useTranslations("records.visit")
  const locale = useLocale()
  const { ar } = useImgText()
  const allowed = useHolds(TAB_PERMISSIONS["imaging.reading"])
  const exportAll = useHolds("imaging.export")
  const exportOwn = useHolds("imaging.export.own")
  const mayCall = useHolds("imaging.critical.log")
  const src = useReadingList(allowed)
  const [calling, setCalling] = React.useState<string | null>(null)
  const next = src.list?.critical.next

  const [exporting, setExporting] = React.useState(false)
  const leaving = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => leaving.current?.abort(), [])

  const exportList = async () => {
    const asking = new AbortController()
    leaving.current = asking
    setExporting(true)
    try {
      const blob = await exportImagingReading(locale === "ar" ? "ar" : "en", asking.signal)
      if (asking.signal.aborted) return
      if (!blob) {
        toast.message(tl("exportLater"), { description: tl("exportLaterText") })
        return
      }
      const file = `imaging-reading-${riyadhToday()}.xlsx`
      saveBlob(blob, file)
      toast.success(t("exported"), { description: file })
    } catch {
      if (asking.signal.aborted) return
      toast.error(t("exportFailed"), { description: tw("exportFailedText"), retry: () => void exportList() })
    } finally {
      if (!asking.signal.aborted) setExporting(false)
    }
  }

  const closeCall = () => {
    setCalling(null)
    src.refresh()
  }

  const title = <PageTitle title={t("title")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} />
  if (!allowed || src.refused) {
    return (
      <ImagingFrame counts={{}}>
        {title}
        <NoAccessCard module="imaging" />
      </ImagingFrame>
    )
  }

  const line = next && {
    name: ar ? next.patient.name_ar : next.patient.name_en,
    doctor: next.doctor ? (ar ? next.doctor.name_ar : next.doctor.name_en) : "—",
    time: riyadhTime(next.call_by),
  }

  return (
    <ImagingFrame
      counts={src.list?.counts}
      actions={
        (exportAll || exportOwn) && (
          <Button variant="outline" disabled={exporting} onClick={() => void exportList()}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      {title}
      {next && line && (
        <Notice
          tone="destructive"
          flow="im-crit-banner"
          title={t("banner", { n: src.list?.critical.total ?? 0 })}
          action={
            mayCall &&
            (next.restricted ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="inline-flex shrink-0 cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <Button data-flow="im-log-call" variant="destructive" disabled>
                      <Icon name="call-calling" size={20} />
                      {t("logCall")}
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>{tr("restrictedTitle")}</TooltipContent>
              </Tooltip>
            ) : (
              <Button data-flow="im-log-call" variant="destructive" onClick={() => setCalling(next.no)} className="shrink-0">
                <Icon name="call-calling" size={20} />
                {t("logCall")}
              </Button>
            ))
          }
        >
          <bdi>{next.text === null ? t("bannerPerson", line) : t("bannerText", { ...line, text: next.text })}</bdi>
        </Notice>
      )}

      <section aria-labelledby="img-read" data-tour="list" className="@container/rd flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/rd:p-5">
        <header className="flex flex-col gap-1">
          <h2 id="img-read" className="text-lg font-semibold text-foreground">
            {t("waitingTitle")}
          </h2>
          {src.list ? <p className="text-xs text-muted-foreground">{t("waitingText", { n: src.list.total })}</p> : !src.failed && <Skeleton className="h-4 w-56" />}
        </header>
        <List src={src} />
      </section>
      {calling && <CallFromReport key={calling} no={calling} onClose={closeCall} onSaved={closeCall} />}
    </ImagingFrame>
  )
}

function List({ src }: { src: ReadingSource }) {
  const t = useTranslations("imaging.reading")
  const tw = useTranslations("imaging.worklist")
  const tc = useTranslations("common.actions")
  const { list } = src

  if (!list) {
    if (src.failed) {
      return (
        <EmptyState
          icon="danger"
          title={t("loadFailed")}
          description={tw("loadFailedText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={src.reload}>
              {tc("tryAgain")}
            </Button>
          }
        />
      )
    }
    return (
      <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    )
  }
  if (list.rows.length === 0) return <EmptyState icon="tick-circle" title={t("empty")} description={t("emptyText")} className="py-12" />

  return (
    <>
      <Table rows={list.rows} now={src.now} />
      <ul className="flex flex-col @4xl/rd:hidden">
        {list.rows.map((o, i) => (
          <Card key={o.no} o={o} first={i === 0} now={src.now} />
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t("showing", { shown: list.rows.length, total: list.total })}</p>
      {src.hasMore && (
        <Button variant="outline" size="sm" className="self-center" onClick={src.showMore} disabled={src.loadingMore}>
          {tw("showMore")}
        </Button>
      )}
      {src.moreFailed && (
        <p role="alert" className="text-center text-xs text-destructive">
          {t("loadFailed")}
        </p>
      )}
    </>
  )
}

/** The wait since the scan was done, and whether it is past the target. */
function useWait(at: string | null, now: number) {
  const t = useTranslations("imaging.reading")
  if (at === null) return { text: "", time: "", late: false }
  const n = minutesSince(at, now)
  return { text: n >= 60 ? t("hm", { h: Math.floor(n / 60), m: n % 60 }) : t("m", { n }), time: riyadhTime(at), late: n > TARGET_MIN }
}

/** Read: the report form of an exam that has no report yet, the order page when something waits for its signature. */
function useReadHref() {
  const mayWrite = useHolds("imaging.reports.write")
  return (o: ApiImagingReadingRow) => {
    const exam = o.exams.some((e) => e.status === "to_sign") ? undefined : o.exams.find((e) => e.status === "to_report")
    return exam && mayWrite ? examHref(o.no, "write", { exam: exam.exam_no }) : examHref(o.no)
  }
}

function Table({ rows, now }: { rows: ApiImagingReadingRow[]; now: number }) {
  const t = useTranslations("imaging.reading")
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/rd:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[118px]" />
          <col />
          <col className="w-[230px]" />
          <col className="w-[150px]" />
          <col className="w-[86px]" />
          <col className="w-[100px]" />
          <col className="w-[96px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            {(["exam", "patient", "exams", "flags", "scanned", "waiting"] as const).map((k) => (
              <th key={k} className="h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4">
                {t(`col.${k}`)}
              </th>
            ))}
            <th className="pe-4">
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o, i) => (
            <Row key={o.no} o={o} first={i === 0} now={now} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Row({ o, first, now }: { o: ApiImagingReadingRow; first: boolean; now: number }) {
  const t = useTranslations("imaging.reading")
  const { ar, age } = useImgText()
  const wait = useWait(o.scanned_at, now)
  const href = useReadHref()
  const years = o.patient.age_months === null ? null : age({ ageMonths: o.patient.age_months })
  return (
    <tr className={cn("border-t", o.uncalled && "bg-destructive-soft")}>
      <td className="px-1.5 py-2.5 ps-4">
        <span className="inline-flex items-center gap-1.5 text-xs tabular-nums" dir="ltr">
          {o.no}
        </span>
        {o.priority === "stat" && <PriorityChip priority="stat" className="mt-1 flex" />}
      </td>
      <td className="px-1.5 py-2.5">
        <Who
          o={o}
          sub={
            ar ? (
              <>
                {years && `${years} · `}
                <Latin>{o.patient.mrn}</Latin>
              </>
            ) : (
              [o.patient.mrn, years].filter(Boolean).join(" · ")
            )
          }
        />
      </td>
      <td className="px-1.5 py-2.5">
        <div className="flex flex-wrap gap-1">
          {o.exams.map((e) => (
            <ImgChip key={e.exam_no} className="h-6">
              {ar ? e.name_ar : e.name_en}
            </ImgChip>
          ))}
        </div>
      </td>
      <td className="px-1.5 py-2.5">{o.flag && <ReadFlagChip flag={o.flag} />}</td>
      <td className="px-1.5 py-2.5 text-muted-foreground tabular-nums">{wait.time}</td>
      <td className={cn("px-1.5 py-2.5 font-medium tabular-nums", wait.late ? "text-destructive" : "text-foreground")}>
        <bdi>{wait.text}</bdi>
      </td>
      <td className="px-1.5 py-2.5 pe-4 text-end">
        <Button data-flow={first ? "im-read-first" : undefined} size="sm" variant={first ? "default" : "outline"} asChild>
          <Link href={href(o)}>{t("read")}</Link>
        </Button>
      </td>
    </tr>
  )
}

function Card({ o, first, now }: { o: ApiImagingReadingRow; first: boolean; now: number }) {
  const t = useTranslations("imaging.reading")
  const wait = useWait(o.scanned_at, now)
  const href = useReadHref()
  return (
    <li className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0">
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <Who
            o={o}
            sub={
              <bdi>
                <Latin>{o.no}</Latin>
                {wait.time && ` · ${wait.time}`}
              </bdi>
            }
          />
        </div>
        <Button data-flow={first ? "im-read-first" : undefined} variant="ghost" size="icon-sm" asChild>
          <Link href={href(o)} aria-label={t("openExam", { no: o.no })}>
            <Icon name="arrow-right-1" size={24} />
          </Link>
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <PriorityChip priority={o.priority} statOnly />
        {o.flag && <ReadFlagChip flag={o.flag} />}
        {wait.text && (
          <span className={cn("text-xs font-medium tabular-nums", wait.late ? "text-destructive" : "text-muted-foreground")}>
            <bdi>{t("waitingFor", { time: wait.text })}</bdi>
          </span>
        )}
      </div>
    </li>
  )
}

function Who({ o, sub }: { o: ApiImagingReadingRow; sub: React.ReactNode }) {
  const { ar } = useImgText()
  const linked = isModuleEnabled("patients") && can("patients")
  const name = <span className="truncate text-sm font-medium text-foreground">{ar ? o.patient.name_ar : o.patient.name_en}</span>
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{o.patient.initials}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        {linked ? (
          <Link href={patientHref(String(o.patient.id))} className="truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {name}
          </Link>
        ) : (
          name
        )}
        <span className="truncate text-xs text-muted-foreground tabular-nums">{sub}</span>
      </div>
    </div>
  )
}
