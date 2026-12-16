import { setLocaleFrom } from "@/i18n/set-locale"
import { Suspense } from "react"

import { PageContainer } from "@/components/shell/page"
import { SkeletonCard } from "@/components/ds/states"
import { TabGuard } from "../../tab"

/**
 * Product page (`?id=amlodipine-5`): the record comes from the query string, read on the client, so the page renders under this boundary. A
 * `[id]` segment would need every id listed at build time in the static export, so the repo uses `?id=` (as Physio plans).
 */
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="products">
      <Suspense
        fallback={
          <PageContainer>
            <SkeletonCard />
          </PageContainer>
        }
      >
        {children}
      </Suspense>
    </TabGuard>
  )
}
