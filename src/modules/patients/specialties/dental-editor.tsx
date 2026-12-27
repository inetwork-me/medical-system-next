"use client"

import * as React from "react"
import Image from "next/image"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, fetchDentalXray, recordDentalPrint, saveDentalChart, updateDentalTooth, uploadDentalXrays, type ApiDentalXray } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { useIsMobile } from "@/hooks/use-media-query"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { printArea } from "../payments/overlays"
import { pickName, usePatientFile } from "../profile/file-source"
import { useText } from "../profile/use-patient"
import type { Procedure } from "./data"
import { liveDraft, toChartRecord, toothFrom, useDentalProcedures, usePatientDental, useSharedTooth } from "./dental-source"
import type { ToothDraft } from "./dental-store"
import { NoTooth, ToothForm, XRAY_FRAME } from "./tooth-panel"
import { WorkspaceMessage, WorkspaceNotFound } from "./workspace"

/**
 * What the Dental chart (PWS-01) and the 3D view (PWS-04) share on the real session: the patient, the chart, the chosen tooth, the Tooth
 * Panel with its writes, "Save chart" and Print. A change made on one page is in the chart the other one reads. Until everything is loaded
 * `ready` is null and `message` is what the page shows. Phones and roles without `patients.dental.edit` only read.
 */

const XRAY_TYPES = ["image/jpeg", "image/png"]
const XRAY_MAX_FILES = 10
const XRAY_MAX_BYTES = 10 * 1024 * 1024
const NO_XRAYS: ApiDentalXray[] = []

/** A signed-out session goes to the sign-in page by itself. */
const signedOut = (e: unknown) => e instanceof ApiError && e.status === 401

export function useDentalEditor(id: string, page: "chart" | "3d") {
  const t = useTranslations("specialties.chartWs")
  const tt = useTranslations("specialties.tooth")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const { b } = useText()
  const dates = useDates()
  const mobile = useIsMobile()
  const sp = useSearchParams()

  const patient = usePatientFile(id)
  const dental = usePatientDental(id, page)
  const procedures = useDentalProcedures()

  const [selected, setSelected] = useSharedTooth(id, toothFrom(sp.get("tooth")))
  const [busy, setBusy] = React.useState<"update" | "save" | "upload" | null>(null)
  /** Counts the saved changes: the panel starts again from the saved tooth. */
  const [rev, setRev] = React.useState(0)

  const chart = dental.chart
  const rec = React.useMemo(() => (chart ? toChartRecord(chart) : null), [chart])
  // The phone of the 3D view has no panel, so it shows no images.
  const xrays = !chart || (page === "3d" && mobile) ? NO_XRAYS : chart.xrays.filter((x) => x.fdi === selected)
  const thumbs = useXrayThumbs(id, xrays)

  if (patient.state === "notfound" || dental.state === "notfound") return { ready: null, message: <WorkspaceNotFound /> }
  if (patient.state === "error" || dental.state === "error")
    return {
      ready: null,
      message: (
        <WorkspaceMessage
          icon="danger"
          title={t("loadFailedTitle")}
          description={t("loadFailedText")}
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
      ),
    }
  const file = patient.file
  if (!file || !chart || !rec) return { ready: null, message: <ChartSkeleton /> }

  const readOnly = mobile || !dental.canEdit
  const failed = (e: unknown, title: string, text: string, retry: () => void) => {
    if (!signedOut(e)) toast.error(title, { description: text, retry })
  }

  const update = async (fdi: number, d: ToothDraft, proc?: Procedure) => {
    setBusy("update")
    try {
      const res = await updateDentalTooth(id, fdi, { surfaces: d.surfaces, condition: d.condition, treatment: d.treatment, status: d.status, note: d.notes.trim() || null })
      dental.replace(res.data)
      setRev((n) => n + 1)
      toast.success(tt("updated", { n: fdi }), { description: proc ? `${b(proc.name)} · ${tt(`status.${d.status}`)}` : tt(`status.${d.status}`) })
    } catch (e) {
      failed(e, tt("updateFailed", { n: fdi }), tt("updateFailedText"), () => void update(fdi, d, proc))
    } finally {
      setBusy(null)
    }
  }

  const save = async () => {
    setBusy("save")
    try {
      const res = await saveDentalChart(id)
      toast.success(t("saved"), { description: `${pickName(locale, file.name_en, file.name_ar)} · ${dates.short(res.data.saved_at)}` })
    } catch (e) {
      failed(e, t("saveFailed"), t("saveFailedText"), () => void save())
    } finally {
      setBusy(null)
    }
  }

  const print = async () => {
    try {
      await recordDentalPrint(id, page)
    } catch (e) {
      failed(e, t("printFailed"), t("printFailedText"), () => void print())
      return
    }
    printArea()
  }

  const upload = async (fdi: number, files: File[]) => {
    const again = () => void upload(fdi, files)
    if (files.length > XRAY_MAX_FILES || files.some((f) => !XRAY_TYPES.includes(f.type) || f.size > XRAY_MAX_BYTES)) {
      failed(null, tt("uploadFailed"), tt("uploadFailedText"), again)
      return
    }
    setBusy("upload")
    try {
      const res = await uploadDentalXrays(id, fdi, files)
      dental.addXrays(res.data)
      toast.success(tt("uploaded"), { description: tt("uploadedText", { count: res.data.length, n: fdi }) })
    } catch (e) {
      failed(e, tt("uploadFailed"), tt("uploadFailedText"), again)
    } finally {
      setBusy(null)
    }
  }

  // The window opens with the click (a later one is blocked as a pop-up) and gets the image when it is here.
  const openXray = async (xray: ApiDentalXray) => {
    const win = window.open("", "_blank")
    if (win) win.opener = null
    try {
      const url = URL.createObjectURL(await fetchDentalXray(id, xray.id, "full"))
      if (win) win.location.href = url
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      win?.close()
      if (!signedOut(e)) toast.error(tt("openFailed"), { description: tt("openFailedText"), retry: () => void openXray(xray) })
    }
  }

  const panel = (className: string) => {
    if (selected == null) return <NoTooth className={className} />
    if (procedures.state === "loading") return <Skeleton className={`h-150 w-full rounded-xl ${className}`} />
    const noList = procedures.state === "error" && !readOnly
    const form = (
      <ToothForm
        key={`${selected}:${rev}:${procedures.attempt}`}
        fdi={selected}
        record={rec.chart.teeth[selected]}
        condition={chart.teeth.find((x) => x.fdi === selected)?.condition}
        insurance={rec.insurance}
        procedures={procedures.list}
        initial={liveDraft(chart, selected, procedures.list)}
        onClose={() => setSelected(null)}
        readOnly={readOnly}
        className={noList ? undefined : className}
        onUpdate={(d, proc) => void update(selected, d, proc)}
        updating={busy != null}
        onUpload={(files) => void upload(selected, files)}
        uploading={busy != null}
        accept={XRAY_TYPES.join(",")}
        xrayCount={xrays.length}
        xrays={xrays.map((x) => (
          <XrayCard key={x.id} xray={x} src={thumbs[x.id]} onOpen={() => void openXray(x)} />
        ))}
      />
    )
    if (!noList) return form
    return (
      <div className={className}>
        <div role="alert" className="mb-3 flex items-center justify-between gap-2 rounded-xl border bg-card p-3">
          <p className="text-xs text-muted-foreground">{tt("treatmentsFailed")}</p>
          <Button variant="outline" size="sm" onClick={procedures.reload}>
            {tryAgain}
          </Button>
        </div>
        {form}
      </div>
    )
  }

  const person = {
    id,
    name: { en: file.name_en || file.name_ar, ar: file.name_ar || file.name_en },
    initials: file.initials,
    age: file.age,
    mrn: file.mrn,
    insurance: file.insurance ? { en: file.insurance.name_en, ar: file.insurance.name_ar } : null,
  }
  return {
    message: null,
    ready: {
      chart,
      rec,
      person,
      selected,
      setSelected,
      readOnly,
      mobile,
      panel,
      print: () => void print(),
      save: chart.started && busy == null ? () => void save() : undefined,
      /** The images of the chosen tooth, with their small copy when it is here. */
      xrays: xrays.map((x) => ({ id: x.id, name: x.name, src: thumbs[x.id], open: () => void openXray(x) })),
    },
  }
}

/** The small copies of these images as object URLs of this tab. Each one is asked for once and dropped with the page. */
function useXrayThumbs(patient: string, xrays: ApiDentalXray[]): Record<number, string | undefined> {
  const [src, setSrc] = React.useState<Record<number, string>>({})
  const urls = React.useRef(new Map<number, string>())
  const key = xrays.map((x) => x.id).join(",")

  React.useEffect(() => {
    const ctl = new AbortController()
    for (const id of key.split(",").filter(Boolean).map(Number)) {
      if (urls.current.has(id)) continue
      fetchDentalXray(patient, id, "thumb", ctl.signal).then(
        (blob) => {
          if (ctl.signal.aborted) return
          const url = URL.createObjectURL(blob)
          urls.current.set(id, url)
          setSrc((s) => ({ ...s, [id]: url }))
        },
        () => {},
      )
    }
    return () => ctl.abort()
  }, [patient, key])

  React.useEffect(() => {
    const kept = urls.current
    return () => {
      kept.forEach((url) => URL.revokeObjectURL(url))
      kept.clear()
    }
  }, [])

  return src
}

/** One x-ray: the small copy in the panel, the full image in a new tab. The bytes only come through the signed-in session. */
function XrayCard({ xray, src, onOpen }: { xray: ApiDentalXray; src?: string; onOpen: () => void }) {
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <button type="button" onClick={onOpen} aria-label={xray.name} className={`${XRAY_FRAME} w-full cursor-pointer`}>
        {src ? (
          <Image src={src} alt="" fill sizes="160px" className="object-cover" unoptimized />
        ) : (
          <span className="flex size-full items-center justify-center text-slate-400">
            <Icon name="gallery" size={24} />
          </span>
        )}
      </button>
      <span className="truncate text-xs text-muted-foreground">
        <bdi>{xray.name}</bdi>
      </span>
    </li>
  )
}

/** The page while the patient and the chart load. */
function ChartSkeleton() {
  return (
    <main className="flex min-h-svh flex-col bg-background" role="status" aria-busy="true">
      <Skeleton className="h-16 w-full rounded-none" />
      <div className="grid items-start gap-4 p-4 md:p-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:p-4">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-full max-w-lg rounded-lg" />
          <Skeleton className="h-105 w-full rounded-xl" />
          <Skeleton className="h-60 w-full rounded-xl max-xl:hidden" />
        </div>
        <Skeleton className="h-150 w-full rounded-xl" />
      </div>
    </main>
  )
}
