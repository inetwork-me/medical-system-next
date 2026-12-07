/* eslint-disable @next/next/no-img-element -- plain SVG files from public/brand (static export, no image optimiser) */
import { cn } from "@/lib/utils"
import { asset } from "@/lib/static"

/** Nabdi's own logo file from nabdiapp.com, used exactly as published (no edits). 1117 × 456 (≈ 2.45 : 1): sized by height only, never shrinks in a flex row. */
const RATIO = 1117 / 456
const SRC = "/brand/nabdi-logo-mark.svg"

/** Nabdi's deep purple (taken from the logo itself). The logo's ECG line is white, so the untouched file always sits on this tile. */
const TILE = "#31225F"

/**
 * DS "Brand / Nabdi logo". The untouched logo file on a deep-purple tile, so its white ECG line shows on light surfaces.
 * `height` is the logo's own height; the tile adds 20% top/bottom and 30% start/end padding.
 * Alt "Nabdi" / «نبضي»; pass `alt=""` when a label next to it already names it. `variant` is kept for callers; it's the same in every theme.
 */
export function NabdiLogo({
  height = 20,
  alt,
  locale,
  className,
}: {
  height?: number
  variant?: "auto" | "light" | "dark"
  alt?: string
  locale?: string
  className?: string
}) {
  const label = alt ?? (locale === "ar" ? "نبضي" : "Nabdi")
  const box = { height, width: Math.round(height * RATIO) }
  const py = Math.round(height * 0.2)
  const px = Math.round(height * 0.3)
  return (
    <span className={cn("inline-flex shrink-0 rounded-md", className)} style={{ background: TILE, padding: `${py}px ${px}px` }}>
      <img src={asset(SRC)} alt={label} width={box.width} height={box.height} draggable={false} className="block shrink-0 select-none" style={box} />
    </span>
  )
}
