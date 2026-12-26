"use client"

import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { usePageTitle } from "@/components/shell/page-title"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { SHIFTS_HREF } from "./frame"
import { HandoverPage, ShiftsTab } from "./shifts"
import { ShiftsTabLive } from "./shifts-live"

/** Treasury · Shifts: the branch's real shifts on the API session, the design's sample shifts in the sample build. */
export function ShiftsRoute() {
  return useAuthMode() === "api" ? <ShiftsTabLive /> : <ShiftsTab />
}

/** Treasury · Handover: not on the API yet, so a real session says so instead of showing a sample shift. */
export function HandoverRoute() {
  return useAuthMode() === "api" ? <HandoverSoon /> : <HandoverPage />
}

function HandoverSoon() {
  const t = useTranslations("treasury")
  const tc = useTranslations("common.availability")
  usePageTitle({ title: t("live.soonTitle"), mobileTitle: true, crumbs: [{ label: t("handover.back"), href: SHIFTS_HREF }] })
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="strongbox"
          title={tc("notAvailable")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={SHIFTS_HREF}>{t("handover.back")}</Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}
