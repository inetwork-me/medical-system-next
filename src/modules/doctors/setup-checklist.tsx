"use client"

import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { Widget } from "@/components/ds/widget"
import { Progress } from "@/components/ui/progress"
import { SETUP_STEPS, type SetupStep } from "./data"
import { doctorHref, type DoctorTab } from "./href"

const STEP_TAB: Record<SetupStep, DoctorTab> = { personal: "settings", licence: "settings", clinic: "settings", hours: "schedule", account: "settings" }

/**
 * Widget / New Doctor Checklist — "Before they can be booked": progress, the 5 steps (done = green tick) and the note.
 * On a doctor page (doctorKey set) the open steps link to the tab that finishes them, like the Clinics checklist.
 * `unconnected` steps wait for an outside service: they are never ticked or counted and say so (D49, D562).
 */
export function SetupChecklist({ done, doctorKey, className, linkable, unconnected }: { done: Record<SetupStep, boolean | null>; doctorKey?: string; className?: string; linkable?: readonly DoctorTab[]; unconnected?: readonly SetupStep[] }) {
  const t = useTranslations("doctors.setup")
  const tc = useTranslations("common.availability")
  const ticked = (k: SetupStep) => !!done[k] && !unconnected?.includes(k)
  const n = SETUP_STEPS.filter(ticked).length
  const total = SETUP_STEPS.filter((k) => !unconnected?.includes(k)).length
  return (
    <Widget title={t("title")} description={t("done", { n, total })} className={cn("gap-4 p-5", className)}>
      <Progress value={(n / total) * 100} className="h-1.5" aria-label={t("done", { n, total })} />
      <ul className="flex flex-col gap-3">
        {SETUP_STEPS.map((k) => {
          const ok = ticked(k)
          return (
            <li key={k} className="flex items-center gap-2">
              <Icon name={ok ? "tick-circle" : "record-circle"} size={18} className={ok ? "text-success" : "text-muted-foreground"} />
              {unconnected?.includes(k) ? (
                <span className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
                  {t(k)}
                  <span className="text-xs">{tc("thirdParty")}</span>
                </span>
              ) : doctorKey && !ok && linkable && !linkable.includes(STEP_TAB[k]) ? (
                // A tab that is not on the API yet: the step stays visible, switched off (D49).
                <span aria-disabled="true" className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
                  {t(k)}
                  <span className="text-xs">{tc("notAvailable")}</span>
                </span>
              ) : doctorKey && !ok ? (
                <Link href={doctorHref(doctorKey, STEP_TAB[k])} className="text-sm text-primary underline-offset-2 hover:underline">
                  {t(k)}
                </Link>
              ) : (
                <span className={cn("text-sm", ok ? "text-foreground" : "text-muted-foreground")}>{t(k)}</span>
              )}
            </li>
          )
        })}
      </ul>
      <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
        <Icon name="info-circle" size={18} className="shrink-0" />
        {t("note", { total })}
      </p>
    </Widget>
  )
}
