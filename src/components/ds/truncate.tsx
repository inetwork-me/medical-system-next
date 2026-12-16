"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/**
 * Long text in chips, table cells and tiles (v15.2 · long clinic names such as "Digestive system, liver & endoscopy"):
 * one line (or `lines` 2) cut with "…", and the full text in the DS tooltip — only when it was actually cut.
 */
export function Truncate({ children, lines = 1, className, side }: { children: string; lines?: 1 | 2; className?: string; side?: "top" | "bottom" }) {
  const ref = React.useRef<HTMLSpanElement>(null)
  const [open, setOpen] = React.useState(false)
  const cut = () => {
    const el = ref.current
    return !!el && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
  }
  return (
    <Tooltip open={open} onOpenChange={(o) => setOpen(o && cut())}>
      <TooltipTrigger asChild>
        <span ref={ref} className={cn("min-w-0", lines === 1 ? "block truncate" : "line-clamp-2 break-words", className)}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent side={side}>{children}</TooltipContent>
    </Tooltip>
  )
}
