"use client"

import { useTranslations } from "next-intl"

import { Link, usePathname } from "@/i18n/navigation"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { useSampleData } from "@/components/shell/session"
import { Button } from "@/components/ui/button"

/** The pages that run on the API. Each story adds its own. */
const LIVE = ["/help/topics", "/help/articles", "/help/guides", "/help/whats-new", "/help/requests", "/help/requests/new", "/help/requests/request", "/help/search", "/help/guides/guide", "/help/guides/edit", "/help/status"]

/** Does this Help page run on the API? A link to one that does not is switched off (D49). */
export const isHelpLive = (path: string) => LIVE.includes(path)

/**
 * Help opens as a whole (HLP-12). Until then a real session says "not available yet" instead of showing sample content as if it were real
 * (D99); with `preview` the pages in LIVE open. The sample build shows everything as designed.
 */
export function HelpAccess({ preview, children }: { preview: boolean; children: React.ReactNode }) {
  const sample = useSampleData()
  const t = useTranslations("shell")
  const ta = useTranslations("common.availability")
  const pathname = usePathname()
  if (sample || (preview && LIVE.includes(pathname))) return children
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
