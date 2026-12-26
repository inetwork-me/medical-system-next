"use client"

import dynamic from "next/dynamic"

import { useAuthMode } from "@/components/shell/session"
import { OverviewTabLive } from "./overview-live"

/** The sample overview and its charts load only in the sample build. */
const OverviewTab = dynamic(() => import("./tabs").then((m) => m.OverviewTab))

/** Billing · Overview: the server's figures on the API session, the design's sample figures in the sample build. */
export function OverviewRoute() {
  return useAuthMode() === "api" ? <OverviewTabLive /> : <OverviewTab />
}
