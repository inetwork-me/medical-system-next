"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { IfCan } from "@/components/shell/permissions"
import { can } from "@/lib/permissions"
import { useAuthMode } from "@/components/shell/session"
import { useTabCounts } from "./calendar/data"
import { CalendarOverlays } from "./calendar/overlays"
import { TODAY } from "./data"
import { AppointmentOverlays } from "./overlays"
import { useAppointmentsOn } from "./store"

/**
 * Shared Appointments frame (every tab): module tabs (Calendar · n, List · n, Waiting room · n, Doctor schedules,
 * Reports) with Export + New appointment at the end. Mobile: New appointment full width above the tabs.
 * In `api` mode the tab numbers come from the API (unless a page passes its own `counts`); in `mock` mode they are the sample numbers.
 * `api` is the Calendar, whose dialogs run on the API; the other tabs still use the session overlays until their own stories.
 */
export function AppointmentsFrame({ onExport, api, counts, children }: { onExport?: () => void; api?: boolean; counts?: { calendar: number; list: number; waiting: number }; children?: React.ReactNode }) {
  const t = useTranslations("appointments")
  const live = useAuthMode() === "api"
  const fetched = useTabCounts(live && !counts)
  const today = useAppointmentsOn()(TODAY)
  const shown = counts ?? fetched
  const count = live ? shown?.calendar : (counts?.calendar ?? today.length)
  const waiting = live ? shown?.waiting : (counts?.waiting ?? today.filter((a) => a.status === "arrived").length)
  const Overlays = api ? CalendarOverlays : AppointmentOverlays
  return (
    <PageContainer>
      <PageHeader
        tabs={<ModuleTabsNav module="appointments" counts={live && !shown ? undefined : { calendar: count ?? 0, list: live ? (shown?.list ?? 0) : (counts?.list ?? count ?? 0), waiting: waiting ?? 0 }} />}
        actions={
          <>
            {onExport && can("appointments", "export") && (
              <Button variant="outline" className="hidden md:inline-flex" onClick={onExport}>
                <Icon name="export" size={24} />
                {t("export")}
              </Button>
            )}
            <IfCan module="appointments" action="create">
              <Button asChild>
                <Link data-flow="ap-new" href="/appointments/new">
                  <Icon name="calendar-add" size={24} />
                  {t("newAppointment")}
                </Link>
              </Button>
            </IfCan>
          </>
        }
      />
      <Overlays>{children}</Overlays>
    </PageContainer>
  )
}
