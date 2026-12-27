"use client"

import Image from "next/image"
import { useTranslations } from "next-intl"

import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { usePatientId } from "@/modules/patients/href"
import { isPatientId } from "../profile/file-source"
import { DentalActionButtons } from "./dental-actions"
import { NoDentalChart } from "./dental-chart-layout"
import { useDentalEditor } from "./dental-editor"
import { PhoneSide, THUMB_FRAME, ThumbCard, View3dLayout, Viewport3d, VIEWPORT_SIZE } from "./viewport-3d"
import { WorkspaceMessage, WorkspaceNotFound, WorkspaceShell } from "./workspace"

/**
 * Patients · Dental · 3D view on the real session (PWS-04): the chart of the Dental chart page, coloured on a 3D mouth, with the same Tooth
 * Panel and the same writes. The 3D code loads by itself after the page. There is no picture of this patient's lower arch, so that
 * card says "Not available yet" instead of showing another mouth (D215).
 */
export function LiveDental3d() {
  const ts = useTranslations("shell")
  const dental = useTranslations("patients.page.tabs")("dental")
  const id = usePatientId()
  if (!isTabEnabled("patients", "dental"))
    return <WorkspaceMessage icon="health" title={ts("unavailable.title", { module: dental })} description={ts("unavailable.tabText", { module: ts("nav.patients") })} />
  if (!holdsPermission("records.record.view")) return <WorkspaceMessage icon="lock" title={ts("noAccess.title", { module: dental })} description={ts("noAccess.text")} />
  if (!isPatientId(id)) return <WorkspaceNotFound />
  return <View key={id} id={id} />
}

function View({ id }: { id: string }) {
  const t = useTranslations("specialties.d3")
  const none = useTranslations("common.availability")("notAvailable")
  const { ready, message } = useDentalEditor(id, "3d")
  if (!ready) return message

  const { chart, rec, selected, mobile } = ready
  const condition = chart.teeth.find((x) => x.fdi === selected)?.condition
  return (
    <WorkspaceShell
      kind="dental"
      mode="3d"
      live
      person={ready.person}
      mobileTitle={t("mobileTitle")}
      actions={chart.started && !mobile && <DentalActionButtons onPrint={ready.print} onSave={ready.save} readOnly={ready.readOnly} />}
    >
      {!chart.started ? (
        <NoDentalChart />
      ) : (
        <View3dLayout
          viewport={<Viewport3d live chart={rec.chart} condition={condition} selected={selected} onSelect={ready.setSelected} compact={mobile} className={VIEWPORT_SIZE} />}
          thumbs={
            <>
              <ThumbCard label={t("occlusal")}>
                <div className={`${THUMB_FRAME} flex items-center justify-center p-3 text-center text-xs text-slate-300`}>{none}</div>
              </ThumbCard>
              {ready.xrays.map((x) => (
                <ThumbCard key={x.id} label={x.name}>
                  <button type="button" onClick={x.open} aria-label={x.name} className={`${THUMB_FRAME} cursor-pointer`}>
                    {x.src ? (
                      <Image src={x.src} alt="" fill sizes="320px" className="object-cover" unoptimized />
                    ) : (
                      <span className="flex size-full items-center justify-center text-slate-400">
                        <Icon name="gallery" size={24} />
                      </span>
                    )}
                  </button>
                </ThumbCard>
              ))}
            </>
          }
          side={mobile ? <PhoneSide rec={rec} selected={selected} condition={condition} /> : ready.panel("xl:sticky xl:top-20 xl:max-h-[calc(100svh-6rem)] xl:overflow-y-auto")}
        />
      )}
    </WorkspaceShell>
  )
}
