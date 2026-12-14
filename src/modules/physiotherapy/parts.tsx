"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { patientHref } from "@/modules/patients/href"
import { ImgChip } from "@/modules/imaging/parts"
import type { BoardStatus } from "./data"
import { usePtText } from "./text"
import type { Bi } from "@/lib/mock/bi"
import type { CareType, Progress, PtPatient, SessionStatus, Trend } from "./types"

/* Shared Physiotherapy atoms. Cards, chips, key-value rows and notices are the Imaging atoms (same DS widgets). */

export { ImgCard as PtCard, ImgChip as PtChip, KvRow, Latin, Notice, ltrRun, type ChipTone } from "@/modules/imaging/parts"

const SESSION_TONE: Record<SessionStatus, StatusTone> = {
  upcoming: "info",
  checked_in: "neutral",
  in_session: "warning",
  note_to_write: "info",
  done: "success",
  missed: "destructive",
  cancelled: "neutral",
}
export function SessionBadge({ status, className }: { status: SessionStatus; className?: string }) {
  const t = useTranslations("physiotherapy.status")
  return (
    <StatusBadge tone={SESSION_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}

/** Type column: Post-op and Pediatric are soft red chips, Clinic is an outlined chip. */
export function TypeChip({ type, className }: { type: CareType; className?: string }) {
  const t = useTranslations("physiotherapy.type")
  return (
    <ImgChip tone={type === "clinic" ? "neutral" : "destructive"} className={className}>
      {t(type)}
    </ImgChip>
  )
}

const PROGRESS_TONE: Record<Progress, StatusTone> = { report_due: "destructive", on_track: "success", slow: "warning", normal: "neutral" }
export function ProgressBadge({ progress }: { progress: Progress }) {
  const t = useTranslations("physiotherapy.progress")
  return <StatusBadge tone={PROGRESS_TONE[progress]}>{t(progress)}</StatusBadge>
}

const BOARD_TONE: Record<BoardStatus, StatusTone> = { in_session: "info", free: "success", break: "warning", leave: "destructive" }
export function BoardBadge({ status }: { status: BoardStatus }) {
  const t = useTranslations("physiotherapy.board")
  return <StatusBadge tone={BOARD_TONE[status]}>{t(status)}</StatusBadge>
}

/** Measure trend: Below goal (amber chip), Above goal (red chip), Improving (blue chip), On goal (muted text). */
export function TrendChip({ trend }: { trend: Trend }) {
  const t = useTranslations("physiotherapy.trend")
  if (trend === "on") return <span className="text-xs text-muted-foreground">{t("on")}</span>
  return <ImgChip tone={trend === "below" ? "warning" : trend === "above" ? "destructive" : "info"}>{t(trend)}</ImgChip>
}
export const TREND_TEXT: Record<Trend, string> = {
  below: "text-warning-soft-foreground",
  above: "text-destructive",
  improving: "text-info-soft-foreground",
  on: "text-foreground",
}

export const DOT_BG: Record<string, string> = {
  amber: "bg-amber-400",
  red: "bg-red-500",
  violet: "bg-violet-400",
  sky: "bg-sky-400",
  gray: "bg-gray-400",
}
/** A coloured dot and a short muted label (waiting room chips, equipment). */
export function DotLabel({ tone, children, className }: { tone: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT_BG[tone] ?? tone)} />
      {children}
    </span>
  )
}

/** Program chips: the first `n`, then "+rest". */
export function ProgramChips({ items, n = 2 }: { items: Bi[]; n?: number }) {
  const { b } = usePtText()
  const more = items.length - n
  return (
    <div className="flex flex-wrap items-center gap-1">
      {items.slice(0, n).map((x) => (
        <ImgChip key={x.en} className="h-6">
          {b(x)}
        </ImgChip>
      ))}
      {more > 0 && <ImgChip className="h-6">{`+${more}`}</ImgChip>}
    </div>
  )
}

/** Avatar + name (link to the patient file while Patients is on) + a muted line. */
export function PatientWho({ p, sub }: { p: PtPatient; sub: React.ReactNode }) {
  const { b } = usePtText()
  const linked = p.patientId && isModuleEnabled("patients")
  const name = <span className="truncate text-sm font-medium text-foreground">{b(p.name)}</span>
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{p.initials}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        {linked ? (
          <Link href={patientHref(p.patientId!)} className="truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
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

/** Clip / photo placeholder (no video store yet): a dark tile with a soft figure, like the scan placeholder. */
export function ClipThumb({ label, selected, className }: { label: string; selected?: boolean; className?: string }) {
  return (
    <div className={cn("relative flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-lg bg-[#0f1626]", selected && "ring-2 ring-primary", className)}>
      <span aria-hidden className="size-10 rounded-full bg-[radial-gradient(circle_at_40%_35%,#c9ced6,#59606b_70%)] opacity-90" />
      <span className="px-2 text-center text-xs text-white/90">{label}</span>
    </div>
  )
}
