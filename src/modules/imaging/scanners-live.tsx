"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import {
  ApiError,
  callNextImagingPatient,
  setImagingScannerStatus,
  type ApiImagingAttentionLine,
  type ApiImagingBoardScanner,
  type ApiImagingName,
  type ApiImagingQueueRow,
  type ApiImagingScannerBoard,
  type ApiImagingScannerSet,
} from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { minutesSince, riyadhTime, useHolds } from "@/modules/labs/worklist-source"
import { patientHref } from "@/modules/patients/href"
import { MODALITY, PREP_GUIDE } from "./data"
import { ImagingFrame } from "./frame"
import { IMAGING_HREF } from "./href"
import { ImgCard, ImgChip, Latin, PriorityChip, ScannerBadge, ltrRun } from "./parts"
import { useScannerBoard, wholeBoard, type ScannersSource } from "./scanners-source"
import { useImgText } from "./text"
import type { Modality } from "./types"

const StartScanLive = dynamic(() => import("./start-scan-live").then((m) => m.StartScanLive), { ssr: false })

/** The wait turns red from here. */
const LONG_WAIT = 15
const BY_HAND: ApiImagingScannerSet[] = ["ready", "cleaning", "maintenance", "down"]
const REASONS = ["moved", "position", "prep", "metal", "side"] as const

type Starting = { no: string; patient: ApiImagingQueueRow["patient"] }
type Named = ApiImagingName | null | undefined

/** Names of the API and of the scan types in the page's language. */
function useNames() {
  const { ar, b } = useImgText()
  const known = (type: string): type is Modality => type in MODALITY
  return {
    ar,
    name: (n: Named) => (n ? (ar ? n.name_ar : n.name_en) : ""),
    type: (x: string) => (known(x) ? b(MODALITY[x].name) : x),
    short: (x: string) => (known(x) ? b(MODALITY[x].short) : x),
  }
}

/**
 * Imaging · Scanners on the real API: who waits (Start, Call next), what runs on each scanner (its status is set by hand from the chip),
 * what needs attention today and the prep reminders, all from one call that is asked again every 20 seconds.
 */
export function ScannersLive() {
  const t = useTranslations("imaging.scanners")
  const tn = useTranslations("shell.nav")
  const mayScan = useHolds("imaging.scans.run")
  const src = useScannerBoard()
  const [starting, setStarting] = React.useState<Starting | null>(null)
  const [printing, setPrinting] = React.useState<{ board: ApiImagingScannerBoard; now: number } | null>(null)
  const [preparing, setPreparing] = React.useState(false)
  const { board } = src
  const next = board?.queue.next

  const print = async () => {
    setPreparing(true)
    try {
      setPrinting(await wholeBoard())
    } catch {
      toast.error(t("printFailed"), { retry: () => void print() })
    } finally {
      setPreparing(false)
    }
  }

  return (
    <ImagingFrame
      counts={board?.counts}
      actions={
        <>
          <Button variant="outline" onClick={() => void print()} disabled={!board || preparing || printing !== null}>
            <Icon name="printer" size={24} />
            {t("print")}
          </Button>
          {mayScan && (
            <Button onClick={() => next && setStarting(next)} disabled={!next}>
              <Icon name="scan" size={24} />
              {t("scanNext")}
            </Button>
          )}
        </>
      }
    >
      <PageTitle title={t("title")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <ScanQueue src={src} onStart={setStarting} />
          <ScannersToday src={src} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          {!!board?.attention.total && <NeedsAttention total={board.attention.total} lines={board.attention.lines} />}
          <PrepGuide />
        </div>
      </div>
      {starting && <StartScanLive order={starting} onOpenChange={(o) => !o && setStarting(null)} onStarted={src.refresh} onChanged={src.refresh} />}
      {printing && <PrintedBoard board={printing.board} now={printing.now} onDone={() => setPrinting(null)} />}
    </ImagingFrame>
  )
}

/** Skeleton rows until the first read lands, or the try-again state when it failed. */
function CardState({ src, rows, children }: { src: ScannersSource; rows: number; children: (board: ApiImagingScannerBoard) => React.ReactNode }) {
  const t = useTranslations("imaging.scanners")
  const tcm = useTranslations("common")
  if (src.board) return children(src.board)
  if (src.failed) {
    return (
      <EmptyState
        icon="danger"
        title={t("loadFailed")}
        description={t("loadFailedText")}
        className="py-8"
        actions={
          <Button variant="outline" size="sm" onClick={src.reload}>
            {tcm("actions.tryAgain")}
          </Button>
        }
      />
    )
  }
  return (
    <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  )
}

/** The patient's name, a link to the file for those who may open it. */
function PatientName({ patient, className }: { patient: ApiImagingName & { id: number }; className?: string }) {
  const { name } = useNames()
  if (!isModuleEnabled("patients") || !can("patients")) return <span className={cn("text-sm font-medium text-foreground", className)}>{name(patient)}</span>
  return (
    <Link
      href={patientHref(String(patient.id))}
      className={cn("rounded-sm text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50", className)}
    >
      {name(patient)}
    </Link>
  )
}

/** "CT chest · Rescan · X-ray wrist (Held for today)". */
function useExamLine() {
  const t = useTranslations("imaging.scanners")
  const { name } = useNames()
  return (r: ApiImagingQueueRow) =>
    [...r.exams.map(name), ...(r.exams.some((e) => e.rescan) ? [t("rescanLine")] : []), ...r.held.map((e) => `${name(e)} (${t("held")})`)].join(" · ")
}

/* ------------------------------------------------------------------ queue */

function ScanQueue({ src, onStart }: { src: ScannersSource; onStart: (s: Starting) => void }) {
  const t = useTranslations("imaging.scanners")
  const tw = useTranslations("imaging.worklist")
  const { name, short } = useNames()
  const mayCall = useHolds("imaging.checkin")
  const [calling, setCalling] = React.useState(false)
  const queue = src.board?.queue

  const callNext = async () => {
    setCalling(true)
    try {
      const { data: c } = await callNextImagingPatient()
      if (c) {
        const [ticket, who] = [ltrRun(c.ticket ?? "—"), name(c.patient)]
        toast.success(t("called"), { description: <bdi>{c.scanner ? t("calledText", { ticket, name: who, room: name(c.scanner) }) : `${ticket} · ${who}`}</bdi> })
      } else toast.warning(t("nobodyToCall"))
      src.refresh()
    } catch {
      toast.error(t("callFailed"), { description: t("saveFailedText"), retry: () => void callNext() })
    } finally {
      setCalling(false)
    }
  }

  return (
    <ImgCard
      title={t("queue")}
      text={queue && (queue.total ? t("queueText", { n: queue.total, types: queue.types.map(short).join(" · ") }) : t("queueEmpty"))}
      action={
        mayCall && (
          <Button variant="outline" size="sm" onClick={() => void callNext()} disabled={!queue?.total || calling}>
            <Icon name="notification" size={20} />
            {t("callNext")}
          </Button>
        )
      }
    >
      <CardState src={src} rows={4}>
        {({ queue: q }) =>
          q.rows.length === 0 ? (
            <EmptyState icon="scan" title={t("queueNone")} description={t("queueNoneText")} className="py-8" />
          ) : (
            <div className="flex flex-col gap-4">
              <ul className="flex flex-col">
                {q.rows.map((r) => (
                  <QueueRow key={r.patient.id} r={r} now={src.now} first={r === q.rows.find((x) => x.start_no)} onStart={onStart} />
                ))}
              </ul>
              {src.hasMore && (
                <Button variant="outline" size="sm" className="self-center" onClick={src.showMore} disabled={src.loadingMore}>
                  {tw("showMore")}
                </Button>
              )}
            </div>
          )
        }
      </CardState>
    </ImgCard>
  )
}

function QueueRow({ r, now, first, onStart }: { r: ApiImagingQueueRow; now: number; first: boolean; onStart: (s: Starting) => void }) {
  const t = useTranslations("imaging.scanners")
  const tc = useTranslations("imaging.checkIn")
  const { ar, type } = useNames()
  const mayScan = useHolds("imaging.scans.run")
  const lineOf = useExamLine()
  const wait = minutesSince(r.since, now)
  const { start_no: no } = r
  return (
    <li className="flex flex-wrap items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
      <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-lg bg-accent text-sm font-semibold text-primary tabular-nums">
        <Latin>{r.ticket ?? "—"}</Latin>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <PatientName patient={r.patient} />
          <PriorityChip priority={r.stat ? "stat" : "routine"} statOnly />
        </span>
        <span className="text-xs text-muted-foreground">
          <bdi>
            {lineOf(r)} · <Latin>{r.order_nos.join(" · ")}</Latin>
          </bdi>
        </span>
        <span className="flex flex-wrap gap-1">
          {[...new Set(r.exams.map((e) => e.type))].map((x) => (
            <ImgChip key={x} tone="info">
              {type(x)}
            </ImgChip>
          ))}
          {r.preps.map((p) => (
            <ImgChip key={p.en}>{ar ? p.ar : p.en}</ImgChip>
          ))}
        </span>
      </div>
      <span className={cn("text-xs font-medium tabular-nums", wait >= LONG_WAIT ? "text-destructive" : "text-muted-foreground")}>{t("waiting", { n: wait })}</span>
      {no === null ? (
        <span className="text-xs text-warning-soft-foreground">{tc("waitKidney")}</span>
      ) : (
        mayScan && (
          <Button size="sm" variant={first ? "default" : "outline"} onClick={() => onStart({ no, patient: r.patient })}>
            {t("start")}
          </Button>
        )
      )}
    </li>
  )
}

/* ------------------------------------------------------------------ scanners */

function ScannersToday({ src }: { src: ScannersSource }) {
  const t = useTranslations("imaging.scanners")
  const { name } = useNames()
  const mayScan = useHolds("imaging.scans.run")
  const all = src.board?.scanners
  const count = (...s: ApiImagingBoardScanner["status"][]) => all?.filter((x) => s.includes(x.status)).length ?? 0
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <ImgCard
      title={t("today")}
      text={all && t("todayText", { n: all.length, used: count("busy", "cleaning"), down: count("down") })}
      action={
        mayScan && (
          <UnavailableTip>
            <Button variant="outline" size="sm" disabled>
              <Icon name="calendar-add" size={20} />
              {t("book")}
            </Button>
          </UnavailableTip>
        )
      }
      className="@container/sc"
    >
      <CardState src={src} rows={4}>
        {({ scanners }) =>
          scanners.length === 0 ? (
            <EmptyState icon="monitor" title={t("none")} className="py-8" />
          ) : (
            <>
              <div className="hidden overflow-hidden rounded-lg border @2xl/sc:block">
                <table className="w-full table-fixed border-collapse text-sm">
                  <colgroup>
                    <col className="w-[16%]" />
                    <col />
                    <col className="w-[20%]" />
                    <col className="w-[11%]" />
                    <col className="w-[11%]" />
                    <col className="w-[15%]" />
                  </colgroup>
                  <thead className="bg-muted">
                    <tr>
                      {(["scanner", "patient", "model", "started", "ends", "status"] as const).map((k) => (
                        <th key={k} className={th}>
                          {t(`col.${k}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {scanners.map((s) => (
                      <tr key={s.code} className="border-t">
                        <td className={cn(td, "font-medium")}>
                          <Latin>{s.code}</Latin>
                        </td>
                        <td className={cn(td, "truncate")}>{s.running?.patient ? name(s.running.patient) : <span className="text-muted-foreground">—</span>}</td>
                        <td className={cn(td, "truncate text-muted-foreground")}>
                          <Latin>{s.model ?? "—"}</Latin>
                        </td>
                        <td className={cn(td, "text-muted-foreground tabular-nums")}>{s.running ? riyadhTime(s.running.started_at) : "—"}</td>
                        <td className={cn(td, "text-muted-foreground tabular-nums")}>{s.running ? riyadhTime(s.running.ends_at) : "—"}</td>
                        <td className={td}>
                          <ScannerStatusChip s={s} onChanged={src.refresh} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="flex flex-col @2xl/sc:hidden">
                {scanners.map((s) => (
                  <li key={s.code} className="flex items-center gap-3 border-b py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium">
                        <bdi>
                          <Latin>{s.code}</Latin>
                          {s.model && (
                            <>
                              {" · "}
                              <Latin>{s.model}</Latin>
                            </>
                          )}
                        </bdi>
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        <bdi>{s.running ? [name(s.running.patient), riyadhTime(s.running.started_at)].filter(Boolean).join(" · ") : "—"}</bdi>
                      </span>
                    </div>
                    <ScannerStatusChip s={s} onChanged={src.refresh} />
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </CardState>
    </ImgCard>
  )
}

/** The status chip. A technologist sets it by hand from a menu on the chip; while a scan runs it is a plain chip. */
function ScannerStatusChip({ s, onChanged }: { s: ApiImagingBoardScanner; onChanged: () => void }) {
  const t = useTranslations("imaging.scanners")
  const ts = useTranslations("imaging.scannerStatus")
  const mayScan = useHolds("imaging.scans.run")
  // What was just picked shows at once, until the next read of the page answers.
  const [picked, setPicked] = React.useState<{ over: ApiImagingBoardScanner; status: ApiImagingScannerSet } | null>(null)
  const status = picked?.over === s ? picked.status : s.status

  const set = async (to: ApiImagingScannerSet) => {
    setPicked({ over: s, status: to })
    try {
      await setImagingScannerStatus(s.code, to)
    } catch (e) {
      setPicked(null)
      if (e instanceof ApiError && e.status === 409) toast.warning(t("scannerRunning", { scanner: ltrRun(s.code) }))
      else {
        toast.error(t("statusFailed", { scanner: ltrRun(s.code) }), { description: t("saveFailedText"), retry: () => void set(to) })
        return
      }
    }
    onChanged()
  }

  if (!mayScan || s.running) return <ScannerBadge status={status} />
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${t("setStatus", { scanner: ltrRun(s.code) })} · ${ts(status)}`}
        className="inline-flex cursor-pointer items-center gap-1 rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ScannerBadge status={status} />
        <Icon name="arrow-down-1" size={14} className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={status}
          onValueChange={(v) => {
            const to = BY_HAND.find((x) => x === v)
            if (to && to !== status) void set(to)
          }}
        >
          {BY_HAND.map((x) => (
            <DropdownMenuRadioItem key={x} value={x}>
              {ts(x)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/* ------------------------------------------------------------------ attention and prep */

function NeedsAttention({ total, lines }: { total: number; lines: ApiImagingAttentionLine[] }) {
  const t = useTranslations("imaging.scanners")
  return (
    <ImgCard title={t("attention")} text={t("attentionCount", { n: total })} className="h-full">
      <ul className="flex flex-col">
        {lines.map((l) => (
          <AttentionLine key={`${l.kind}-${l.exam?.exam_no ?? l.scanner}`} l={l} />
        ))}
      </ul>
    </ImgCard>
  )
}

function AttentionLine({ l }: { l: ApiImagingAttentionLine }) {
  const t = useTranslations("imaging.scanners")
  const tr = useTranslations("imaging.reasonShort")
  const tl = useTranslations("imaging.worklist.line")
  const { name, type } = useNames()
  const rescan = l.kind === "rescan"
  const reason = REASONS.find((x) => x === l.reason)
  const what = l.kind === "reaction" ? t("reaction", { type: type(l.exam?.type ?? "") }) : l.kind === "down" ? "" : [reason && tr(reason), name(l.exam)].filter(Boolean).join(" · ")
  return (
    <li className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg",
          rescan ? "bg-destructive-soft text-destructive-soft-foreground" : "bg-warning-soft text-warning-soft-foreground"
        )}
      >
        <Icon name={rescan ? "refresh" : "warning-2"} size={18} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {l.patient ? (
          <PatientName patient={l.patient} className="truncate" />
        ) : (
          <span className="truncate text-sm font-medium">
            <Latin>{l.scanner ?? "—"}</Latin>
          </span>
        )}
        {what && (
          <span className="truncate text-xs text-muted-foreground">
            <bdi>{what}</bdi>
          </span>
        )}
      </div>
      {l.kind === "down" ? (
        <ScannerBadge status="down" />
      ) : (
        <ImgChip tone={rescan ? "destructive" : l.kind === "held" ? "warning" : "neutral"}>
          <bdi>{rescan ? t("rescanning") : l.kind === "held" ? t("held") : l.at ? tl("toReport", { time: riyadhTime(l.at) }) : "—"}</bdi>
        </ImgChip>
      )}
    </li>
  )
}

/** The six short texts of the screen; the contrast line says the same rule as check-in. */
function PrepGuide() {
  const t = useTranslations("imaging.scanners")
  const { b } = useImgText()
  return (
    <ImgCard title={t("prep")} text={t("prepText")}>
      <ol className="flex flex-col gap-3">
        {PREP_GUIDE.map((p, i) => (
          <li key={p.what.en} className="flex items-start gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground tabular-nums">{i + 1}</span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">{b(p.what)}</span>
              <span className="text-xs text-muted-foreground">{i === 0 ? t("prepCt") : b(p.how)}</span>
            </div>
          </li>
        ))}
      </ol>
    </ImgCard>
  )
}

/* ------------------------------------------------------------------ print */

/** The queue and the scanners on paper: next to the page (hidden on screen), it opens the browser's print window once and goes away. */
function PrintedBoard({ board, now, onDone }: { board: ApiImagingScannerBoard; now: number; onDone: () => void }) {
  const t = useTranslations("imaging.scanners")
  const tw = useTranslations("imaging.worklist.col")
  const tp = useTranslations("imaging.priority")
  const ts = useTranslations("imaging.scannerStatus")
  const dates = useDates()
  const { name } = useNames()
  const lineOf = useExamLine()
  const doneRef = React.useRef(onDone)
  React.useEffect(() => {
    doneRef.current = onDone
  })
  React.useEffect(() => {
    const done = () => doneRef.current()
    window.addEventListener("afterprint", done)
    const id = window.setTimeout(() => window.print(), 0)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener("afterprint", done)
    }
  }, [])
  const cell = "border-b px-1.5 py-1.5 text-start align-top"
  return createPortal(
    <div data-imaging-list className="hidden bg-white text-xs text-black print:block">
      <h1 className="text-base font-semibold">{t("title")}</h1>
      <p className="pb-3">{`${dates.weekdayShort(board.date)} ${dates.dayMonth(board.date)}`}</p>
      <h2 className="text-sm font-semibold">{t("queue")}</h2>
      {board.queue.rows.length === 0 ? (
        <p className="pb-4">{t("queueNone")}</p>
      ) : (
        <table className="mb-4 w-full border-collapse">
          <tbody>
            {board.queue.rows.map((r) => (
              <tr key={r.patient.id} className="break-inside-avoid">
                <td className={cell}>
                  <Latin>{r.ticket ?? "—"}</Latin>
                </td>
                <td className={cell}>
                  {name(r.patient)}
                  {r.stat && ` · ${tp("stat")}`}
                </td>
                <td className={cell}>{lineOf(r)}</td>
                <td className={cell}>
                  <span className="sr-only">{tw("order")}</span>
                  <Latin>{r.order_nos.join(" · ")}</Latin>
                </td>
                <td className={cell}>{t("waiting", { n: minutesSince(r.since, now) })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h2 className="text-sm font-semibold">{t("today")}</h2>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {(["scanner", "patient", "model", "started", "ends", "status"] as const).map((k) => (
              <th key={k} className={cn(cell, "font-semibold")}>
                {t(`col.${k}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {board.scanners.map((s) => (
            <tr key={s.code} className="break-inside-avoid">
              <td className={cell}>
                <Latin>{s.code}</Latin>
              </td>
              <td className={cell}>{name(s.running?.patient) || "—"}</td>
              <td className={cell}>
                <Latin>{s.model ?? "—"}</Latin>
              </td>
              <td className={cell}>{s.running ? riyadhTime(s.running.started_at) : "—"}</td>
              <td className={cell}>{s.running ? riyadhTime(s.running.ends_at) : "—"}</td>
              <td className={cell}>{ts(s.status)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    document.body
  )
}
