"use client"

import Image from "next/image"
import { useTranslations } from "next-intl"

import { asset } from "@/lib/static"
import { useIsMobile } from "@/hooks/use-media-query"
import { useAuthMode } from "@/components/shell/session"
import { usePatientId } from "@/modules/patients/href"
import { useText } from "../profile/use-patient"
import { TOOTH_XRAYS, type DentalRecord } from "./data"
import { LiveDental3d } from "./dental-3d-live"
import { DentalActions } from "./dental-actions"
import { NoDentalChart } from "./dental-chart-layout"
import { useDentalRecord, useSelectedTooth } from "./dental-store"
import { ToothPanel } from "./tooth-panel"
import { PhoneSide, THUMB_FRAME, ThumbCard, View3dLayout, Viewport3d, VIEWPORT_SIZE } from "./viewport-3d"
import { Workspace } from "./workspace"

/**
 * Patients · Dental · 3D view (1440 / 768 / 390): the API on the real session, the sample file in the sample build. Desktop: 3D viewport
 * (view presets, tools, tooth callout, Gums / Roots / Plan colours) + lower arch from above and the tooth's x-rays, Tooth Panel on the
 * side. Tablet: viewport + Tooth Panel. Phone (view-only): plain bar, viewport with three presets, tooth summary card, note, legend,
 * bottom nav. The scene is anatomical: the patient's left (tooth 36) sits on the viewer's right in both languages.
 */
export function Dental3dWorkspace() {
  return useAuthMode() === "api" ? <LiveDental3d /> : <Sample3d />
}

function Sample3d() {
  const t = useTranslations("specialties.d3")
  const id = usePatientId()
  const rec = useDentalRecord(id)
  return (
    <Workspace kind="dental" mode="3d" actions={rec && <DentalActions />} mobileTitle={t("mobileTitle")}>
      {rec ? <SampleView id={id} rec={rec} /> : <NoDentalChart />}
    </Workspace>
  )
}

function SampleView({ id, rec }: { id: string; rec: DentalRecord }) {
  const t = useTranslations("specialties.d3")
  const [selected, setSelected] = useSelectedTooth(id)
  const mobile = useIsMobile()
  const { b } = useText()
  return (
    <View3dLayout
      viewport={<Viewport3d chart={rec.chart} selected={selected} onSelect={setSelected} compact={mobile} className={VIEWPORT_SIZE} />}
      thumbs={
        <>
          <Thumb src={asset("/specialties/dent_occ_lower.png")} label={t("occlusal")} />
          {(selected != null ? (TOOTH_XRAYS[selected] ?? []) : []).map((x) => (
            <Thumb key={x.src} src={x.src} label={b(x.label)} />
          ))}
        </>
      }
      side={
        mobile ? (
          <PhoneSide rec={rec} selected={selected} />
        ) : (
          <ToothPanel id={id} rec={rec} fdi={selected} onClose={() => setSelected(null)} className="xl:sticky xl:top-20 xl:max-h-[calc(100svh-6rem)] xl:overflow-y-auto" />
        )
      }
    />
  )
}

function Thumb({ src, label }: { src: string; label: string }) {
  return (
    <ThumbCard label={label}>
      <a href={src} target="_blank" rel="noreferrer" className={THUMB_FRAME}>
        <Image src={src} alt={label} fill sizes="320px" className="object-cover" />
      </a>
    </ThumbCard>
  )
}
