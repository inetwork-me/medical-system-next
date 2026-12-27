import { setLocaleFrom } from "@/i18n/set-locale"
import { Suspense } from "react"

import { PageContainer } from "@/components/shell/page"
import { SkeletonCard } from "@/components/ds/states"
import { PlanFrame } from "@/modules/physiotherapy/plan/frame"
import { SampleOnly } from "@/modules/physiotherapy/sample-only"

/**
 * Plan of care routes (`/physiotherapy/plan[/notes|/prescriptions|/food|/report]?no=PT-0242`): the plan comes from the
 * query string, read on the client, so the pages render under this boundary (static export friendly).
 */
export default async function PlanLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <Suspense
      fallback={
        <PageContainer>
          <SkeletonCard />
        </PageContainer>
      }
    >
      <SampleOnly>
        <PlanFrame>{children}</PlanFrame>
      </SampleOnly>
    </Suspense>
  )
}
