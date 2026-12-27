"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, recordDentalPrint } from "@/lib/api"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { useIsMobile } from "@/hooks/use-media-query"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { usePatientId } from "@/modules/patients/href"
import { printArea } from "../payments/overlays"
import { isPatientId, usePatientFile } from "../profile/file-source"
import type { GumSite } from "./data"
import { DentalActionButtons, printOnly } from "./dental-actions"
import { NoDentalChart } from "./dental-chart-layout"
import { useDentalGums, useSharedTooth } from "./dental-source"
import { GumChart, GumHealthCard, GumsLayout } from "./gum-cards"
import { WorkspaceMessage, WorkspaceNotFound, WorkspaceShell } from "./workspace"

/**
 * Patients · Dental · Gum chart on the real session (PWS-03), read only: GET /api/patients/{id}/dental/gums. The API works out the tiles,
 * the risk and the months to the next cleaning. No page enters measurements yet, so "Save chart" is switched off (D214), and what to
 * watch and the home-care advice have no source (D213).
 */
export function LiveGums() {
  const ts = useTranslations("shell")
  const dental = useTranslations("patients.page.tabs")("dental")
  const id = usePatientId()
  if (!isTabEnabled("patients", "dental"))
    return <WorkspaceMessage icon="health" title={ts("unavailable.title", { module: dental })} description={ts("unavailable.tabText", { module: ts("nav.patients") })} />
  if (!holdsPermission("records.record.view")) return <WorkspaceMessage icon="lock" title={ts("noAccess.title", { module: dental })} description={ts("noAccess.text")} />
  if (!isPatientId(id)) return <WorkspaceNotFound />
  return <Gums key={id} id={id} />
}

function Gums({ id }: { id: string }) {
  const t = useTranslations("specialties")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const mobile = useIsMobile()
  const patient = usePatientFile(id)
  const dental = useDentalGums(id)
  const [selected, setSelected] = useSharedTooth(id)

  const data = dental.gums
  const gums = React.useMemo(() => {
    const out: Record<number, GumSite> = {}
    for (const x of data?.teeth ?? []) out[x.fdi] = { depth: x.depth, bleeding: x.bleeding, recession: x.recession, mobility: x.mobility }
    return out
  }, [data])

  if (patient.state === "notfound" || dental.state === "notfound") return <WorkspaceNotFound />
  if (patient.state === "error" || dental.state === "error")
    return (
      <WorkspaceMessage
        icon="danger"
        title={t("gums.loadFailedTitle")}
        description={t("gums.loadFailedText")}
        actions={
          <Button
            variant="outline"
            onClick={() => {
              if (patient.state === "error") patient.reload()
              if (dental.state === "error") dental.reload()
            }}
          >
            {tryAgain}
          </Button>
        }
      />
    )
  const file = patient.file
  if (!file || !data) return <GumsSkeleton />

  /** The audit entry first: a print that could not be recorded does not open. */
  const print = async (page: "gums" | "advice", open: () => void) => {
    try {
      await recordDentalPrint(id, page)
    } catch (e) {
      // A signed-out session goes to the sign-in page by itself.
      if (!(e instanceof ApiError && e.status === 401)) toast.error(t(`gums.printFailed.${page}`), { description: t("chartWs.printFailedText"), retry: () => void print(page, open) })
      return
    }
    open()
  }

  const person = {
    id,
    name: { en: file.name_en || file.name_ar, ar: file.name_ar || file.name_en },
    initials: file.initials,
    age: file.age,
    mrn: file.mrn,
    insurance: file.insurance ? { en: file.insurance.name_en, ar: file.insurance.name_ar } : null,
  }
  const { summary: s, health: h } = data

  return (
    <WorkspaceShell
      kind="dental"
      mode="gums"
      live
      person={person}
      actions={data.started && !mobile && <DentalActionButtons onPrint={() => void print("gums", printArea)} saveOff readOnly={!dental.canEdit} />}
    >
      {!data.started ? (
        <NoDentalChart />
      ) : (
        <GumsLayout
          chart={
            <GumChart
              gums={gums}
              figures={{ avgDepth: s.avg_depth, deep: s.deep_sites, bleedingPct: s.bleeding_pct, plaquePct: s.plaque_pct }}
              selected={selected}
              onSelect={setSelected}
              canSelect={(fdi) => !data.missing.includes(fdi)}
            />
          }
          health={(className) => (
            <GumHealthCard
              health={{ risk: h.risk, next: h.next_cleaning ? { date: h.next_cleaning, months: h.next_cleaning_months } : null, watch: "off", advice: null }}
              // "From today's chart" is only said of today's measurements.
              description={data.measured_today ? t("gums.health.description") : undefined}
              onPrint={(card) => void print("advice", () => printOnly(card))}
              className={className}
            />
          )}
        />
      )}
    </WorkspaceShell>
  )
}

/** The page while the patient and the measurements load. */
function GumsSkeleton() {
  return (
    <main className="flex min-h-svh flex-col bg-background" role="status" aria-busy="true">
      <Skeleton className="h-16 w-full rounded-none" />
      <div className="grid items-start gap-4 p-4 md:p-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:p-4">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-full rounded-lg xl:hidden" />
          <Skeleton className="h-130 w-full rounded-xl" />
        </div>
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    </main>
  )
}
