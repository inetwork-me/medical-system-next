"use client"

import { useTranslations } from "next-intl"

import { PageContainer } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { EmptyState } from "@/components/ds/states"
import { DispensePage, PharmacyTab } from "./pharmacy"
import { PharmacyQueueLive } from "./pharmacy-live"

/** Sales · Pharmacy: the real queue on the API session, the design's sample one in the sample build. */
export function PharmacyQueueRoute() {
  return useAuthMode() === "api" ? <PharmacyQueueLive /> : <PharmacyTab />
}

/** Sales · Dispense: not on the API yet, so a real session is told so and never sees the sample prescription. */
export function DispenseRoute() {
  const t = useTranslations("common.availability")
  const tp = useTranslations("sales.actions")
  if (useAuthMode() !== "api") return <DispensePage />
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState icon="document-text" title={tp("dispense")} description={t("notAvailable")} className="py-16" />
      </div>
    </PageContainer>
  )
}
