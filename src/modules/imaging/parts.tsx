"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Icon, type IconName } from "@/components/ds/icon"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import type { ExamStatus, FindingFlag, OrderStatus, Priority, ScannerStatus } from "./types"
import type { ReadFlag } from "./machine"

/* Shared Imaging atoms: chips, badges, cards, key-value rows, the scan placeholder. */

/** Latin text (codes, units, exam numbers) kept LTR inside Arabic. */
export function Latin({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={cn("whitespace-nowrap tabular-nums", className)}>
      {children}
    </bdi>
  )
}
/** A Latin run inside a translated string: Unicode LTR isolate, so it never reorders in Arabic. */
export const ltrRun = (s: string) => `⁦${s}⁩`

const CHIP_TONES = {
  neutral: "border border-border bg-card text-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  info: "bg-info-soft text-info-soft-foreground",
  destructive: "bg-destructive-soft text-destructive-soft-foreground",
  success: "bg-success-soft text-success-soft-foreground",
  muted: "bg-muted text-muted-foreground",
} as const
export type ChipTone = keyof typeof CHIP_TONES

/** Small chip (DS chip, small): pill, 12 Medium. */
export function ImgChip({ tone = "neutral", className, children }: { tone?: ChipTone; className?: string; children: React.ReactNode }) {
  return (
    <span
      data-slot="img-chip"
      className={cn("inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2.5 py-0.75 text-xs font-medium whitespace-nowrap", CHIP_TONES[tone], className)}
    >
      {children}
    </span>
  )
}

export function PriorityChip({ priority, statOnly, className }: { priority: Priority; statOnly?: boolean; className?: string }) {
  const t = useTranslations("imaging.priority")
  if (priority === "routine" && statOnly) return null
  return (
    <ImgChip tone={priority === "stat" ? "destructive" : "neutral"} className={className}>
      {t(priority)}
    </ImgChip>
  )
}

export const STATUS_TONE: Record<OrderStatus, StatusTone> = {
  to_scan: "neutral",
  to_report: "info",
  to_sign: "warning",
  reported: "success",
  rescan: "destructive",
  cancelled: "neutral",
}
export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const t = useTranslations("imaging.status")
  return (
    <StatusBadge tone={STATUS_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}

const EXAM_TONE: Record<ExamStatus, StatusTone> = {
  ordered: "neutral",
  checked_in: "neutral",
  scanning: "info",
  to_report: "info",
  to_sign: "warning",
  reported: "success",
  rescan: "destructive",
  cancelled: "neutral",
}
export function ExamStatusBadge({ status, className }: { status: ExamStatus; className?: string }) {
  const t = useTranslations("imaging.examStatus")
  return (
    <StatusBadge tone={EXAM_TONE[status]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}

export const FLAG_TONE: Record<FindingFlag, ChipTone> = { normal: "muted", mild: "info", abnormal: "warning", critical: "destructive" }
export const FLAG_TEXT: Record<FindingFlag, string> = {
  normal: "text-muted-foreground",
  mild: "text-info-soft-foreground",
  abnormal: "text-warning-soft-foreground",
  critical: "text-destructive",
}
/** Finding flag: Normal is muted text; Mild, Abnormal and Critical are chips. */
export function FlagChip({ flag, className }: { flag: FindingFlag; className?: string }) {
  const t = useTranslations("imaging.flag")
  if (flag === "normal") return <span className={cn("text-xs text-muted-foreground", className)}>{t("normal")}</span>
  return (
    <ImgChip tone={FLAG_TONE[flag]} className={className}>
      {t(flag)}
    </ImgChip>
  )
}

const READ_TONE: Record<ReadFlag, ChipTone> = { critical: "destructive", compare: "info", suspicious: "warning", normal: "success" }
export function ReadFlagChip({ flag }: { flag: ReadFlag }) {
  const t = useTranslations("imaging.readFlag")
  return <ImgChip tone={READ_TONE[flag]}>{t(flag)}</ImgChip>
}

const SCANNER_TONE: Record<ScannerStatus, StatusTone> = { busy: "info", ready: "success", cleaning: "warning", down: "destructive", maintenance: "warning" }
export function ScannerBadge({ status }: { status: ScannerStatus }) {
  const t = useTranslations("imaging.scannerStatus")
  return <StatusBadge tone={SCANNER_TONE[status]}>{t(status)}</StatusBadge>
}

/** Card (Imaging widgets): title 18 SemiBold, 12 muted subtitle, optional action, content. */
export function ImgCard({
  title,
  text,
  action,
  className,
  children,
  id,
  flow,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
  id?: string
  /** Guided-workflow hook (`data-flow`). */
  flow?: string
}) {
  const auto = React.useId()
  const hid = id ?? auto
  return (
    <section aria-labelledby={hid} data-flow={flow} className={cn("flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5", className)}>
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={hid} className="text-lg font-semibold text-foreground">
            {title}
          </h2>
          {text && <p className="text-xs text-muted-foreground tabular-nums">{text}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

/** Key–value row (side cards, dialogs): label 12 muted, value 14; `tone` colours the value. */
export function KvRow({ label, children, tone }: { label: React.ReactNode; children: React.ReactNode; tone?: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-3 border-b py-3 first:pt-0 last:border-b-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("text-sm", tone ?? "text-foreground")}>{children}</dd>
    </div>
  )
}

/** Notice (info / warning / destructive) with an icon; `action` sits at the end. */
export function Notice({
  tone = "info",
  icon,
  title,
  children,
  action,
  className,
  flow,
}: {
  tone?: "info" | "warning" | "destructive" | "success"
  icon?: IconName
  title?: React.ReactNode
  children?: React.ReactNode
  action?: React.ReactNode
  className?: string
  /** Guided-workflow hook (`data-flow`). */
  flow?: string
}) {
  const tones = {
    info: "bg-info-soft text-info-soft-foreground",
    warning: "bg-warning-soft text-warning-soft-foreground",
    destructive: "border border-destructive/30 bg-destructive-soft text-destructive-soft-foreground",
    success: "bg-success-soft text-success-soft-foreground",
  }
  const icons: Record<string, IconName> = { info: "info-circle", warning: "warning-2", destructive: "danger", success: "tick-circle" }
  return (
    <div role={tone === "destructive" ? "alert" : undefined} data-flow={flow} className={cn("flex flex-col gap-3 rounded-lg p-3 sm:flex-row sm:items-center", tones[tone], className)}>
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Icon name={icon ?? icons[tone]} size={20} className="mt-px shrink-0" />
        <div className="flex min-w-0 flex-col gap-0.5">
          {title && <span className="text-sm font-semibold">{title}</span>}
          {children && <span className="text-xs">{children}</span>}
        </div>
      </div>
      {action}
    </div>
  )
}

/* ------------------------------------------------------------------ scan placeholder */

/**
 * Placeholder scan image (no PACS yet): a dark tile with soft shapes per series type. `window` tweaks brightness /
 * contrast like the viewer's window presets; `zoom` scales it.
 */
export function ScanImage({ kind, className, window: w = "default", zoom = 1, slice = 0 }: { kind: string; className?: string; window?: string; zoom?: number; slice?: number }) {
  const filter = { default: "none", brain: "contrast(1.1)", bone: "contrast(1.8) brightness(1.15)", soft: "contrast(0.9) brightness(1.05)", lung: "contrast(1.4) brightness(0.8)" }[w] ?? "none"
  const shift = (slice % 20) - 10
  const shapes: Record<string, React.ReactNode> = {
    brain: (
      <>
        <ellipse cx="50" cy="50" rx="34" ry="40" fill="#9aa3ad" />
        <ellipse cx="50" cy="50" rx="30" ry="36" fill="#5d6670" />
        <ellipse cx={42 + shift * 0.1} cy="50" rx="10" ry="18" fill="#3a4047" />
        <ellipse cx={58 - shift * 0.1} cy="50" rx="10" ry="18" fill="#3a4047" />
        <path d="M24 40 Q22 50 26 62 L30 60 Q27 50 29 41 Z" fill="#e2e6ea" opacity="0.85" />
      </>
    ),
    bone: (
      <>
        <ellipse cx="50" cy="50" rx="34" ry="40" fill="#e9edf1" />
        <ellipse cx="50" cy="50" rx="30" ry="36" fill="#1f242a" />
        <line x1="26" y1="38" x2="31" y2="47" stroke="#0b0d10" strokeWidth="1.2" />
      </>
    ),
    coronal: (
      <>
        <ellipse cx="50" cy="44" rx="30" ry="32" fill="#8c95a0" />
        <rect x="44" y="70" width="12" height="24" rx="4" fill="#b8c0c8" />
        <ellipse cx="50" cy="44" rx="24" ry="26" fill="#535b64" />
      </>
    ),
    sagittal: (
      <>
        <path d="M22 60 Q20 20 55 16 Q84 18 80 52 Q78 70 60 74 L52 96 L44 96 L44 74 Q26 72 22 60 Z" fill="#8c95a0" />
        <path d="M30 56 Q30 28 55 24 Q74 28 72 52 Q70 64 56 66 Q36 66 30 56 Z" fill="#545c65" />
      </>
    ),
    neck: (
      <>
        <ellipse cx="50" cy="52" rx="30" ry="24" fill="#7f8892" />
        <circle cx="50" cy="60" r="7" fill="#e6eaee" />
        <circle cx="50" cy="40" r="5" fill="#2b3036" />
      </>
    ),
    spine: (
      <>
        {[18, 32, 46, 60, 74].map((y) => (
          <rect key={y} x="40" y={y} width="20" height="11" rx="2" fill="#dfe4e8" />
        ))}
        <rect x="30" y="10" width="6" height="84" rx="3" fill="#6b737c" />
      </>
    ),
    lung: (
      <>
        <ellipse cx="50" cy="52" rx="40" ry="32" fill="#7a838d" />
        <ellipse cx="34" cy="50" rx="13" ry="22" fill="#14181c" />
        <ellipse cx="66" cy="50" rx="13" ry="22" fill="#14181c" />
        <circle cx="50" cy="56" r="8" fill="#a9b1b9" />
      </>
    ),
    chest: (
      <>
        <ellipse cx="50" cy="52" rx="40" ry="32" fill="#8a939c" />
        <ellipse cx="34" cy="50" rx="13" ry="22" fill="#3a4148" />
        <ellipse cx="66" cy="50" rx="13" ry="22" fill="#3a4148" />
        <circle cx="54" cy="58" r="10" fill="#b2bac2" />
      </>
    ),
    xray: (
      <>
        <rect x="16" y="12" width="68" height="80" rx="18" fill="#3b4148" />
        <ellipse cx="36" cy="48" rx="12" ry="26" fill="#14181c" />
        <ellipse cx="64" cy="48" rx="12" ry="26" fill="#14181c" />
        <rect x="47" y="14" width="6" height="74" rx="3" fill="#c9d0d6" />
      </>
    ),
    mri: (
      <>
        <rect x="20" y="10" width="60" height="84" rx="20" fill="#555d66" />
        <rect x="42" y="14" width="16" height="76" rx="6" fill="#a6aeb6" />
        <ellipse cx="50" cy="52" rx="20" ry="10" fill="#2a2f35" />
      </>
    ),
    us: (
      <>
        <path d="M50 8 L92 80 Q50 96 8 80 Z" fill="#2d3238" />
        <ellipse cx="50" cy="56" rx="14" ry="10" fill="#0b0d10" />
        <path d="M20 70 Q50 60 80 70" stroke="#6f7780" strokeWidth="2" fill="none" />
      </>
    ),
    mammo: (
      <>
        <path d="M8 10 Q70 20 82 55 Q70 88 8 92 Z" fill="#7d8690" />
        <circle cx="46" cy="44" r="4" fill="#d8dde2" />
      </>
    ),
  }
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={cn("block bg-[#0b0d10]", className)} style={{ filter }} preserveAspectRatio="xMidYMid meet">
      <g style={{ transform: `scale(${zoom})`, transformOrigin: "50% 50%" }}>{shapes[kind] ?? shapes.xray}</g>
    </svg>
  )
}
