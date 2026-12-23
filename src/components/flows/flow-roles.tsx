"use client"

import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"

/**
 * Who a guided flow is for, as tags (Quick tour, All tours, the guide card, Help). The copy is the flow's own
 * `<ns>.flows.<key>.role`, one role per part, joined with " · " ("Cashier · Billing team"), so each part is one tag.
 */
export const flowRoleTags = (role: string) =>
  role
    .split(" · ")
    .map((r) => r.trim())
    .filter(Boolean)

export function FlowRoles({ role, className }: { role: string; className?: string }) {
  const t = useTranslations("tour.quick")
  return (
    <span role="list" aria-label={t("roles")} className={cn("flex flex-wrap gap-1.5", className)}>
      {flowRoleTags(role).map((r) => (
        <Badge key={r} role="listitem" variant="outline" className="bg-muted/50 font-normal text-muted-foreground">
          {r}
        </Badge>
      ))}
    </span>
  )
}
