"use client"

import * as React from "react"

import { useAuthMode } from "@/components/shell/session"
import { PatientFrame } from "./frame"
import { LiveActivityTab, LiveTabLayout } from "./activity-live"
import { LiveFilesTab } from "./files-live"
import { LiveFrame, LiveOverviewLayout } from "./live"
import { LiveMedicalTab } from "./medical-live"
import { LivePaymentsTab } from "./payments-live"
import { OverviewLayout } from "./overview"
import { ActivityTab, FilesTab, MedicalTab, PaymentsTab, TabLayout, VisitsTab } from "./tabs"
import { LiveVisitsTab } from "./visits-live"

/** The patient file runs on the API when the app is signed in for real, and on the sample data in the sample build. */
export function PatientFrameRoute({ children }: { children: React.ReactNode }) {
  return useAuthMode() === "api" ? <LiveFrame>{children}</LiveFrame> : <PatientFrame>{children}</PatientFrame>
}

export function OverviewRoute() {
  return useAuthMode() === "api" ? <LiveOverviewLayout /> : <OverviewLayout />
}

/** The Activity tab: the filtered view of the audit log on the real session, the sample record in the sample build. */
export function ActivityRoute() {
  return useAuthMode() === "api" ? (
    <LiveTabLayout>
      <LiveActivityTab />
    </LiveTabLayout>
  ) : (
    <TabLayout>
      <ActivityTab />
    </TabLayout>
  )
}

/** The Visits tab: the patient's visits and appointments of the session branch on the real session, the sample record in the sample build. */
export function VisitsRoute() {
  return useAuthMode() === "api" ? (
    <LiveTabLayout>
      <LiveVisitsTab />
    </LiveTabLayout>
  ) : (
    <TabLayout>
      <VisitsTab />
    </TabLayout>
  )
}

/** The Files tab: the patient's papers in the secure file store on the real session, the sample record in the sample build. */
export function FilesRoute() {
  return useAuthMode() === "api" ? (
    <LiveTabLayout>
      <LiveFilesTab />
    </LiveTabLayout>
  ) : (
    <TabLayout>
      <FilesTab />
    </TabLayout>
  )
}

/** The Medical tab: allergies, diagnoses, medications, vitals and the prescribe dialog on the real session, the sample record in the sample build. */
export function MedicalRoute() {
  return useAuthMode() === "api" ? (
    <LiveTabLayout>
      <LiveMedicalTab />
    </LiveTabLayout>
  ) : (
    <TabLayout>
      <MedicalTab />
    </TabLayout>
  )
}

/** The Payments tab: the patient's invoices and balance of the session branch, collect, receipt and statement on the real session, the sample record in the sample build. */
export function PaymentsRoute() {
  return useAuthMode() === "api" ? (
    <LiveTabLayout>
      <LivePaymentsTab />
    </LiveTabLayout>
  ) : (
    <TabLayout>
      <PaymentsTab />
    </TabLayout>
  )
}
