"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import type { Bi } from "@/lib/mock/bi"
import { Link } from "@/i18n/navigation"
import { IfModule } from "@/lib/modules"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { Widget } from "@/components/ds/widget"
import { Button } from "@/components/ui/button"
import { HOME_VISITS, doctorById, hhmm, type HomeStatus } from "@/modules/appointments/data"
import { ADDRESSES } from "@/modules/appointments/home"
import { CLINICS_TODAY, type Clinic } from "../data"
import { useClinicText } from "../text"

type Visit = { time: string; patient: Bi; district: Bi; service: Bi; staff: Bi; status: HomeStatus }

const b2 = (en: string, ar: string): Bi => ({ en, ar })
/**
 * Visits done earlier today (the Appointments mock only keeps the design's 3 home visits of the day), so the list adds
 * up to the card: 6 of 9 done · 1 on the way · 3 left.
 */
const DONE: [string, Bi, Bi, Bi, string][] = [
  ["08:00", b2("Mona Al-Shehri", "منى الشهري"), b2("Al Olaya", "العليا"), b2("Flu vaccine · adult", "لقاح الإنفلونزا · بالغ"), "nh"],
  ["08:15", b2("Abdullah Al-Mutairi", "عبدالله المطيري"), b2("Al Sulimaniyah", "السليمانية"), b2("Physio session at home", "جلسة علاج طبيعي بالبيت"), "pt"],
  ["09:00", b2("Nouf Al-Otaibi", "نوف العتيبي"), b2("Al Wurud", "الورود"), b2("Child vaccines at home", "تطعيمات الأطفال بالبيت"), "nh"],
  ["09:15", b2("Turki Al-Ghamdi", "تركي الغامدي"), b2("Al Rawdah", "الروضة"), b2("Physio session at home", "جلسة علاج طبيعي بالبيت"), "pt"],
  ["09:30", b2("Lama Al-Zahrani", "لمى الزهراني"), b2("Al Muruj", "المروج"), b2("Wound dressing", "غيار جروح"), "nh"],
  ["09:50", b2("Khalid Al-Anazi", "خالد العنزي"), b2("Al Nakheel", "النخيل"), b2("Flu vaccine · adult", "لقاح الإنفلونزا · بالغ"), "nh"],
]

/** Home care's day: the visits done today plus Appointments' home visits for the day, in time order. */
export function homeVisitsOn(date: string): Visit[] {
  const done: Visit[] =
    date === CLINICS_TODAY
      ? DONE.map(([time, patient, district, service, staff]) => ({ time, patient, district, service, staff: doctorById(staff).name, status: "completed" }))
      : []
  const booked: Visit[] = HOME_VISITS.filter((a) => a.date === date && a.home).map((a) => ({
    time: hhmm(a.start),
    patient: a.patient!,
    district: ADDRESSES.find((x) => x.id === a.home!.addressId)?.district ?? b2("—", "—"),
    service: a.reason!,
    staff: doctorById(a.doctor).name,
    status: a.home!.status,
  }))
  return [...done, ...booked].sort((x, y) => x.time.localeCompare(y.time))
}

const TONE: Record<HomeStatus, "neutral" | "info" | "success" | "warning"> = {
  booked: "neutral",
  onTheWay: "info",
  arrived: "warning",
  completed: "success",
  notHome: "neutral",
}

/** Home care · Overview: today's visits — time · patient over "district · service · staff" · status. */
export function HomeVisitsToday({ clinic: c, className }: { clinic: Clinic; className?: string }) {
  const t = useTranslations("clinics.homeVisits")
  const { b } = useClinicText()
  const list = homeVisitsOn(CLINICS_TODAY)
  const done = list.filter((v) => v.status === "completed").length
  return (
    <Widget
      title={t("title")}
      description={t("text", { done, all: list.length, left: list.length - done })}
      className={cn("gap-2 p-5", className)}
      action={
        <IfModule id="appointments">
          <Button variant="outline" size="sm" className="shrink-0" asChild>
            <Link href="/appointments/list">
              {t("all")}
              <Icon name="arrow-right-1" size={16} />
            </Link>
          </Button>
        </IfModule>
      }
    >
      {list.length === 0 ? (
        <EmptyState icon="house-2" title={t("empty")} className="py-6" />
      ) : (
        <ul className="flex flex-col divide-y" aria-label={b(c.name)}>
          {list.map((v) => (
            <li key={v.time + v.patient.en} className="flex items-center gap-3 py-2.5">
              <span className="w-11 shrink-0 text-xs font-medium text-muted-foreground tabular-nums">{v.time}</span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{b(v.patient)}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {b(v.district)} · {b(v.service)} · {b(v.staff)}
                </span>
              </div>
              <StatusBadge tone={TONE[v.status]}>{t(`status.${v.status}`)}</StatusBadge>
            </li>
          ))}
        </ul>
      )}
    </Widget>
  )
}
