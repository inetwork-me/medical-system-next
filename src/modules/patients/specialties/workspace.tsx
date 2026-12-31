"use client"

import { patientHref } from "@/modules/patients/href"
import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { BottomNav } from "@/components/shell/mobile-nav"
import type { Bi } from "@/lib/mock/bi"
import { bareMrn } from "@/lib/mrn"
import { usePatient, useText } from "../profile/use-patient"
import { specialtyHref } from "./data"

/**
 * Full-screen specialty workspace (Eyes & Dental · workspace screens): no sidebar or app header.
 * Workspace bar (64px): back · breadcrumb over the title · patient chip + insurance · mode tabs · actions (xl+).
 * Below xl (tablet design) the bar keeps back · title · actions and the mode tabs move to the top of the content.
 */

export type WorkspaceKind = "eye" | "dental"
const MODES: Record<WorkspaceKind, { key: string; href: (id: string) => string }[]> = {
  eye: [
    { key: "exam", href: specialtyHref.eyeExam },
    { key: "anatomy", href: specialtyHref.eyeAnatomy },
    { key: "compare", href: specialtyHref.eyeCompare },
  ],
  dental: [
    { key: "chart", href: (id) => specialtyHref.dentalChart(id) },
    { key: "3d", href: specialtyHref.dental3d },
    { key: "plan", href: specialtyHref.dentalPlan },
    { key: "gums", href: specialtyHref.dentalGums },
  ],
}

/** The modes that are on the API. */
const LIVE_MODES: Record<WorkspaceKind, readonly string[]> = { eye: [], dental: ["chart", "3d", "plan", "gums"] }

/** The patient of the workspace bar. */
export type WorkspacePatient = { id: string; name: string; initials: string; age: number | null; mrn: string; insurance: string | null }

/** The same patient with both languages; the shell picks the one on screen. */
export type WorkspacePerson = Omit<WorkspacePatient, "name" | "insurance"> & { name: Bi; insurance: Bi | null }

/** A page-sized message instead of the workspace. */
export function WorkspaceMessage(props: React.ComponentProps<typeof EmptyState>) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-4">
      <EmptyState {...props} />
    </main>
  )
}

/** The patient is not in the user's files (or does not exist). */
export function WorkspaceNotFound() {
  const tp = useTranslations("patients")
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-4">
      <EmptyState
        icon="profile-2user"
        title={tp("page.notFoundTitle")}
        description={tp("page.notFoundText")}
        actions={
          <Button variant="outline" asChild>
            <Link href="/patients">{tp("page.backToList")}</Link>
          </Button>
        }
      />
    </main>
  )
}

/** Tooltip of a control that is on the screen but not connected yet. */
export function WorkspaceUnavailable({ className, children }: { className?: string; children: React.ReactNode }) {
  const t = useTranslations("common.availability")
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} data-unavailable className={cn("inline-flex cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", className)}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{t("notAvailable")}</TooltipContent>
    </Tooltip>
  )
}

/** The workspace of the sample build: the patient comes from the session store. */
export function Workspace({
  kind,
  mode,
  actions,
  mobileTitle,
  children,
}: {
  kind: WorkspaceKind
  mode: string
  /** Bar actions; render compact (icon) variants with `xl:hidden` / full ones with `max-xl:hidden` as the design does. */
  actions?: React.ReactNode
  /** Phone layout of a view-only screen (Dental · 3D view 390): plain bar with this title, no mode tabs, bottom nav. */
  mobileTitle?: string
  children: React.ReactNode
}) {
  const { b } = useText()
  const data = usePatient()
  if (!data) return <WorkspaceNotFound />
  const { patient: p, record } = data
  return (
    <WorkspaceShell
      kind={kind}
      mode={mode}
      patient={{ id: p.id, name: b(p.name), initials: p.initials, age: p.age, mrn: p.mrn, insurance: record.details.insurance ? b(record.details.insurance) : null }}
      back={kind === "eye" ? specialtyHref.eyes(p.id) : specialtyHref.dental(p.id)}
      actions={actions}
      mobileTitle={mobileTitle}
    >
      {children}
    </WorkspaceShell>
  )
}

/** The bar and the frame. Without a patient (still loading) the bar shows placeholders. */
export function WorkspaceShell({
  kind,
  mode,
  patient,
  person,
  live,
  back: backTo,
  offModes: off,
  actions,
  mobileTitle,
  children,
}: {
  kind: WorkspaceKind
  mode: string
  patient?: WorkspacePatient | null
  person?: WorkspacePerson
  /** The real session: the modes that are not on the API yet are switched off and Back opens the Dental tab. */
  live?: boolean
  back?: string
  /** Modes whose page is not connected yet: shown, switched off and labelled. */
  offModes?: string[]
  actions?: React.ReactNode
  mobileTitle?: string
  children: React.ReactNode
}) {
  const t = useTranslations("specialties.ws")
  const tp = useTranslations("patients")
  const { b } = useText()
  const p: WorkspacePatient | null = person ? { ...person, name: b(person.name), insurance: person.insurance ? b(person.insurance) : null } : (patient ?? null)
  const back = backTo ?? (p ? (kind === "dental" ? specialtyHref.dental(p.id) : patientHref(p.id)) : "/patients")
  const offModes = live ? MODES[kind].filter((m) => m.key !== mode && !LIVE_MODES[kind].includes(m.key)).map((m) => m.key) : off
  const title = t(kind === "eye" ? "titleEye" : "titleDental")
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b bg-card px-4 xl:px-6">
        <Button variant="outline" size="icon-sm" asChild>
          <Link href={back} aria-label={t("back")}>
            <Icon name="arrow-left" size={20} />
          </Link>
        </Button>
        {mobileTitle && <h1 className="min-w-0 flex-1 truncate text-lg font-semibold md:hidden">{mobileTitle}</h1>}
        <div className={cn("flex min-w-0 flex-1 flex-col xl:flex-none", mobileTitle && "max-md:hidden")}>
          <nav aria-label={t("breadcrumb")} className="flex items-center gap-1.5 text-xs">
            <Link href="/patients" className="text-primary hover:underline max-sm:hidden">
              {tp("title")}
            </Link>
            <span className="text-muted-foreground max-sm:hidden">/</span>
            {p ? (
              <Link href={patientHref(p.id)} className="truncate text-primary hover:underline">
                {p.name}
              </Link>
            ) : (
              <Skeleton className="h-4 w-24" />
            )}
            <span className="text-muted-foreground">/</span>
            <span className="text-muted-foreground">{t(kind === "eye" ? "crumbEyes" : "crumbDental")}</span>
          </nav>
          <h1 className="truncate text-base font-semibold">{title}</h1>
        </div>
        <span aria-hidden className="hidden h-8 w-px bg-border xl:block" />
        {p ? (
          <div className="hidden items-center gap-2.5 xl:flex">
            <span className="flex size-8 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground" aria-hidden>
              {p.initials}
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-medium">{p.name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {p.age !== null && t("patientMeta", { age: p.age })} <bdi dir="ltr">MRN {bareMrn(p.mrn)}</bdi>
              </span>
            </span>
            {p.insurance && <span className="rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-medium text-info-soft-foreground">{p.insurance}</span>}
          </div>
        ) : (
          <Skeleton className="hidden h-8 w-44 xl:block" />
        )}
        <ModeTabs kind={kind} mode={mode} id={p?.id ?? null} off={offModes} className="mx-auto hidden xl:flex" />
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      </header>
      <div className={cn("flex flex-1 flex-col gap-4 p-4 md:p-6 xl:p-4", mobileTitle && "max-md:p-0 max-md:pb-24")}>
        <ModeTabs kind={kind} mode={mode} id={p?.id ?? null} off={offModes} className={cn("xl:hidden", mobileTitle && "max-md:hidden")} fill />
        {children}
      </div>
      {mobileTitle && <BottomNav className="md:hidden" />}
    </div>
  )
}

function ModeTabs({ kind, mode, id, off, className, fill }: { kind: WorkspaceKind; mode: string; id: string | null; off?: string[]; className?: string; fill?: boolean }) {
  const t = useTranslations("specialties.ws.modes")
  return (
    <nav aria-label={t("label")} className={cn("max-w-full overflow-x-auto [scrollbar-width:none]", className)}>
      <div className={cn("flex gap-0.5 rounded-lg bg-muted p-[3px]", fill ? "w-full min-w-max *:flex-1" : "w-fit")}>
        {MODES[kind].map((m) => {
          const on = m.key === mode
          const label = t(`${kind}.${m.key}` as "dental.chart")
          if (off?.includes(m.key))
            return (
              <WorkspaceUnavailable key={m.key} className="rounded-md">
                <button
                  type="button"
                  disabled
                  className="inline-flex h-8 w-full shrink-0 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground opacity-50"
                >
                  {label}
                </button>
              </WorkspaceUnavailable>
            )
          if (id === null)
            return (
              <span key={m.key} aria-current={on ? "page" : undefined} className="inline-flex h-8 shrink-0 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground">
                {label}
              </span>
            )
          return (
            <Link
              key={m.key}
              href={m.href(id)}
              aria-current={on ? "page" : undefined}
              data-state={on ? "active" : "inactive"}
              className="inline-flex h-8 shrink-0 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs"
            >
              {label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
