"use client"

import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { IfModule } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"

/**
 * Dashboard › New appointment. Shown only to who may book: the same check as the New appointment page (appointments.create for
 * all branches or the own one). It runs in the browser because the session's permissions are only known there.
 */
export function DashboardNewAppointment() {
  const t = useTranslations("dashboard")
  if (!can("appointments", "create")) return null
  return (
    <IfModule id="appointments">
      <Button asChild>
        <Link href="/appointments/new">
          <Icon name="add" />
          {t("newAppointment")}
        </Link>
      </Button>
    </IfModule>
  )
}
