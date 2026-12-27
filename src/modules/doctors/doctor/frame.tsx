"use client"

import * as React from "react"
import { useSearchParams, useSelectedLayoutSegment } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { IfModule } from "@/lib/modules"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { DOCTORS_TODAY, employedOn, isBlocked, setupDone, type Doctor } from "../data"
import { DOCTOR_TABS, bookHref, doctorHref, type DoctorTab } from "../href"
import { useDoctor } from "../store"
import { useDoctorText } from "../text"
import type { Bi } from "@/lib/mock/bi"

/** `doctor` is null on the real session, where only the Overview, Credentials, Schedule, Patients, Performance and Settings tabs are on the API (the others keep the sample doctor, DOC-06). */
const LIVE_TABS: readonly DoctorTab[] = ["overview", "credentials", "schedule", "patients", "performance", "settings"]
const Ctx = React.createContext<{ doctor: Doctor | null; key: string; tab: DoctorTab } | null>(null)

/** The doctor of the current doctor page (inside DoctorFrame). */
export function useCurrentDoctor(): Doctor {
  const c = React.useContext(Ctx)
  if (!c?.doctor) throw new Error("useCurrentDoctor outside DoctorFrame")
  return c.doctor
}

/** The doctor id of the page (the sample key, or the API id on the real session). */
export function useDoctorKey(): string {
  const c = React.useContext(Ctx)
  if (!c) throw new Error("useDoctorKey outside DoctorFrame")
  return c.key
}

/** Active doctor tab (read from the route segment by the frame, which is the layout). */
export function useDoctorTab(): DoctorTab {
  return React.useContext(Ctx)?.tab ?? "overview"
}

function useSegmentTab(): DoctorTab {
  const seg = useSelectedLayoutSegment()
  return (DOCTOR_TABS as readonly string[]).includes(seg ?? "") ? (seg as DoctorTab) : "overview"
}

/**
 * Doctor page frame (Doctors · Doctor page · …, Header v2): the header shows Back · "Doctors" over the doctor's name;
 * the content starts with the doctor tabs (Overview · Schedule · Patients · Performance · Credentials · Settings) with
 * the tab's actions at the end. Mobile: Back · name · ⋯ replaces the app bar; the tabs scroll (the active one scrolls
 * into view, so the 4th tab on shows the end of the row). Settings adds the doctor to the breadcrumb.
 */
export function DoctorFrame({ children }: { children: React.ReactNode }) {
  const t = useTranslations("doctors.page")
  const tn = useTranslations("shell.nav")
  const { b } = useDoctorText()
  const id = useSearchParams().get("id") ?? ""
  const doctor = useDoctor(id)
  const tab = useSegmentTab()
  const live = useAuthMode() === "api"
  const value = React.useMemo(() => (doctor ? { doctor, key: doctor.key, tab } : null), [doctor, tab])
  const liveValue = React.useMemo(() => ({ doctor: null, key: id, tab }), [id, tab])

  // Real session: the Credentials, Schedule, Patients and Settings tabs read their own doctor from the API and draw their own header; the other tabs are not built yet.
  if (live && LIVE_TABS.includes(tab) && id) return <Ctx.Provider value={liveValue}>{children}</Ctx.Provider>

  if (!doctor) {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="people"
            title={t("notFoundTitle")}
            description={t("notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href="/doctors">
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

  const name = b(doctor.name)
  const crumbs = [{ label: tn("doctors"), href: "/doctors" }]
  if (tab === "settings") crumbs.push({ label: name, href: doctorHref(doctor.key) })
  return (
    <Ctx.Provider value={value}>
      <PageTitle title={name} crumbs={crumbs} back="/doctors" />
      <MobileBar name={doctor.name} doctorKey={doctor.key} />
      {children}
    </Ctx.Provider>
  )
}

/** A nurse is listed only (D268): the other tabs stay visible and switched off (D49). A therapist also has working hours (PHY-03). */
const NURSE_TABS: readonly DoctorTab[] = ["overview", "settings"]
const THERAPIST_TABS: readonly DoctorTab[] = ["overview", "schedule", "settings"]

/** Page body of a doctor tab: tabs row (+ the tab's actions) and the content. `role`: whose page it is, a doctor's by default. */
export function DoctorPage({ actions, className, role = "doctor", children }: { actions?: React.ReactNode; role?: "doctor" | "nurse" | "therapist"; className?: string; children: React.ReactNode }) {
  const key = useDoctorKey()
  const tab = useDoctorTab()
  const live = React.useContext(Ctx)?.doctor === null
  return (
    <PageContainer className={className}>
      <PageHeader mobileTabsFirst tabs={<DoctorTabs active={tab} doctorKey={key} live={live} on={role === "nurse" ? NURSE_TABS : role === "therapist" ? THERAPIST_TABS : LIVE_TABS} />} actions={actions} />
      {children}
    </PageContainer>
  )
}

/** Overview actions: Edit (→ Settings) · Book visit (→ Appointments; hidden when it's off or a required credential expired). */
export function OverviewActions() {
  const t = useTranslations("doctors.page")
  const d = useCurrentDoctor()
  return (
    <>
      {/* Primary first: a component passed as `actions` can't be re-ordered by the header (v12.5 / v13.1 rule). */}
      <IfModule id="appointments">
        <Button asChild className={cn((isBlocked(d) || !setupDone(d) || !employedOn(d, DOCTORS_TODAY)) && "hidden")}>
          <Link href={bookHref(d.key)}>
            <Icon name="calendar-add" size={24} />
            {t("book")}
          </Link>
        </Button>
      </IfModule>
      <Button variant="outline" asChild>
        <Link href={doctorHref(d.key, "settings")}>
          <Icon name="edit-2" size={24} />
          {t("edit")}
        </Link>
      </Button>
    </>
  )
}

/** Header of a doctor page on the real session: the title with the doctor's name, and the mobile bar. */
export function LiveDoctorHeader({ name, doctorKey }: { name: Bi; doctorKey: string }) {
  const tn = useTranslations("shell.nav")
  const { b } = useDoctorText()
  const crumbs = [{ label: tn("doctors"), href: "/doctors" }]
  // Settings adds the doctor to the breadcrumb, as on the sample doctor.
  if (useDoctorTab() === "settings") crumbs.push({ label: b(name), href: doctorHref(doctorKey) })
  return (
    <>
      <PageTitle title={b(name)} crumbs={crumbs} back="/doctors" />
      <MobileBar name={name} doctorKey={doctorKey} live />
    </>
  )
}

function MobileBar({ name, doctorKey, live }: { name: Bi; doctorKey: string; live?: boolean }) {
  const t = useTranslations("doctors.page")
  const { b } = useDoctorText()
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href="/doctors" aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{b(name)}</h1>
      {!live && <ActionMenu
        title={b(name)}
        trigger={
          <Button variant="ghost" size="icon" aria-label={t("more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[
          [
            { key: "schedule", icon: "calendar-2", label: t("tabs.schedule"), href: doctorHref(doctorKey, "schedule") },
            { key: "settings", icon: "setting-2", label: t("tabs.settings"), href: doctorHref(doctorKey, "settings") },
          ],
        ]}
      />}
    </div>
  )
}

/** Doctor tabs: muted track, active = card pill + shadow-xs (text only). Scrolls on mobile; the active tab scrolls into view. */
function DoctorTabs({ active, doctorKey, live, on: open }: { active: DoctorTab; doctorKey: string; live: boolean; on: readonly DoctorTab[] }) {
  const t = useTranslations("doctors.page")
  const tc = useTranslations("common.availability")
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
        {DOCTOR_TABS.map((key) => {
          const on = key === active
          // Real session: only the Overview, Credentials, Schedule, Patients, Performance and Settings tabs are on the API; the others stay visible and switched off (D49).
          if (live && !on && !open.includes(key)) {
            return (
              <span
                key={key}
                aria-disabled="true"
                title={tc("notAvailable")}
                className="inline-flex h-8 shrink-0 cursor-not-allowed items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground opacity-50"
              >
                {t(`tabs.${key}`)}
              </span>
            )
          }
          return (
            <Link
              key={key}
              data-flow={`dr-dtab-${key}`}
              ref={on ? activeRef : undefined}
              href={doctorHref(doctorKey, key)}
              aria-current={on ? "page" : undefined}
              data-state={on ? "active" : "inactive"}
              className={cn(
                "inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-[color,background-color,box-shadow]",
                "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
              )}
            >
              {t(`tabs.${key}`)}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
