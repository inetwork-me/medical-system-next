"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { useAuthMode } from "@/components/shell/session"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { SUBS_HREF } from "./frame"
import { SalesFrameLive } from "./live"
import { SubscriptionPage, SubscriptionsTab } from "./subscriptions"
import { SalesSubscriptionsLive } from "./subscriptions-live"

/** Sales · Subscriptions: the plans of the hospital group and the subscribers of the branch on the API, the design's samples in the sample build. */
export function SalesSubscriptionsRoute() {
  return useAuthMode() === "api" ? <SalesSubscriptionsLive /> : <SubscriptionsTab />
}

/** Sales · Subscription page: not on the API yet, so a real session gets no sample subscription. */
export function SalesSubscriptionRoute() {
  return useAuthMode() === "api" ? <NotYet /> : <SubscriptionPage />
}

function NotYet() {
  const t = useTranslations("sales.sub")
  const later = useTranslations("common.availability")("notAvailable")
  return (
    <SalesFrameLive>
      <EmptyState
        icon="repeat"
        title={later}
        className="py-16"
        actions={
          <Button variant="outline" asChild>
            <Link href={SUBS_HREF}>{t("back")}</Link>
          </Button>
        }
      />
    </SalesFrameLive>
  )
}
