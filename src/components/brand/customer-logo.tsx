/* eslint-disable @next/next/no-img-element -- the uploaded logo is a data URL */
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"

/**
 * DS "Brand / Customer logo" (v15.3): the tenant's uploaded logo, or the fallback tile — teal #0E7C6B, radius 8, white
 * `hospital` icon at 18 px (24–32 px tiles, as in Figma; larger previews scale it up). The tile stays teal in dark mode.
 */
export function CustomerLogo({ src, size = 32, className }: { src?: string; size?: number; className?: string }) {
  const box = { width: size, height: size }
  if (src) return <img src={src} alt="" style={box} className={cn("shrink-0 rounded-lg object-contain", className)} />
  return (
    <span aria-hidden style={box} className={cn("flex shrink-0 items-center justify-center rounded-lg bg-[#0E7C6B] text-white", className)}>
      <Icon name="hospital" size={size > 32 ? Math.round((size * 18) / 32) : 18} />
    </span>
  )
}
