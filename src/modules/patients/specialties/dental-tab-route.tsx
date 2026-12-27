"use client"

import { useAuthMode } from "@/components/shell/session"
import { LiveTabLayout } from "../profile/activity-live"
import { TabLayout } from "../profile/tabs"
import { DentalTab } from "./dental-tab"
import { LiveDentalTab } from "./dental-tab-live"

/**
 * The Dental tab: the patient's chart, plan and history on the real session, the sample record in the sample build.
 * In a file of its own, so the other tabs of the patient file do not load the dental cards.
 */
export function DentalRoute() {
  return useAuthMode() === "api" ? (
    <LiveTabLayout>
      <LiveDentalTab />
    </LiveTabLayout>
  ) : (
    <TabLayout>
      <DentalTab />
    </TabLayout>
  )
}
