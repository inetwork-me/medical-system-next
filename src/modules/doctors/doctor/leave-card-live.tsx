"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { clinicToday } from "@/lib/calendar"

import { getLeaveCard, type ApiDoctorRow, type ApiLeaveCard, type ApiLeaveType } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { Widget } from "@/components/ds/widget"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { LiveRequestDialog, PlanOutcome, type Outcome } from "../leave-live"
import { ltr, useDoctorText } from "../text"

const TYPE_KEY = { annual: "annual", sick: "sick", conference: "conference", training: "training", day_off: "dayOff" } as const satisfies Record<ApiLeaveType, string>

/**
 * Doctor page · Leave card on the real session, drawn as the Overview card: the annual balance of this year with its bar, this doctor's
 * leave that has not ended (type, cover or place, status) and the Request button, which opens the Request leave dialog fixed to this
 * doctor. The button shows only to a person who may request leave for this doctor. One request fills the card.
 */
export function LeaveCardLive({ doctor, className }: { doctor: Pick<ApiDoctorRow, "id" | "name_en" | "name_ar" | "clinic">; className?: string }) {
  const doctorId = doctor.id
  const t = useTranslations("doctors.leave")
  const tr = useTranslations("doctors.request")
  const tc = useTranslations("common.actions")
  const { b, dates } = useDoctorText()
  const [attempt, setAttempt] = React.useState(0)
  const [card, setCard] = React.useState<ApiLeaveCard | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [requesting, setRequesting] = React.useState(false)
  const [outcome, setOutcome] = React.useState<Outcome | null>(null)

  React.useEffect(() => {
    const ctl = new AbortController()
    getLeaveCard(doctorId, ctl.signal)
      .then((r) => {
        setFailed(false)
        setCard(r.data)
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setFailed(true)
      })
    return () => ctl.abort()
  }, [doctorId, attempt])
  const reload = React.useCallback(() => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }, [])

  return (
    <Widget
      title={t("title")}
      description={t("text", { year: card?.year ?? Number(clinicToday().slice(0, 4)) })}
      className={cn("gap-3 p-5", className)}
      action={
        card?.can_request ? (
          <Button variant="ghost" size="sm" className="-me-2 shrink-0" onClick={() => setRequesting(true)}>
            <Icon name="add" size={16} />
            {tr("open")}
          </Button>
        ) : undefined
      }
    >
      {failed ? (
        <div className="flex items-center justify-between gap-2 py-2" role="alert">
          <span className="text-xs text-muted-foreground">{t("cardFailed")}</span>
          <Button variant="outline" size="sm" onClick={reload}>
            {tc("tryAgain")}
          </Button>
        </div>
      ) : !card ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-1.5 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-semibold tabular-nums">{t("left", { n: card.left })}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{t("used", { used: card.used, total: card.total })}</span>
          </div>
          <Progress value={(card.used / card.total) * 100} className="h-1.5" aria-label={t("used", { used: card.used, total: card.total })} />
          {card.upcoming.length === 0 ? (
            <p className="py-2 text-xs text-muted-foreground">{t("none")}</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {card.upcoming.map((l) => {
                const cover = l.cover ? b({ en: l.cover.name_en, ar: l.cover.name_ar }) : ""
                const sub = [t(`type.${TYPE_KEY[l.type]}`), cover ? t("cover", { name: cover }) : (l.place ?? "")].filter(Boolean).join(" · ")
                return (
                  <li key={l.id} className="flex items-center gap-2.5 py-2.5">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium tabular-nums">{ltr(l.from === l.to ? dates.short(l.from) : dates.dayRange(l.from, l.to).replace(" – ", "–"))}</span>
                      <span className="text-xs text-muted-foreground">{sub}</span>
                    </div>
                    <StatusBadge tone={l.status === "approved" ? "success" : "warning"}>{t(`status.${l.status}`)}</StatusBadge>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
      {requesting && <LiveRequestDialog src={{ reload }} doctor={doctor} onOpenChange={setRequesting} onOutcome={setOutcome} />}
      {outcome && <PlanOutcome key={outcome.key} outcome={outcome} reload={reload} onDone={() => setOutcome(null)} />}
    </Widget>
  )
}
