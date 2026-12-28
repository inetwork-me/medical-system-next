"use client"

import { useTranslations } from "next-intl"

import type { ApiHomeOverdue } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { useHcLive } from "./live-text"
import { HcNotice, ltrRun } from "./parts"

/** Half an hour after a home visit should have ended: who to call, on the calendar and on the Home care page (D440). */
export function HomeOverdue({ list }: { list: ApiHomeOverdue[] }) {
  const t = useTranslations("appointments.home")
  const { name } = useHcLive()
  if (!list.length) return null
  return (
    <ul className="flex flex-col gap-2">
      {list.map((o) => (
        <li key={o.appointment_id}>
          <HcNotice tone="warning">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {t("overdue", { name: name(o), time: ltrRun(o.until) })}
              {o.phone && (
                <a href={`tel:${o.phone.replace(/\s+/g, "")}`} className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline max-sm:min-h-11">
                  <Icon name="call" size={16} />
                  <bdi dir="ltr">{o.phone}</bdi>
                </a>
              )}
            </span>
          </HcNotice>
        </li>
      ))}
    </ul>
  )
}
