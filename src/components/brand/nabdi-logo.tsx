/* eslint-disable @next/next/no-img-element -- plain SVG files from public/brand (static export, no image optimiser) */
import { cn } from "@/lib/utils"
import { asset } from "@/lib/static"

/** The mark is 1117 × 456 (≈ 2.45 : 1). It's sized by height only and never shrinks inside a flex row. */
const RATIO = 1117 / 456
const SRC = { light: "/brand/nabdi-logo-mark-on-light.svg", dark: "/brand/nabdi-logo-mark-on-dark.svg" }

/**
 * DS "Brand / Nabdi logo" (v15.3): Nabdi owns the system. `light` = purple heart with a #4B2B78 ECG line for light
 * surfaces (and the white pill on the auth brand panel); `dark` = the original white ECG line; `auto` follows the theme
 * (`.dark` on <html>). Alt "Nabdi" / «نبضي»; pass `alt=""` when a label next to it already names it.
 */
export function NabdiLogo({
  height = 20,
  variant = "auto",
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
  const img = (v: "light" | "dark", extra?: string) => (
    <img src={asset(SRC[v])} alt={label} width={box.width} height={box.height} draggable={false} className={cn("block shrink-0 select-none", extra, className)} style={box} />
  )
  if (variant !== "auto") return img(variant)
  return (
    <>
      {img("light", "dark:hidden")}
      {img("dark", "hidden dark:block")}
    </>
  )
}
