"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { moduleById } from "@/config/modules"
import { Link } from "@/i18n/navigation"
import { moduleHome } from "@/lib/modules"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"

/** A page that is not on the API yet: a real session is told so and sent to the module's first live page, never shown sample data. */
export function SampleOnly({ children }: { children: React.ReactNode }) {
  const tc = useTranslations("common.availability")
  const ts = useTranslations("shell")
  if (useAuthMode() !== "api") return children
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="activity"
          title={tc("notAvailable")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={moduleHome(moduleById("physiotherapy"))}>{ts("nav.physiotherapy")}</Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}
