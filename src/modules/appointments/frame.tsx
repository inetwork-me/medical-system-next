"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { Icon } from "@/components/ds/icon";
import {
  ModuleTabsNav,
  PageContainer,
  PageHeader,
} from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { IfCan } from "@/components/shell/permissions";
import { can } from "@/lib/permissions";
import { useTabCounts } from "./calendar/data";
import { CalendarOverlays } from "./calendar/overlays";
import { AppointmentOverlays } from "./overlays";

/**
 * Shared Appointments frame (every tab): module tabs (Calendar · n, List · n, Waiting room · n, Doctor schedules,
 * Reports) with Export + New appointment at the end. Mobile: New appointment full width above the tabs.
 * The tab numbers come from the API (today's appointments and the arrived patients). `api` is the Calendar, whose
 * dialogs run on the API; the other tabs still use the session overlays until their own stories.
 */
export function AppointmentsFrame({
  onExport,
  api,
  children,
}: {
  onExport?: () => void;
  api?: boolean;
  children?: React.ReactNode;
}) {
  const t = useTranslations("appointments");
  const counts = useTabCounts();
  const Overlays = api ? CalendarOverlays : AppointmentOverlays;
  return (
    <PageContainer>
      <PageHeader
        tabs={
          <ModuleTabsNav
            module="appointments"
            counts={
              counts
                ? {
                    calendar: counts.calendar,
                    list: counts.list,
                    waiting: counts.waiting,
                  }
                : undefined
            }
          />
        }
        actions={
          <>
            {onExport && can("appointments", "export") && (
              <Button
                variant="outline"
                className="hidden md:inline-flex"
                onClick={onExport}
              >
                <Icon name="export" size={24} />
                {t("export")}
              </Button>
            )}
            <IfCan module="appointments" action="create">
              <Button asChild>
                <Link href="/appointments/new">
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
  );
}
