"use client"

import * as React from "react"
import Image from "next/image"
import { useTranslations } from "next-intl"

import { asset } from "@/lib/static"
import { cn } from "@/lib/utils"
import { Icon, type IconName } from "@/components/ds/icon"
import { PCard } from "../profile/side"
import { useText } from "../profile/use-patient"
import { patientShare, toothName, type Condition, type DentalChart, type DentalChartRecord } from "./data"
import { useSarFn } from "./dental-tab"
import { DentalLegend } from "./tooth"
import { ToothTags, useToothTags } from "./tooth-panel"
import { LiveJaw, useWebGL, type ViewerApi } from "./three/live"

/** The parts of the 3D view, for any source of the chart. */

type Preset = "front" | "right" | "left" | "upper" | "lower"
const PRESETS: Preset[] = ["front", "right", "left", "upper", "lower"]

/** The column of the viewport beside the panel; on a phone the viewport over the summary. */
export function View3dLayout({ viewport, thumbs, side }: { viewport: React.ReactNode; thumbs: React.ReactNode; side: React.ReactNode }) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-4" data-print-area>
        {viewport}
        <div className="grid grid-cols-3 gap-4 max-xl:hidden">{thumbs}</div>
      </div>
      {side}
    </div>
  )
}

export const VIEWPORT_SIZE = "h-[420px] md:h-[440px] xl:h-[640px] max-md:rounded-none"

export const THUMB_FRAME = "relative block h-[150px] w-full overflow-hidden rounded-[10px] bg-slate-900 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"

/** A picture under the viewport. */
export function ThumbCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure className="flex min-w-0 flex-col gap-2 rounded-[14px] border bg-card p-3">
      {children}
      <figcaption className="truncate text-xs font-medium">
        <bdi>{label}</bdi>
      </figcaption>
    </figure>
  )
}

/** Phone, view only: the chosen tooth, the note and the legend. */
export function PhoneSide({ rec, selected, condition }: { rec: DentalChartRecord; selected: number | null; condition?: Condition | null }) {
  const t = useTranslations("specialties.d3")
  return (
    <div className="flex flex-col gap-4 px-4">
      {selected != null && <ToothSummary rec={rec} fdi={selected} condition={condition} />}
      <p className="flex items-start gap-2 rounded-[10px] bg-muted p-3 text-xs text-muted-foreground">
        <Icon name="info-circle" size={18} className="shrink-0" />
        {t("viewOnly")}
      </p>
      <DentalLegend />
    </div>
  )
}

/** The chosen tooth as a read-only card (tags + what the patient pays for its planned work). */
function ToothSummary({ rec, fdi, condition }: { rec: DentalChartRecord; fdi: number; condition?: Condition | null }) {
  const t = useTranslations("specialties.d3")
  const td = useTranslations("specialties.dental")
  const { b } = useText()
  const sar = useSarFn()
  const pays = rec.plan.filter((i) => i.teeth.includes(fdi) && i.status === "planned").reduce((s, i) => s + patientShare(i), 0)
  return (
    <PCard title={td("toothN", { n: fdi })} description={b(toothName(fdi))} className="p-4">
      <ToothTags record={rec.chart.teeth[fdi]} condition={condition} />
      <dl className="flex items-start gap-3 py-1">
        <dt className="w-[100px] shrink-0 pt-0.5 text-xs text-muted-foreground">{t("patientPays")}</dt>
        <dd className="text-sm font-medium tabular-nums">{sar(pays)}</dd>
      </dl>
    </PCard>
  )
}

/** The 3D code did not load or the scene failed: the rest of the page goes on. */
class SceneGuard extends React.Component<{ onFail: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/**
 * 3D viewport: view presets, tools, the callout on the chosen tooth and the Gums / Roots / Plan colours layers. Nothing of it is saved.
 *
 * Sample build: still renders until the live scene is ready and without WebGL. Front and Lower have their own renders; Right, Left and
 * Upper tilt the front render. `live` is the real session: the stills are another mouth, so a plain placeholder shows while the scene
 * loads, and "Not available yet" with the controls switched off when the scene cannot run (D215).
 */
export function Viewport3d({
  chart,
  condition,
  selected,
  onSelect,
  compact,
  live,
  className,
}: {
  chart: DentalChart
  /** The saved condition of the chosen tooth, for the callout when the drawing alone says nothing. */
  condition?: Condition | null
  selected: number | null
  onSelect: (fdi: number) => void
  compact?: boolean
  live?: boolean
  className?: string
}) {
  const t = useTranslations("specialties.d3")
  const ts = useTranslations("specialties.eyes.sim.tools")
  const tc = useTranslations("common.availability")
  const { b, locale } = useText()
  const [preset, setPreset] = React.useState<Preset>("front")
  const [zoom, setZoom] = React.useState(1)
  const [layers, setLayers] = React.useState({ gums: true, roots: false, plan: true })
  // Live 3D on top of the still (loading state + no-WebGL fallback).
  const [ready, setReady] = React.useState(false)
  const [api, setApi] = React.useState<ViewerApi | null>(null)
  const [broken, setBroken] = React.useState(false)
  const webgl = useWebGL()
  const off = !!live && (broken || !webgl)
  const tags = useToothTags(selected != null ? chart.teeth[selected] : undefined, condition)
    .map((x) => x.label)
    .join(" · ")
  const dir = locale === "ar" ? "rtl" : "ltr"
  const presets = compact ? PRESETS.slice(0, 3) : PRESETS
  const tilt: Record<Preset, string> = {
    front: "none",
    right: "perspective(1400px) rotateY(16deg)",
    left: "perspective(1400px) rotateY(-16deg)",
    upper: "perspective(1400px) rotateX(-14deg)",
    lower: "none",
  }
  const src = preset === "lower" ? asset("/specialties/dent_occ_lower.png") : null
  // Patient's left (Q2 / Q3) shows on the viewer's right.
  const onRight = selected != null && !([1, 4, 5, 8].includes(Math.floor(selected / 10)))
  const tools: { key: string; icon: IconName; label: string; onClick: (e: React.MouseEvent<HTMLElement>) => void }[] = [
    {
      key: "rotate",
      icon: "rotate-left",
      label: ts("rotate"),
      onClick: () => (api ? api.toggleRotate() : setPreset((p) => PRESETS[(PRESETS.indexOf(p) + 1) % PRESETS.length])),
    },
    { key: "in", icon: "search-zoom-in", label: ts("zoomIn"), onClick: () => (api ? api.zoomIn() : setZoom((z) => Math.min(2, z + 0.25))) },
    { key: "out", icon: "search-zoom-out", label: ts("zoomOut"), onClick: () => (api ? api.zoomOut() : setZoom((z) => Math.max(1, z - 0.25))) },
    {
      key: "reset",
      icon: "refresh",
      label: ts("reset"),
      onClick: () => {
        setZoom(1)
        setPreset("front")
        api?.reset()
      },
    },
    {
      key: "full",
      icon: "maximize-4",
      label: ts("fullscreen"),
      onClick: (e) => (document.fullscreenElement ? document.exitFullscreen() : e.currentTarget.closest<HTMLElement>("[data-viewport]")?.requestFullscreen?.()),
    },
  ]
  const scene = (
    <LiveJaw
      chart={chart}
      selected={selected}
      onSelect={onSelect}
      preset={preset}
      layers={layers}
      callout={selected != null ? { title: `${selected} · ${b(toothName(selected))}`, text: tags } : null}
      onReady={() => setReady(true)}
      apiRef={setApi}
    />
  )
  return (
    <div data-viewport className={cn("relative overflow-hidden rounded-[14px] [print-color-adjust:exact] bg-[radial-gradient(circle_at_50%_40%,#1e293b,#020617)]", className)}>
      {!live ? (
        <div
          className={cn("absolute inset-0 transition-[transform,opacity] duration-300", ready && "opacity-0")}
          style={{ transform: `${tilt[preset] === "none" ? "" : tilt[preset]} scale(${zoom})` }}
        >
          {src ? (
            <Image src={src} alt={t(`preset.${preset}`)} fill sizes="100vw" className="object-contain" />
          ) : (
            <>
              <Image src={asset("/specialties/dent_m.png")} alt={t("alt")} fill sizes="400px" className="object-cover md:hidden" priority />
              <Image src={asset("/specialties/dent_ws_t.png")} alt={t("alt")} fill sizes="720px" className="object-cover max-md:hidden xl:hidden" priority />
              <Image src={asset("/specialties/dent_ws_d.png")} alt={t("alt")} fill sizes="1032px" className="object-cover max-xl:hidden" priority />
            </>
          )}
        </div>
      ) : off ? (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-300">{tc("notAvailable")}</p>
      ) : (
        !ready && <div role="status" aria-busy="true" aria-label={t("alt")} className="absolute inset-0 animate-pulse bg-slate-800/60" />
      )}
      {live ? <SceneGuard onFail={() => setBroken(true)}>{!off && scene}</SceneGuard> : scene}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center gap-2 p-3 print:hidden *:pointer-events-auto md:p-4">
        <div role="radiogroup" aria-label={t("presetsLabel")} className="me-auto flex gap-0.5 rounded-[10px] bg-slate-900/80 p-[3px]">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={preset === p}
              disabled={off}
              onClick={() => setPreset(p)}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 outline-none enabled:hover:text-white disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-white/60 aria-checked:bg-[#2B6BFF] aria-checked:text-white"
            >
              {t(`preset.${p}`)}
            </button>
          ))}
        </div>
        {!compact && (
          <div dir="ltr" className="flex items-center gap-0.5 rounded-[10px] bg-slate-900/80 p-[3px]">
            {tools.map((x) => (
              <button
                key={x.key}
                type="button"
                aria-label={x.label}
                title={x.label}
                disabled={off || (live && !api && x.key !== "full")}
                onClick={x.onClick}
                className="flex size-8 items-center justify-center rounded-lg text-slate-200 outline-none enabled:hover:bg-white/10 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Icon name={x.icon} size={18} mirror={false} />
              </button>
            ))}
          </div>
        )}
      </div>
      {!live && !ready && selected != null && preset === "front" && (
        <div dir="ltr" className={cn("absolute inset-x-3 top-1/2 flex -translate-y-1/2 md:inset-x-6", onRight ? "justify-end" : "justify-start")}>
          <div dir={dir} className="flex max-w-72 flex-col gap-0.5 rounded-[10px] border border-[#2B6BFF] bg-slate-900/90 px-3 py-2 text-xs">
            <span className="font-medium text-[#93C5FD]">
              <bdi dir="ltr">{selected}</bdi> · {b(toothName(selected))}
            </span>
            <span className="text-slate-200">{tags}</span>
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap justify-center gap-2 p-3 print:hidden *:pointer-events-auto md:p-4">
        {(["gums", "roots", "plan"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={layers[k]}
            disabled={off}
            onClick={() => setLayers((l) => ({ ...l, [k]: !l[k] }))}
            className={cn(
              "flex items-center gap-1.5 rounded-full border bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-slate-50 outline-none disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-white/60",
              layers[k] ? "border-[#2B6BFF]" : "border-white/20",
            )}
          >
            <span aria-hidden className={cn("size-2 rounded-full", layers[k] ? "bg-[#2B6BFF]" : "bg-slate-500")} />
            {t(`layer.${k}`)}
          </button>
        ))}
      </div>
    </div>
  )
}
