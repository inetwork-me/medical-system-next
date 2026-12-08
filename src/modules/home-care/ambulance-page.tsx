"use client"

import { useSearchParams } from "next/navigation"

import { PageContainer } from "@/components/shell/page"
import { HomeCarePlaceholder } from "./frame"

/** HomeCare · Ambulance page (`?id=AMB-02`) (v16.0). Reads `?id=` on the client (static export). Placeholder from the shared plumbing step. */
export function AmbulancePage() {
  const id = useSearchParams().get("id")
  return (
    <PageContainer data-id={id ?? undefined}>
      <HomeCarePlaceholder />
    </PageContainer>
  )
}
