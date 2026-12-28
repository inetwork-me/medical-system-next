"use client"

import { useTranslations } from "next-intl"

import { Link, usePathname } from "@/i18n/navigation"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { useHelpOpen, useSampleData } from "@/components/shell/session"
import { Button } from "@/components/ui/button"

/** The pages that run on the API. Each story adds its own. */
const LIVE = ["/help", "/help/topics", "/help/articles", "/help/guides", "/help/whats-new", "/help/requests", "/help/requests/new", "/help/requests/request", "/help/search", "/help/status", "/help/guides/guide", "/help/guides/edit"]

/** Does this Help page run on the API? A link to one that does not is switched off (D49). */
export const isHelpLive = (path: string) => LIVE.includes(path)

/**
 * Help opens as a whole, when our articles for the modules of the branch are checked (HLP-12, D448). Until then a real session says "not available
 * yet"; with `preview` the pages in LIVE open by their address. A page that is not in LIVE never shows sample content as if it were real (D99).
 * The sample build shows everything as designed.
 */
export function HelpAccess({ preview, children }: { preview: boolean; children: React.ReactNode }) {
  const sample = useSampleData()
  const open = useHelpOpen()
  const t = useTranslations("shell")
  const ta = useTranslations("common.availability")
  const pathname = usePathname()
  if (sample || ((open || preview) && LIVE.includes(pathname))) return children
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
