"use client"

import { useTranslations } from "next-intl"

import { useAuthMode } from "@/components/shell/session"
import { usePatientId } from "@/modules/patients/href"
import { gumSummary, type DentalRecord } from "./data"
import { DentalActions, printOnly } from "./dental-actions"
import { NoDentalChart } from "./dental-chart-layout"
import { useDentalRecord, useSelectedTooth } from "./dental-store"
import { GumChart, GumHealthCard, GumsLayout } from "./gum-cards"
import { LiveGums } from "./gums-live"
import { Workspace } from "./workspace"

/** Patients · Dental · Gum chart (1440 / 768): the API on the real session, the sample file in the sample build. */
export function GumsWorkspace() {
  return useAuthMode() === "api" ? <LiveGums /> : <SampleGums />
}

function SampleGums() {
  const id = usePatientId()
  const rec = useDentalRecord(id)
  return (
    <Workspace kind="dental" mode="gums" actions={rec && <DentalActions />}>
      {rec ? <SampleCards id={id} rec={rec} /> : <NoDentalChart />}
    </Workspace>
  )
}

function SampleCards({ id, rec }: { id: string; rec: DentalRecord }) {
  const t = useTranslations("specialties.gums.health")
  const [selected, setSelected] = useSelectedTooth(id)
  const h = rec.gumHealth
  const months = Math.round((Date.parse(h.nextCleaning) - Date.parse("2026-11-17")) / (30.44 * 86400000))
  return (
    <GumsLayout
      chart={<GumChart gums={rec.gums} figures={{ ...gumSummary(rec.gums), plaquePct: h.plaquePct }} selected={selected} onSelect={setSelected} canSelect={(fdi) => !!rec.gums[fdi]} />}
      health={(className) => (
        <GumHealthCard
          health={{ risk: h.risk, next: { date: h.nextCleaning, months }, watch: h.watch, advice: h.advice }}
          description={t("description")}
          onPrint={printOnly}
          className={className}
        />
      )}
    />
  )
}
