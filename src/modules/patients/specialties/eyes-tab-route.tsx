"use client"

import { useAuthMode } from "@/components/shell/session"
import { LiveTabLayout } from "../profile/activity-live"
import { TabLayout } from "../profile/tabs"
import { EyesTab } from "./eyes-tab"
import { LiveEyesTab } from "./eyes-tab-live"

/**
 * The Eyes tab: the latest eye exam and the exam history on the real session, the sample record in the sample build.
 * In a file of its own, so the other tabs of the patient file do not load the eye cards.
 */
export function EyesRoute() {
  return useAuthMode() === "api" ? (
    <LiveTabLayout>
      <LiveEyesTab />
    </LiveTabLayout>
  ) : (
    <TabLayout>
      <EyesTab />
    </TabLayout>
  )
}
