"use client"

import { patientHref } from "@/modules/patients/href"
import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { BottomNav } from "@/components/shell/mobile-nav"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import type { Bi } from "@/lib/mock/bi"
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

type WorkspaceProps = {
  kind: WorkspaceKind
  mode: string
  /** Bar actions; render compact (icon) variants with `xl:hidden` / full ones with `max-xl:hidden` as the design does. */
  actions?: React.ReactNode
  /** Phone layout of a view-only screen (Dental · 3D view 390): plain bar with this title, no mode tabs, bottom nav. */
  mobileTitle?: string
  children: React.ReactNode
}

/** Who the workspace is about: the header of the bar. */
export type WorkspacePerson = { id: string; name: Bi; initials: string; age: number | null; mrn: string; insurance: Bi | null }

export function Workspace(props: WorkspaceProps) {
  const data = usePatient()
  if (!data) return <WorkspaceNotFound />
  const { patient: p, record } = data
  return <WorkspaceShell {...props} person={{ id: p.id, name: p.name, initials: p.initials, age: p.age, mrn: p.mrn, insurance: record.details.insurance ?? null }} />
}

/** A page-sized message instead of the workspace. */
export function WorkspaceMessage(props: React.ComponentProps<typeof EmptyState>) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-4">
      <EmptyState {...props} />
    </main>
  )
}

export function WorkspaceNotFound() {
  const tp = useTranslations("patients")
  return (
    <WorkspaceMessage
      icon="profile-2user"
      title={tp("page.notFoundTitle")}
      description={tp("page.notFoundText")}
      actions={
        <Button variant="outline" asChild>
          <Link href="/patients">{tp("page.backToList")}</Link>
        </Button>
      }
    />
  )
}

/** The modes that are on the API. */
const LIVE_MODES: Record<WorkspaceKind, readonly string[]> = { eye: [], dental: ["chart", "plan"] }

/**
 * The workspace around any patient. `live` is the real session: the modes that are not on the API yet stay visible and switched
 * off (D49). Back opens the Dental tab; for the eyes it opens the patient file, because the Eyes tab is not on the API yet.
 */
export function WorkspaceShell({ kind, mode, actions, mobileTitle, children, person: p, live }: WorkspaceProps & { person: WorkspacePerson; live?: boolean }) {
  const t = useTranslations("specialties.ws")
  const tp = useTranslations("patients")
  const { b } = useText()
  const back = live && kind === "eye" ? patientHref(p.id) : kind === "eye" ? specialtyHref.eyes(p.id) : specialtyHref.dental(p.id)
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
            <Link href={patientHref(p.id)} className="truncate text-primary hover:underline">
              {b(p.name)}
            </Link>
            <span className="text-muted-foreground">/</span>
            <span className="text-muted-foreground">{t(kind === "eye" ? "crumbEyes" : "crumbDental")}</span>
          </nav>
          <h1 className="truncate text-base font-semibold">{title}</h1>
        </div>
        <span aria-hidden className="hidden h-8 w-px bg-border xl:block" />
        <div className="hidden items-center gap-2.5 xl:flex">
          <span className="flex size-8 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground" aria-hidden>
            {p.initials}
          </span>
          <span className="flex flex-col">
            <span className="text-sm font-medium">{b(p.name)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {t("patientMeta", { age: p.age ?? "—" })} <bdi dir="ltr">MRN {p.mrn}</bdi>
            </span>
          </span>
          {p.insurance && (
            <span className="rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-medium text-info-soft-foreground">{b(p.insurance)}</span>
          )}
        </div>
        <ModeTabs kind={kind} mode={mode} id={p.id} live={live} className="mx-auto hidden xl:flex" />
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      </header>
      <div className={cn("flex flex-1 flex-col gap-4 p-4 md:p-6 xl:p-4", mobileTitle && "max-md:p-0 max-md:pb-24")}>
        <ModeTabs kind={kind} mode={mode} id={p.id} live={live} className={cn("xl:hidden", mobileTitle && "max-md:hidden")} fill />
        {children}
      </div>
      {mobileTitle && <BottomNav className="md:hidden" />}
    </div>
  )
}

function ModeTabs({ kind, mode, id, live, className, fill }: { kind: WorkspaceKind; mode: string; id: string; live?: boolean; className?: string; fill?: boolean }) {
  const t = useTranslations("specialties.ws.modes")
  return (
    <nav aria-label={t("label")} className={cn("max-w-full overflow-x-auto [scrollbar-width:none]", className)}>
      <div className={cn("flex gap-0.5 rounded-lg bg-muted p-[3px]", fill ? "w-full min-w-max *:flex-1" : "w-fit")}>
        {MODES[kind].map((m) => {
          const on = m.key === mode
          const label = t(`${kind}.${m.key}` as "dental.chart")
          if (live && !on && !LIVE_MODES[kind].includes(m.key))
            return (
              <UnavailableTip key={m.key} className="inline-flex shrink-0 cursor-not-allowed rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <span aria-disabled="true" className="pointer-events-none inline-flex h-8 w-full items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground opacity-50">
                  {label}
                </span>
              </UnavailableTip>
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
