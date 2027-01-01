"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { listHomecareMaintenance, startHomecareMaintenance, type ApiHomecareLogRow, type ApiHomecareUnit } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { HcNotice, Latin, ltrRun } from "../parts"
import { dayOf, fieldDay, hhmm, isoDay, useHcLive, validTime } from "../live-text"
import { TimeInput } from "./time-input"

/** Put an ambulance in maintenance: why, and when it is expected back. It comes back only when a person says so. */
export function MaintenanceLive({ unit, onOpenChange, onSaved }: { unit: ApiHomecareUnit; onOpenChange: (open: boolean) => void; onSaved: (unit: ApiHomecareUnit) => void }) {
  const { t, tl, refusal } = useHcLive()
  const [now] = React.useState(() => new Date())
  const [reason, setReason] = React.useState("")
  const [day, setDay] = React.useState<Date | undefined>()
  const [time, setTime] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  const back = day && validTime(time) ? `${isoDay(day)}T${time}` : null
  const past = back !== null && back <= `${dayOf(now)}T${hhmm(now)}`

  const save = async () => {
    setTried(true)
    setFailed(null)
    if (!reason.trim() || !back || past) return
    setBusy(true)
    try {
      const { data } = await startHomecareMaintenance(unit.id, { reason: reason.trim(), expected_back: back })
      onSaved(data)
      onOpenChange(false)
      toast.success(tl("maintenanceDone", { unit: ltrRun(data.number) }))
    } catch (e) {
      setBusy(false)
      setFailed(refusal(e) ?? tl("saveFailedText"))
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={<>{t("ambulances.maintenanceTitle")} · <Latin>{unit.number}</Latin></>}
      icon="setting-2"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} loading={busy}>
          {t("ambulances.maintenanceTitle")}
        </Button>
      }
    >
      <Field label={tl("reason")} required error={tried && !reason.trim() ? tl("reasonBad") : undefined}>
        <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} autoComplete="off" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tl("backDay")} required error={tried && !day ? tl("dayBad") : undefined}>
          {(p) => <DatePicker {...p} value={day} onChange={setDay} min={fieldDay(dayOf(now))} eitherCalendar placeholder="dd/mm/yyyy" />}
        </Field>
        <Field label={tl("backTime")} required error={tried && !validTime(time) ? tl("timeBad") : past ? tl("backPast") : undefined}>
          <TimeInput value={time} onChange={setTime} />
        </Field>
      </div>
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}

/** The service log of an ambulance, newest first, 20 at a time. */
export function ServiceLogLive({ unit, onOpenChange }: { unit: ApiHomecareUnit; onOpenChange: (open: boolean) => void }) {
  const { t, tl, name, when } = useHcLive()
  const tc = useTranslations("common.actions")
  const [rows, setRows] = React.useState<ApiHomecareLogRow[]>([])
  const [page, setPage] = React.useState(1)
  const [last, setLast] = React.useState(1)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    const c = new AbortController()
    listHomecareMaintenance(unit.id, page, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows((old) => (page === 1 ? res.data : [...old, ...res.data.filter((r) => !old.some((x) => x.id === r.id))]))
        setLast(res.meta.last_page)
        setPhase("ready")
      },
      () => {
        if (!c.signal.aborted) setPhase("error")
      }
    )
    return () => c.abort()
  }, [unit.id, page, tick])

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={<>{t("ambulances.logTitle")} · <Latin>{unit.number}</Latin></>}
      icon="document-text"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("close")}
        </Button>
      }
    >
      {rows.length > 0 && (
        <ul className="flex flex-col divide-y">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 py-3 text-xs text-muted-foreground tabular-nums first:pt-0">
              <span className="text-sm font-medium break-words text-foreground">
                <bdi>{r.reason}</bdi>
              </span>
              <bdi>{tl("logFrom", { time: when(r.started_at), name: name(r.started_by) })}</bdi>
              <bdi>{r.ended_at ? tl("logTo", { time: when(r.ended_at), name: name(r.ended_by) }) : tl("logBack", { time: when(r.expected_back_at) })}</bdi>
            </li>
          ))}
        </ul>
      )}
      {phase === "loading" && (
        <div className="flex flex-col gap-2" role="status" aria-label={tl("loading")}>
          {Array.from({ length: rows.length ? 1 : 3 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      )}
      {phase === "error" && (
        <EmptyState
          icon="danger"
          title={tl("loadFailed")}
          description={tl("loadFailedText")}
          actions={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPhase("loading")
                setTick((n) => n + 1)
              }}
            >
              {tc("tryAgain")}
            </Button>
          }
        />
      )}
      {phase === "ready" && rows.length === 0 && <EmptyState icon="document-text" title={tl("logEmpty")} />}
      {phase === "ready" && page < last && (
        <Button
          variant="outline"
          size="sm"
          className="self-center"
          onClick={() => {
            setPhase("loading")
            setPage(page + 1)
          }}
        >
          {tl("showMore")}
        </Button>
      )}
    </ResponsiveDialog>
  )
}
