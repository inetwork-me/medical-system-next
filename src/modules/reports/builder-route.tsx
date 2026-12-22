"use client"

import { useAuthMode } from "@/components/shell/session"
import { BuilderPage } from "./builder"
import { LiveBuilderPage } from "./builder-page-live"

/** Report builder (`/reports/library/builder`, `?id=`): runs on the API on the real session (REP-08), the design's sample otherwise. */
export function BuilderRoute() {
  return useAuthMode() === "api" ? <LiveBuilderPage /> : <BuilderPage />
}
