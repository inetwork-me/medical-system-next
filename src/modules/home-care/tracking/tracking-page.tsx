"use client"

import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { EmptyState } from "@/components/ds/states"

/** Public tracking page (v16.0): reads `?token=`. Placeholder from the shared plumbing step; built by Home care. */
export function TrackingPage() {
  const t = useTranslations("homeCare.tracking")
  const token = useSearchParams().get("token")
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4" data-token={token ?? undefined}>
      <EmptyState icon="ambulance" title={t("title")} description={token ? undefined : t("missing")} />
      <p className="text-center text-xs text-muted-foreground">{t("poweredBy")}</p>
    </main>
  )
}
