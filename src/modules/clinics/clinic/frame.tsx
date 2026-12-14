"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useSelectedLayoutSegment } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { IfModule } from "@/lib/modules"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import type { ApiClinicPage } from "@/lib/api"
import { isSettingUp, type Clinic } from "../data"
import { CLINIC_TABS, clinicHref, type ClinicTab } from "../href"
import { useClinicText } from "../text"
import { useDoctorCount, useForgetDoctorCount } from "./doctors-source"
import { useCanEditClinics } from "../rooms-source"
import { fromApi, useClinicPage } from "./source"

/** The clinic tabs that run on the API; the others stay visible, switched off and labelled on the real session (D49). */
const LIVE_TABS: readonly ClinicTab[] = ["overview", "doctors", "rooms", "services", "schedule", "settings"]

const Ctx = React.createContext<{ clinic: Clinic; tab: ClinicTab; setHoursDone: (done: boolean) => void; applyClinic: (a: ApiClinicPage) => void; reload: () => void } | null>(null)

/** The Schedule tab tells the frame when the clinic has hours or no longer has any, so the checklist and the setting-up banner follow at once (CLN-05). */
export function useMarkHoursDone(): (done: boolean) => void {
  const c = React.useContext(Ctx)
  return c ? c.setHoursDone : () => {}
}

/** Settings (CLN-04) hands the clinic the API answered after a save, a pause or an archive to the page, so the header and the tabs follow at once. */
export function useApplyClinic(): (a: ApiClinicPage) => void {
  const c = React.useContext(Ctx)
  return c ? c.applyClinic : () => {}
}

/** The clinic of the current clinic page (inside ClinicFrame). */
export function useCurrentClinic(): Clinic {
  const c = React.useContext(Ctx)
  if (!c) throw new Error("useCurrentClinic outside ClinicFrame")
  return c.clinic
}

/** Clinic key from ?id= */
export const useClinicKey = () => useSearchParams().get("id") ?? ""

/** Active clinic tab, from the route segment under /clinics/clinic (read by the frame, which is the layout). */
export function useClinicTab(): ClinicTab {
  return React.useContext(Ctx)?.tab ?? "overview"
}

function useSegmentTab(): ClinicTab {
  const seg = useSelectedLayoutSegment()
  return (CLINIC_TABS as readonly string[]).includes(seg ?? "") ? (seg as ClinicTab) : "overview"
}

/** Book visit → Appointments · New appointment with this clinic chosen (v13.2: every clinic is bookable). */
export function bookVisitHref(c: Clinic) {
  // On the real session the head of clinic is the doctor's id; in the sample build the clinic itself is chosen.
  if (c.live) return c.live.headId === null ? "/appointments/new" : `/appointments/new?doctor=${c.live.headId}`
  return `/appointments/new?clinic=${encodeURIComponent(c.key)}`
}

/**
 * Clinic page frame (Clinics · Clinic page · …, Header v2): the header shows Back · "Clinics" over the clinic name;
 * the content starts with the clinic tabs (Overview · Doctors · n · Schedule · Services & prices · Rooms · Settings)
 * with the tab's actions at the end. Mobile: Back · clinic name · ⋯ replaces the app bar; the tabs scroll (the active
 * one scrolls into view), then the actions as full-width buttons. Settings adds the clinic to the breadcrumb.
 */
export function ClinicFrame({ children }: { children: React.ReactNode }) {
  const t = useTranslations("clinics.page")
  const tr = useTranslations("common.actions")("tryAgain")
  const tn = useTranslations("shell.nav")
  const { b } = useClinicText()
  const { state, clinic, reload } = useClinicPage(useClinicKey())
  const tab = useSegmentTab()
  // The Doctors tab count follows an add or a remove made on its page; leaving the clinic forgets it.
  useForgetDoctorCount(clinic?.key ?? "")
  const [hoursDone, setHoursDone] = React.useState<{ key: string; done: boolean } | null>(null)
  // What a save answered replaces the clinic read first, until the clinic is read again.
  const [applied, setApplied] = React.useState<{ base: Clinic; clinic: Clinic } | null>(null)
  const current = clinic && applied?.base === clinic ? applied.clinic : clinic
  const value = React.useMemo(() => {
    if (!current || !clinic) return null
    const marked = current.live && hoursDone?.key === current.key ? { ...current, live: { ...current.live, checklist: { ...current.live.checklist, hours: hoursDone.done } } } : current
    return {
      clinic: marked,
      tab,
      setHoursDone: (done: boolean) => setHoursDone({ key: current.key, done }),
      applyClinic: (a: ApiClinicPage) => setApplied({ base: clinic, clinic: fromApi(a) }),
      reload,
    }
  }, [current, clinic, tab, hoursDone, reload])

  // The clinic loads first; the tabs are drawn when it has landed.
  if (state === "loading") {
    return (
      <PageContainer>
        <SkeletonCard />
      </PageContainer>
    )
  }

  if (state === "error") {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="danger"
            title={t("loadFailedTitle")}
            description={t("loadFailedText")}
            className="py-16"
            actions={
              <Button variant="outline" onClick={reload}>
                {tr}
              </Button>
            }
          />
        </div>
      </PageContainer>
    )
  }

  if (!clinic) {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="hospital"
            title={t("notFoundTitle")}
            description={t("notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href="/clinics">
                  <Icon name="arrow-left" size={16} />
                  {t("backToList")}
                </Link>
              </Button>
            }
          />
        </div>
      </PageContainer>
    )
  }

  const shown = value?.clinic ?? current ?? clinic
  const name = b(shown.name)
  const crumbs = [{ label: tn("clinics"), href: "/clinics" }]
  if (tab === "settings") crumbs.push({ label: name, href: clinicHref(clinic.key) })
  return (
    <Ctx.Provider value={value}>
      <PageTitle title={name} crumbs={crumbs} back="/clinics" />
      <MobileBar clinic={shown} />
      {children}
    </Ctx.Provider>
  )
}

/** Page body of a clinic tab: tabs row (+ the tab's actions) and the content. */
export function ClinicPage({ actions, className, children }: { actions?: React.ReactNode; className?: string; children: React.ReactNode }) {
  const clinic = useCurrentClinic()
  const tab = useClinicTab()
  return (
    <PageContainer className={className}>
      <PageHeader mobileTabsFirst tabs={<ClinicTabs active={tab} clinic={clinic} />} actions={actions} />
      {children}
    </PageContainer>
  )
}

/**
 * Overview actions: Book visit (→ Appointments, only when that module is on) · Edit (→ Settings). Passed to the header
 * as one component, so it lists its buttons primary FIRST (the group lays them out primary-rightmost).
 */
export function OverviewActions() {
  const t = useTranslations("clinics.page")
  const c = useCurrentClinic()
  const canEdit = useCanEditClinics()
  return (
    <>
      <IfModule id="appointments">
        <Button asChild className={cn(isSettingUp(c) && "hidden")}>
          <Link href={bookVisitHref(c)}>
            <Icon name="calendar-add" size={24} />
            {t("book")}
          </Link>
        </Button>
      </IfModule>
      {c.live && !canEdit ? null : (
        <Button variant="outline" asChild>
          <Link href={clinicHref(c.key, "settings")}>
            <Icon name="edit-2" size={24} />
            {t("edit")}
          </Link>
        </Button>
      )}
    </>
  )
}

function MobileBar({ clinic }: { clinic: Clinic }) {
  const t = useTranslations("clinics.page")
  const tc = useTranslations("clinics")
  const canEdit = useCanEditClinics()
  const { b } = useClinicText()
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href="/clinics" aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{b(clinic.name)}</h1>
      {(!clinic.live || canEdit) && (
        <ActionMenu
          title={b(clinic.name)}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[
            [{ key: "settings", icon: "setting-2", label: tc("menu.settings"), href: clinicHref(clinic.key, "settings") }],
          ]}
        />
      )}
    </div>
  )
}

/** Clinic tabs: muted track, active = card pill + shadow-xs (text only). Scrolls on mobile; the active tab scrolls into view. */
function ClinicTabs({ active, clinic }: { active: ClinicTab; clinic: Clinic }) {
  const doctorCount = useDoctorCount(clinic.key, clinic.live?.doctors ?? 0)
  const t = useTranslations("clinics.page")
  const activeRef = React.useRef<HTMLAnchorElement>(null)
  const navRef = React.useRef<HTMLElement>(null)
  // Scroll only the tab strip (scrollIntoView would also scroll the page sideways in RTL).
  React.useEffect(() => {
    const nav = navRef.current
    const el = activeRef.current
    if (!nav || !el) return
    const n = nav.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    if (r.left < n.left) nav.scrollBy({ left: r.left - n.left - 16 })
    else if (r.right > n.right) nav.scrollBy({ left: r.right - n.right + 16 })
  }, [active])
  return (
    <nav ref={navRef} aria-label={t("tabsLabel")} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-[3px]">
        {/* v13.2: Home care has no rooms (no Rooms tab); its Doctors tab is "Staff". */}
        {CLINIC_TABS.filter((key) => key !== "rooms" || clinic.hasRooms).map((key) => {
          const on = key === active
          const label = key === "doctors" ? t(clinic.kind === "homecare" ? "tabs.staff" : "tabs.doctors", { n: clinic.live ? doctorCount : clinic.doctors.length }) : t(`tabs.${key}`)
          // On the real session only some tabs are on the API: the others stay visible, switched off and labelled (D49).
          if (clinic.live && !LIVE_TABS.includes(key) && !on) {
            return (
              <UnavailableTip key={key} className="inline-flex cursor-not-allowed rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <span className="inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground opacity-60" aria-disabled="true">
                  {label}
                </span>
              </UnavailableTip>
            )
          }
          return (
            <Link
              key={key}
              data-flow={`cl-ctab-${key}`}
              ref={on ? activeRef : undefined}
              href={clinicHref(clinic.key, key)}
              aria-current={on ? "page" : undefined}
              data-state={on ? "active" : "inactive"}
              className={cn(
                "inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-[color,background-color,box-shadow]",
                "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
              )}
            >
              {label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
