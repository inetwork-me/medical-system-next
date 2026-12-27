"use client"

import { useTranslations } from "next-intl"

import type { ApiMemberOverview } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { Widget } from "@/components/ds/widget"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { ClinicTile } from "@/modules/clinics/parts"
import { clinicHref } from "@/modules/clinics/href"
import { languagesOf } from "../data"
import { ltr, useDoctorText } from "../text"
import { LeaveCardLive } from "./leave-card-live"

/**
 * Overview of a nurse or a therapist on the real session (DOC-12): the header and where they work. The widgets
 * with no source for them stay on the page and say "Not available yet" (D49). A therapist has the Leave card (PHY-03).
 */
export function MemberOverview({ data }: { data: ApiMemberOverview }) {
  const t = useTranslations("doctors")
  return (
    <>
      <MemberHeader data={data} />
      <div className="@container/ov">
        <div className="grid grid-cols-1 gap-4 @xl/ov:grid-cols-2 @5xl/ov:grid-cols-[minmax(0,1fr)_22.5rem] @5xl/ov:items-start @5xl/ov:gap-6">
          <div className="contents @5xl/ov:flex @5xl/ov:flex-col @5xl/ov:gap-6">
            <Off title={t("today.title")} className="order-1 @xl/ov:col-span-2 @5xl/ov:order-none" />
            <Off title={t("week.title")} className="order-5 @5xl/ov:order-none" />
            <Off title={t("month.title")} className="order-4 @xl/ov:order-2 @xl/ov:col-span-2 @5xl/ov:order-none" />
          </div>
          <div className="contents @5xl/ov:flex @5xl/ov:flex-col @5xl/ov:gap-6">
            <WorksIn data={data} className="order-2 @xl/ov:order-3 @5xl/ov:order-none" />
            <Off title={t("creds.title")} className="order-3 @xl/ov:order-4 @5xl/ov:order-none" />
            {data.doctor.staff_role === "therapist" ? (
              <LeaveCardLive
                doctor={{ id: data.doctor.id, name_en: data.doctor.name_en, name_ar: data.doctor.name_ar, clinic: data.doctor.clinic }}
                className="order-6 @5xl/ov:order-none"
              />
            ) : (
              <Off title={t("leave.title")} className="order-6 @5xl/ov:order-none" />
            )}
          </div>
        </div>
      </div>
    </>
  )
}

/** A widget with no source for this person yet. */
function Off({ title, className }: { title: string; className?: string }) {
  const na = useTranslations("common.availability")("notAvailable")
  return (
    <Widget title={title} className={cn("gap-2 p-5", className)}>
      <p className="py-2 text-xs text-muted-foreground">{na}</p>
    </Widget>
  )
}

function MemberHeader({ data }: { data: ApiMemberOverview }) {
  const t = useTranslations("doctors.header")
  const na = useTranslations("common.availability")("notAvailable")
  const { b } = useDoctorText()
  const d = data.doctor
  const facts = [d.years_experience != null ? t("years", { n: d.years_experience }) : "", d.languages.length ? b(languagesOf(d.languages)) : ""].filter(Boolean)
  return (
    <section className="@container/hd rounded-xl border bg-card p-5">
      <div className="flex flex-col gap-4 @4xl/hd:flex-row @4xl/hd:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <Avatar size="lg" className="size-13">
            <AvatarFallback>{d.initials}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-col items-start gap-1 @4xl/hd:flex-row @4xl/hd:items-center @4xl/hd:gap-2">
              <h2 className="text-xl font-semibold">{b({ en: d.name_en, ar: d.name_ar })}</h2>
              <StatusBadge tone="neutral">{na}</StatusBadge>
            </div>
            <p className="text-sm text-muted-foreground">{b({ en: d.title_en ?? "", ar: d.title_ar ?? "" })}</p>
          </div>
        </div>
        <ul className="flex flex-wrap gap-1.5 @4xl/hd:w-90 @4xl/hd:justify-end">
          {facts.map((x) => (
            <li key={x} className="inline-flex h-6 items-center rounded-full border bg-card px-2.5 text-xs font-medium text-foreground">
              {ltr(x)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** The main clinic and room, or a dash while none is set. The hours have no source, so the widget's line says so. */
function WorksIn({ data, className }: { data: ApiMemberOverview; className?: string }) {
  const t = useTranslations("doctors.works")
  const tp = useTranslations("doctors.profile")
  const na = useTranslations("common.availability")("notAvailable")
  const { b } = useDoctorText()
  const d = data.doctor
  const name = d.clinic ? b({ en: d.clinic.name_en, ar: d.clinic.name_ar }) : "–"
  return (
    <Widget title={t(d.female ? "titleF" : "title")} description={na} className={cn("gap-2 p-5", className)}>
      <div className="flex items-center gap-2.5 py-2.5">
        <ClinicTile icon="hospital" tone="accent" className="size-9" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{d.clinic ? t("member", { clinic: name }) : name}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">{ltr(tp("roomValue", { n: d.room ?? "–" }))}</span>
        </div>
        {d.clinic && isModuleEnabled("clinics") && (
          <Button variant="ghost" size="icon-sm" asChild>
            <Link href={clinicHref(String(d.clinic.id))} aria-label={t("openClinic", { clinic: name })}>
              <Icon name="arrow-right-1" size={16} />
            </Link>
          </Button>
        )}
      </div>
    </Widget>
  )
}
