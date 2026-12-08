"use client"

import { useSearchParams } from "next/navigation"

import { PageContainer } from "@/components/shell/page"
import { PharmacyPlaceholder } from "./frame"

/** Pharmacy · Product page (`?id=amlodipine-5`) (v16.0). Reads `?id=` on the client (static export). Placeholder from the shared plumbing step. */
export function ProductPage() {
  const id = useSearchParams().get("id")
  return (
    <PageContainer data-id={id ?? undefined}>
      <PharmacyPlaceholder />
    </PageContainer>
  )
}
