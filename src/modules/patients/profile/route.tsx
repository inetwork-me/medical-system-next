"use client"

import * as React from "react"

import { useAuthMode } from "@/components/shell/session"
import { PatientFrame } from "./frame"
import { LiveFrame, LiveOverviewLayout } from "./live"
import { OverviewLayout } from "./overview"

/** The patient file runs on the API when the app is signed in for real, and on the sample data in the sample build. */
export function PatientFrameRoute({ children }: { children: React.ReactNode }) {
  return useAuthMode() === "api" ? <LiveFrame>{children}</LiveFrame> : <PatientFrame>{children}</PatientFrame>
}

export function OverviewRoute() {
  return useAuthMode() === "api" ? <LiveOverviewLayout /> : <OverviewLayout />
}
