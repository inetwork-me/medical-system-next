"use client"

import { useAuthMode } from "@/components/shell/session"
import { TemplatesLive } from "./templates-live"
import { TemplatesPage } from "./templates-page"

/** Billing · Contract templates: the group's real library on the API session, the design's sample templates in the sample build. */
export function TemplatesRoute() {
  return useAuthMode() === "api" ? <TemplatesLive /> : <TemplatesPage />
}
