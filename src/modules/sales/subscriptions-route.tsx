"use client"

import { useAuthMode } from "@/components/shell/session"
import { SalesSubscriptionLive } from "./subscription-live"
import { SubscriptionPage, SubscriptionsTab } from "./subscriptions"
import { SalesSubscriptionsLive } from "./subscriptions-live"

/** Sales · Subscriptions: the plans of the hospital group and the subscribers of the branch on the API, the design's samples in the sample build. */
export function SalesSubscriptionsRoute() {
  return useAuthMode() === "api" ? <SalesSubscriptionsLive /> : <SubscriptionsTab />
}

/** Sales · Subscription page: one subscription of the branch on the API, the design's sample in the sample build. */
export function SalesSubscriptionRoute() {
  return useAuthMode() === "api" ? <SalesSubscriptionLive /> : <SubscriptionPage />
}
