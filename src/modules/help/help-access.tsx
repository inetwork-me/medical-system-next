"use client"

import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { useSampleData } from "@/components/shell/session"
import { Button } from "@/components/ui/button"

/**
 * Help is built on sample content (articles, guides, requests, status) and has no API yet (D99): on a real session its
 * routes say so instead of showing sample data as if it were real. The sample build shows it as designed.
 */
export function HelpAccess({ children }: { children: React.ReactNode }) {
  const sample = useSampleData()
  const t = useTranslations("shell")
  const ta = useTranslations("common.availability")
  if (sample) return children
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="message-question"
          title={t("unavailable.title", { module: t("nav.help") })}
          description={ta("notAvailable")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href="/dashboard">{t("unavailable.home")}</Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}
