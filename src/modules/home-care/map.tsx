"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import type { LatLng } from "@/lib/integrations/gps"
import { Icon, type IconName } from "@/components/ds/icon"
import { AREAS, MAP, MAP_LABELS, toPx } from "./data"
import { useHc } from "./text"
import type { Tone } from "./parts"

/**
 * <LiveMap> (v16.0): the static street map from Figma (SVG, 716 × 520 points) with pins placed from the GPS feed. No map
 * SDK or key: a real map provider plugs in behind this same component later (pins and paths stay lat/lng).
 * The map never mirrors in Arabic (it's geography); only the labels are translated. Zoom +/− crops the view.
 */

export type Pin = {
  id: string
  at: LatLng
  /** unit = ambulance marker (30 px, filled); home = patient's home (26 px ring); base = the base (hospital icon). */
  kind: "unit" | "home" | "base"
  tone: Tone
  label: React.ReactNode
  /** Label as a filled pill in the pin's colour (the unit being followed, the next stop). */
  strong?: boolean
  onClick?: () => void
  title?: string
}
export type MapPath = { pts: LatLng[]; tone: Tone; dashed?: boolean }
export type View = { x: number; y: number; w: number; h: number }

const FULL: View = { x: 0, y: 0, w: MAP.w, h: MAP.h }
const STROKE: Record<Tone, string> = { info: "var(--primary)", success: "var(--success)", warning: "var(--warning)", destructive: "var(--destructive)", muted: "var(--muted-foreground)" }
const MARKER: Record<Tone, string> = {
  info: "bg-primary text-primary-foreground",
  success: "bg-success text-white",
  warning: "bg-warning text-white",
  destructive: "bg-destructive text-white",
  muted: "bg-muted-foreground text-white",
}
const RING: Record<Tone, string> = {
  info: "border-primary text-primary",
  success: "border-success text-success",
  warning: "border-warning text-warning",
  destructive: "border-destructive text-destructive",
  muted: "border-muted-foreground text-muted-foreground",
}

/** A street route between two points: along one street, across, then up the other (an L / Z shape). */
export function streetPath(a: LatLng, b: LatLng): LatLng[] {
  const pa = toPx(a)
  const pb = toPx(b)
  const midY = (pa.y + pb.y) / 2
  const back = (x: number, y: number): LatLng => ({ lat: MAP.lat0 - y * MAP.dLat, lng: MAP.lng0 + x * MAP.dLng })
  return [a, back(pa.x, midY), back(pb.x, midY), b]
}

export function LiveMap({
  pins,
  paths = [],
  view = FULL,
  gps,
  className,
  label,
}: {
  pins: Pin[]
  paths?: MapPath[]
  view?: View
  /** The "GPS live · updated 10 s ago" chip (top start). */
  gps?: React.ReactNode
  className?: string
  /** Accessible name of the map. */
  label: string
}) {
  const t = useTranslations("homeCare.map")
  const { b } = useHc()
  const [zoom, setZoom] = React.useState(1)
  const v = React.useMemo<View>(() => {
    const w = view.w / zoom
    const h = view.h / zoom
    return { x: view.x + (view.w - w) / 2, y: view.y + (view.h - h) / 2, w, h }
  }, [view, zoom])
  const pct = (p: { x: number; y: number }) => ({ left: `${((p.x - v.x) / v.w) * 100}%`, top: `${((p.y - v.y) / v.h) * 100}%` })
  const pts = (list: LatLng[]) => list.map((p) => toPx(p)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")

  return (
    <div dir="ltr" role="img" aria-label={label} className={cn("relative w-full overflow-hidden bg-[#EFEFEC] select-none dark:bg-[#1d2026]", className)} style={{ aspectRatio: `${view.w} / ${view.h}` }}>
      <svg aria-hidden viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`} preserveAspectRatio="none" className="absolute inset-0 size-full">
        <BaseMap />
        {paths.map((p, i) => (
          <polyline key={i} points={pts(p.pts)} fill="none" stroke={STROKE[p.tone]} strokeWidth={p.dashed ? 3 : 3.5} strokeDasharray={p.dashed ? "7 5" : undefined} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {MAP_LABELS.map((l) => {
        const inside = l.x >= v.x - 40 && l.x <= v.x + v.w && l.y >= v.y && l.y <= v.y + v.h
        return inside ? (
          <span key={l.area} className="absolute text-[11px] whitespace-nowrap text-muted-foreground" style={pct(l)}>
            {b(AREAS[l.area])}
          </span>
        ) : null
      })}
      {pins.map((p) => (
        <MapPin key={p.id} pin={p} style={pct(toPx(p.at))} />
      ))}
      {gps && (
        <span className="absolute start-3 top-3 inline-flex h-6 items-center gap-1.5 rounded-full bg-card px-2.5 text-[11px] text-foreground shadow-sm">
          <Icon name="gps" size={14} className="shrink-0 text-success" />
          <bdi>{gps}</bdi>
        </span>
      )}
      <div className="absolute end-3 top-3 flex flex-col overflow-hidden rounded-md border bg-card shadow-sm">
        <button type="button" aria-label={t("zoomIn")} onClick={() => setZoom((z) => Math.min(2, z + 0.5))} disabled={zoom >= 2} className="flex size-8 items-center justify-center text-foreground outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:text-muted-foreground/50">
          <Icon name="add" size={16} />
        </button>
        <button type="button" aria-label={t("zoomOut")} onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} className="flex size-8 items-center justify-center border-t text-foreground outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:text-muted-foreground/50">
          <Icon name="minus" size={16} />
        </button>
      </div>
    </div>
  )
}

function MapPin({ pin: p, style }: { pin: Pin; style: React.CSSProperties }) {
  const size = p.kind === "unit" ? 30 : 26
  const icon: IconName = p.kind === "unit" ? "ambulance" : p.kind === "base" ? "hospital" : "house"
  const Tag = p.onClick ? "button" : "span"
  return (
    <Tag
      type={p.onClick ? "button" : undefined}
      onClick={p.onClick}
      title={p.title}
      className={cn("absolute flex items-center gap-1.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", p.onClick && "cursor-pointer")}
      style={{ ...style, transform: `translate(-${size / 2}px, -50%)`, transition: "left 1s linear, top 1s linear" }}
    >
      <span
        className={cn("flex shrink-0 items-center justify-center rounded-full shadow-sm", p.kind === "unit" ? MARKER[p.tone] : cn("border-2 bg-card", RING[p.tone]))}
        style={{ width: size, height: size }}
      >
        <Icon name={icon} size={p.kind === "unit" ? 16 : 14} />
      </span>
      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-sm", p.strong ? MARKER[p.tone] : "bg-card text-foreground")}>
        <bdi>{p.label}</bdi>
      </span>
    </Tag>
  )
}

/** Riyadh streets, parks and blocks (Figma "Base map"). */
function BaseMap() {
  const main = { stroke: "var(--border)", strokeWidth: 12 }
  const road = "var(--card)"
  // [x1, y1, x2, y2] — main roads get a casing; minor roads are thin.
  const mains: [number, number, number, number][] = [
    [0, 76, 716, 90],
    [0, 232, 716, 246],
    [0, 419, 716, 433],
    [304, 0, 326, 520],
    [383, 0, 398, 520],
    [197, 0, 225, 520],
    [598, 0, 619, 520],
  ]
  const minors: [number, number, number, number][] = [
    [0, 28, 716, 34],
    [0, 152, 716, 159],
    [0, 323, 716, 326],
    [0, 481, 716, 492],
    [89, 0, 111, 520],
    [475, 0, 491, 520],
    [432, 0, 441, 520],
    [682, 0, 691, 520],
  ]
  return (
    <g>
      <rect x="28.6" y="291" width="71.6" height="166.4" rx="8" className="fill-success-soft" />
      <rect x="415.3" y="275.6" width="100.2" height="62.4" rx="8" className="fill-success-soft" />
      <rect x="501.2" y="104" width="71.6" height="41.6" rx="6" className="fill-border" />
      {mains.map(([x1, y1, x2, y2], i) => (
        <line key={`c${i}`} x1={x1} y1={y1} x2={x2} y2={y2} {...main} />
      ))}
      {minors.map(([x1, y1, x2, y2], i) => (
        <line key={`m${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={road} strokeWidth={6} />
      ))}
      {mains.map(([x1, y1, x2, y2], i) => (
        <line key={`r${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={road} strokeWidth={9} />
      ))}
    </g>
  )
}
