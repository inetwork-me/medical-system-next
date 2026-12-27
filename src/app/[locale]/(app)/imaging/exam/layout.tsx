import { setLocaleFrom } from "@/i18n/set-locale"
import { Suspense } from "react"

import { PageContainer } from "@/components/shell/page"
import { SkeletonCard } from "@/components/ds/states"
import { ExamFrame } from "@/modules/imaging/exam/frame"
import { SampleOnly } from "@/modules/imaging/sample-only"

/**
 * Imaging exam page routes (`/imaging/exam[/write|/prep|/report]?no=IMG-0142`): the order comes from the query string,
 * read on the client, so the pages render under this boundary (static export friendly).
 */
export default async function ExamLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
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
        <ExamFrame>{children}</ExamFrame>
      </SampleOnly>
    </Suspense>
  )
}
