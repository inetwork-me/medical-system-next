"use client"

import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { PURCHASING_HREF } from "./frame"
import { PoPage, PurchasingTab } from "./operations"
import { PurchasingTabLive } from "./purchasing-live"

/** Stock · Purchasing: the group's real orders on the API session, the design's sample orders in the sample build. */
export function PurchasingRoute() {
  return useAuthMode() === "api" ? <PurchasingTabLive /> : <PurchasingTab />
}

/** The page of one order is not on the API yet: a real session says so and never shows a sample order. */
export function PoPageRoute() {
  const t = useTranslations("stock.po")
  const tv = useTranslations("common.availability")
  if (useAuthMode() !== "api") return <PoPage />
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="truck"
          title={tv("notAvailable")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={PURCHASING_HREF}>{t("back")}</Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}
