"use client"

import dynamic from "next/dynamic"

import { useAuthMode } from "@/components/shell/session"
import { PharmacyPnlLive } from "./pnl-live"

/** The sample page brings the chart code and the sample batches with it: loaded in the sample build only. */
const PharmacyPnl = dynamic(() => import("./pnl").then((m) => m.PharmacyPnl))

/** Pharmacy · Profit & loss: the group's real figures on the API session, the design's sample figures in the sample build. */
export function PharmacyPnlRoute() {
  return useAuthMode() === "api" ? <PharmacyPnlLive /> : <PharmacyPnl />
}
