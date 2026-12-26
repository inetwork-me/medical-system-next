"use client"

import { useAuthMode } from "@/components/shell/session"
import { Catalog } from "./catalog"
import { CatalogLive } from "./catalog-live"

/** Imaging · Exam catalog: the group's real exams on the API session, the design's sample exams in the sample build. */
export function CatalogRoute() {
  return useAuthMode() === "api" ? <CatalogLive /> : <Catalog />
}
