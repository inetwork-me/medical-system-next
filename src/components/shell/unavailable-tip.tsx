"use client"

import { useTranslations } from "next-intl"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/**
 * A shell control that does not work yet (D49): it stays visible and switched off, and says "Not available yet" as a tooltip
 * (mouse and keyboard focus), or with `reason="thirdParty"` that it waits for an outside service. The header has no room for small text under a control, so the same text is also its accessible
 * description. Put the disabled control inside.
 */
export function UnavailableTip({ children, className, reason = "notAvailable" }: { children: React.ReactNode; className?: string; reason?: "notAvailable" | "thirdParty" }) {
  const t = useTranslations("common.availability")
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} data-unavailable className={className ?? "inline-flex cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{t(reason)}</TooltipContent>
    </Tooltip>
  )
}
