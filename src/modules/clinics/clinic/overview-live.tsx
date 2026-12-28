"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { isModuleEnabled, IfModule } from "@/lib/modules"
import { listClinicHomeVisits, type ApiClinicHomeVisit, type ApiClinicHomeVisits, type ApiClinicOverview } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { Pagination } from "@/components/ds/module-controls"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { Widget } from "@/components/ds/widget"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { doctorHref } from "@/modules/doctors/href"
import { useClinicText } from "../text"
import type { Clinic } from "../data"

/**
 * The Overview cards on the real session (CLN-03). Every card reads the same overview answer. A card whose figure has no source
 * yet (visits, rooms and the daily counters are not built) keeps its title and says "Not available yet" (D49); nothing here is
 * a made-up number. A failed request gives each card an inline retry, and the header and the tabs stay.
 */
export type Overview = { state: "loading" | "error" | "ready"; data: ApiClinicOverview | null; reload: () => void }

function NotAvailable() {
  const na = useTranslations("common.availability")("notAvailable")
  return <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{na}</p>
}

function CardRetry({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("clinics.page")
  const tr = useTranslations("common.actions")("tryAgain")
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
      <p className="text-sm text-muted-foreground">{t("cardFailed")}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {tr}
      </Button>
    </div>
  )
}

/** Skeleton while the answer is on its way, the inline retry when it failed, else the card's body. */
function Body({ ov, height = "h-24", children }: { ov: Overview; height?: string; children: (data: ApiClinicOverview) => React.ReactNode }) {
  if (ov.state === "loading") return <Skeleton className={cn("w-full rounded-lg", height)} />
  if (ov.state === "error" || !ov.data) return <CardRetry onRetry={ov.reload} />
  return <>{children(ov.data)}</>
}

/** Today as YYYY-MM-DD in the browser's day, and the first of its month. */
function monthRange() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return { from: `${d.getFullYear()}-${p(d.getMonth() + 1)}-01`, to: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` }
}

export function LiveFlow({ ov, className }: { ov: Overview; className?: string }) {
  const t = useTranslations("clinics.flow")
  return (
    <Widget title={t("title")} description={t("text")} className={cn("gap-4 p-5", className)}>
      <Body ov={ov} height="h-40">
        {() => <NotAvailable />}
      </Body>
    </Widget>
  )
}

export function LiveMonth({ ov, className }: { ov: Overview; className?: string }) {
  const t = useTranslations("clinics.month")
  const na = useTranslations("common.availability")("notAvailable")
  const { dates } = useClinicText()
  const { from, to } = React.useMemo(() => monthRange(), [])
  const items = ["visits", "noShow", "rating", "revenue"] as const
  return (
    <Widget title={t("title")} description={dates.dayRange(from, to).replace(" – ", "–")} className={cn("gap-4 p-5", className)}>
      <Body ov={ov} height="h-24">
        {() => (
          <div className="grid grid-cols-2 gap-3 @2xl/widget:grid-cols-4">
            {items.map((k) => (
              <div key={k} className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-muted p-3">
                <span className="text-xs text-muted-foreground">{t(k)}</span>
                <span className="text-lg font-semibold text-foreground tabular-nums">—</span>
                <span className="text-xs text-muted-foreground">{na}</span>
              </div>
            ))}
          </div>
        )}
      </Body>
    </Widget>
  )
}

export function LiveOnDuty({ ov, staff = false, className }: { ov: Overview; staff?: boolean; className?: string }) {
  const t = useTranslations("clinics.duty")
  const na = useTranslations("common.availability")("notAvailable")
  const { b } = useClinicText()
  const duty = ov.data?.doctors_on_duty
  const description = !duty ? undefined : duty.on === null ? t("textNa", { all: duty.all }) : t("text", { on: duty.on, all: duty.all })
  return (
    <Widget title={t(staff ? "titleStaff" : "title")} description={description} className={cn("gap-2 p-5", className)}>
      <Body ov={ov} height="h-32">
        {(d) =>
          d.doctors_on_duty.rows.length === 0 ? (
            <EmptyState icon="people" title={t("empty")} className="py-6" />
          ) : (
            <ul className="flex flex-col divide-y">
              {d.doctors_on_duty.rows.map((r) => {
                const name = b({ en: r.name_en, ar: r.name_ar })
                return (
                  <li key={r.id} className="flex items-center gap-2.5 py-2.5">
                    <Avatar size="sm">
                      <AvatarFallback>{r.initials}</AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                      {isModuleEnabled("doctors") ? (
                        <Link
                          href={doctorHref(String(r.id))}
                          className="truncate rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        >
                          {name}
                        </Link>
                      ) : (
                        <span className="truncate text-sm font-medium">{name}</span>
                      )}
                      <StatusBadge tone="neutral">{na}</StatusBadge>
                    </div>
                  </li>
                )
              })}
            </ul>
          )
        }
      </Body>
    </Widget>
  )
}

export function LiveQueue({ ov, className }: { ov: Overview; className?: string }) {
  const t = useTranslations("clinics.queue")
  return (
    <Widget
      title={t("title")}
      className={cn("gap-2 p-5", className)}
      action={
        <IfModule id="appointments">
          <Button variant="ghost" size="sm" className="-me-2 shrink-0" asChild>
            <Link href="/appointments/waiting-room">
              {t("waitingRoom")}
              <Icon name="arrow-right-1" size={16} />
            </Link>
          </Button>
        </IfModule>
      }
    >
      <Body ov={ov} height="h-24">
        {() => <NotAvailable />}
      </Body>
    </Widget>
  )
}

const HOME_STATUS: Record<ApiClinicHomeVisit["status"], "booked" | "onTheWay" | "arrived" | "completed" | "notHome"> = {
  waiting: "booked",
  waiting_order: "booked",
  assigned: "booked",
  cancelled: "booked",
  on_the_way: "onTheWay",
  at_patient: "arrived",
  done: "completed",
  not_home: "notHome",
}
const HOME_TONE = { booked: "neutral", onTheWay: "info", arrived: "warning", completed: "success", notHome: "neutral" } as const

/** Home care · Overview: today's visits, by staff and by ambulance, 20 at a time (HOM-06): time, patient over "district · service · staff", status. */
export function LiveHomeVisits({ clinic: c, className }: { clinic: Clinic; className?: string }) {
  const t = useTranslations("clinics.homeVisits")
  const { b } = useClinicText()
  const [page, setPage] = React.useState(1)
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ key: string; data: ApiClinicHomeVisits | null } | null>(null)
  const key = `${c.key}/${page}/${attempt}`
  React.useEffect(() => {
    const ctl = new AbortController()
    listClinicHomeVisits(c.key, page, ctl.signal).then(
      (data) => setGot({ key, data }),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ key, data: null })
      }
    )
    return () => ctl.abort()
  }, [c.key, page, key])
  const fresh = got?.key === key
  const res = got?.data
  const n = res?.meta.counts
  return (
    <Widget
      title={t("title")}
      description={n && t("text", { done: n.done, all: n.today, left: n.left })}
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
      {fresh && !res ? (
        <CardRetry onRetry={() => setAttempt((x) => x + 1)} />
      ) : !res ? (
        <Skeleton className="h-24 w-full rounded-lg" />
      ) : res.data.length === 0 ? (
        <EmptyState icon="house-2" title={t("empty")} className="py-6" />
      ) : (
        <>
          <ul className={cn("flex flex-col divide-y", !fresh && "opacity-60")} aria-label={b(c.name)} aria-busy={!fresh || undefined}>
            {res.data.map((v) => {
              const status = HOME_STATUS[v.status]
              return (
                <li key={v.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-11 shrink-0 text-xs font-medium text-muted-foreground tabular-nums">{v.time ?? "—"}</span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{b({ en: v.patient.name_en, ar: v.patient.name_ar })}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {v.district} · {b(v.service)} · {v.staff ? b({ en: v.staff.name_en, ar: v.staff.name_ar }) : <bdi dir="ltr">{v.unit ?? "—"}</bdi>}
                    </span>
                  </div>
                  <StatusBadge tone={HOME_TONE[status]}>{t(`status.${status}`)}</StatusBadge>
                </li>
              )
            })}
          </ul>
          {res.meta.last_page > 1 && <Pagination page={page} pageCount={res.meta.last_page} onPage={setPage} />}
        </>
      )}
    </Widget>
  )
}

export function LiveRooms({ ov, className }: { ov: Overview; className?: string }) {
  const t = useTranslations("clinics.roomsNow")
  return (
    <Widget title={t("title")} className={cn("gap-4 p-5", className)}>
      <Body ov={ov} height="h-16">
        {() => <NotAvailable />}
      </Body>
    </Widget>
  )
}

/** The clinic's own doctor count for the header chip (real session) or the sample list's. */
export const doctorCountOf = (c: Clinic) => (c.live ? c.live.doctors : c.doctors.length)
