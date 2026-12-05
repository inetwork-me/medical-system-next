"use client"

import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"

/** The sections of one hospital group: Overview (OWN-04) and Staff (OWN-05). */
export function GroupTabs({ id, active }: { id: string; active: "overview" | "staff" }) {
  const t = useTranslations("owner.group")
  const tab = (on: boolean) =>
    cn("px-3 py-2 text-sm font-medium", on ? "-mb-px border-b-2 border-primary text-foreground" : "text-muted-foreground hover:text-foreground")

  return (
    <nav aria-label={t("tabs")} className="flex gap-1 border-b">
      <Link href={`/owner/groups/${encodeURIComponent(id)}`} aria-current={active === "overview" ? "page" : undefined} className={tab(active === "overview")}>
        {t("tabOverview")}
      </Link>
      <Link href={`/owner/groups/${encodeURIComponent(id)}/staff`} aria-current={active === "staff" ? "page" : undefined} className={tab(active === "staff")}>
        {t("tabStaff")}
      </Link>
    </nav>
  )
}
