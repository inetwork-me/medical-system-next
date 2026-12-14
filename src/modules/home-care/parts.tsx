"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Icon, type IconName } from "@/components/ds/icon"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import type { Priority, ServiceKey, Service, Source, UnitStatus, VisitStatus } from "./types"

/* Shared Home care atoms: LTR runs, cards, KPI tiles, chips, the unit icon tile and the notice. */

/** Latin text (unit ids, plates, phone numbers, times) kept LTR inside Arabic. */
export function Latin({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={cn("whitespace-nowrap tabular-nums", className)}>
      {children}
    </bdi>
  )
}
/** A Latin run inside a translated string: Unicode LTR isolate, so it never reorders in Arabic (plates, phones, AMB-02). */
export const ltrRun = (s: string) => `⁦${s}⁩`

/** Card (Home care widgets): title 18 SemiBold, 12 muted subtitle, an action at the end, content. */
export function HcCard({ title, text, action, className, children, id, flow }: { title: React.ReactNode; text?: React.ReactNode; action?: React.ReactNode; className?: string; children: React.ReactNode; id?: string; /** Guided-workflow hook (`data-flow`). */ flow?: string }) {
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

const TILE = {
  info: "bg-info-soft text-info-soft-foreground",
  success: "bg-success-soft text-success-soft-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  destructive: "bg-destructive-soft text-destructive-soft-foreground",
  muted: "bg-muted text-muted-foreground",
} as const
export type Tone = keyof typeof TILE
const TEXT: Record<Tone, string> = {
  info: "text-info-soft-foreground",
  success: "text-success-soft-foreground",
  warning: "text-warning-soft-foreground",
  destructive: "text-destructive",
  muted: "text-muted-foreground",
}

/** KPI tile (Figma "KPI row"): 32 px tinted icon tile + 14 muted label, 24 SemiBold value, a coloured 12 caption. */
export function Kpi({ icon, tone, label, value, caption }: { icon: IconName; tone: Tone; label: React.ReactNode; value: React.ReactNode; caption?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex items-center gap-3">
        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", TILE[tone])}>
          <Icon name={icon} size={18} />
        </span>
        <span className="min-w-0 flex-1 text-sm text-muted-foreground">{label}</span>
      </div>
      <div className="text-2xl font-semibold text-card-foreground tabular-nums">
        <bdi>{value}</bdi>
      </div>
      {caption && <span className={cn("text-xs tabular-nums", TEXT[tone])}>{caption}</span>}
    </div>
  )
}

/** Ambulance icon tile, tinted by the unit's status. */
export function UnitTile({ status, size = 32, className }: { status: UnitStatus; size?: number; className?: string }) {
  return (
    <span style={{ width: size, height: size }} className={cn("flex shrink-0 items-center justify-center rounded-lg", TILE[UNIT_TONE[status]], className)}>
      <Icon name="ambulance" size={Math.round(size / 2)} />
    </span>
  )
}

export const UNIT_TONE: Record<UnitStatus, Tone> = { onTheWay: "info", atPatient: "success", available: "success", delayed: "warning", maintenance: "destructive" }
const BADGE: Record<Tone, StatusTone> = { info: "info", success: "success", warning: "warning", destructive: "destructive", muted: "neutral" }

export function UnitBadge({ status, className }: { status: UnitStatus; className?: string }) {
  const t = useTranslations("homeCare.unitStatus")
  return (
    <StatusBadge tone={BADGE[UNIT_TONE[status]]} className={className}>
      {t(status)}
    </StatusBadge>
  )
}

const VISIT_TONE: Record<VisitStatus, StatusTone> = { waiting: "warning", assigned: "info", onTheWay: "info", atPatient: "success", done: "success", cancelled: "neutral" }
export function VisitBadge({ status, children, className }: { status: VisitStatus; children?: React.ReactNode; className?: string }) {
  const t = useTranslations("homeCare.visitStatus")
  return (
    <StatusBadge tone={VISIT_TONE[status]} className={className}>
      {children ?? t(status)}
    </StatusBadge>
  )
}

/** Small pill (Figma chip): neutral grey pill, or a dot badge for High / Urgent. */
export function Pill({ tone = "muted", className, children }: { tone?: Tone | "outline"; className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 w-fit shrink-0 items-center gap-1 rounded-sm px-2 text-xs font-medium whitespace-nowrap",
        tone === "outline" ? "border bg-card text-foreground" : tone === "muted" ? "bg-secondary text-muted-foreground" : TILE[tone],
        className
      )}
    >
      <bdi>{children}</bdi>
    </span>
  )
}

export function PriorityChip({ priority }: { priority: Priority }) {
  const t = useTranslations("homeCare.priority")
  if (priority === "routine") return <Pill>{t("routine")}</Pill>
  return <StatusBadge tone={priority === "urgent" ? "destructive" : "warning"}>{t(priority)}</StatusBadge>
}

export const SOURCE_ICON: Record<Source, IconName> = { nabdiApp: "heart", appointments: "calendar", callCentre: "call" }

/** "Services on board" chip: grey pill; oxygen with its level (red under 40 %), cold boxes with "cold box". */
export function ServiceChip({ s }: { s: Service }) {
  const t = useTranslations("homeCare.service")
  const low = s.key === "oxygen" && s.level !== undefined && s.level < 40
  const inService = s.state === "inService"
  const label =
    s.key === "oxygen"
      ? inService
        ? t("oxygenInService")
        : t("oxygenLevel", { n: s.level ?? 0 })
      : t(s.key as Exclude<ServiceKey, "oxygen">)
  if (low || inService)
    return (
      <StatusBadge tone={low ? "destructive" : "warning"} className="h-6 rounded-md px-2">
        {label}
      </StatusBadge>
    )
  return <span className="inline-flex h-6 items-center rounded-md bg-secondary px-2 text-xs text-muted-foreground">{label}</span>
}

/** Crew initials in small accent circles. */
export function Initials({ text, className }: { text: string; className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-primary", className)}>
      <Latin>{text}</Latin>
    </span>
  )
}

/** Notice with an icon: info (blue), success (green), warning, destructive, muted. */
export function HcNotice({ tone = "info", icon, title, children, className, flow }: { tone?: Tone; icon?: IconName; title?: React.ReactNode; children?: React.ReactNode; className?: string; /** Guided-workflow hook (`data-flow`). */ flow?: string }) {
  const icons: Record<Tone, IconName> = { info: "info-circle", success: "tick-circle", warning: "warning-2", destructive: "danger", muted: "gps" }
  return (
    <div role={tone === "destructive" ? "alert" : undefined} data-flow={flow} className={cn("flex items-start gap-2.5 rounded-lg p-3", TILE[tone], tone === "muted" && "bg-muted/70", className)}>
      <Icon name={icon ?? icons[tone]} size={18} className="mt-px shrink-0" />
      <div className="flex min-w-0 flex-col gap-0.5">
        {title && <span className="text-sm font-semibold">{title}</span>}
        {children && <span className={cn("text-xs", title && tone !== "info" && "text-foreground/80")}>{children}</span>}
      </div>
    </div>
  )
}

/** Thin progress line (unit cards): status-toned fill on a light track. */
export function Line({ value, tone }: { value: number; tone: Tone }) {
  const fill = { info: "bg-primary", success: "bg-success", warning: "bg-warning", destructive: "bg-destructive", muted: "bg-muted-foreground" }[tone]
  return (
    <span aria-hidden className="block h-1 w-full overflow-hidden rounded-full bg-card">
      <span className={cn("block h-full rounded-full", fill)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  )
}
