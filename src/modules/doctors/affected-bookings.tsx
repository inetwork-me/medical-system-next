"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError, type AffectedChoice, type AffectedDecisions, type ApiAffected, type ApiAffectedBooking } from "@/lib/api"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Spinner } from "@/components/ds/spinner"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Segmented } from "@/components/ds/segmented"
import { useSignedInPermission } from "./permissions"
import { ltr, useDoctorText } from "./text"

/**
 * Affected bookings (D27, D57, D91): a change that puts booked patients at risk is not saved until a person has kept or
 * moved each booking. One reusable block for hours, day switch and booking settings (DOC-07), and for leave (DOC-04) and
 * time off (APT-04). The API sends the list (`ApiAffected`); this block collects one choice per booking and hands the
 * decisions back in the shape the API takes (`AffectedDecisions`). Nothing is ever cancelled here.
 */

export type Pick = { action: "keep" } | { action: "move"; date: string; time: string }

/** The free times of one booking on one day (the slots engine through the page's own move-slots call). */
export type LoadSlots = (date: string, booking: ApiAffectedBooking, signal: AbortSignal) => Promise<string[]>

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const fromIso = (s: string) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))

export type AffectedState = {
  picks: Record<number, Pick | undefined>
  setPick: (id: number, p: Pick | undefined) => void
  /** Keep every listed booking as it is. */
  keepAll: () => void
  /** Every listed booking has a decision (a list that is cut at 200 keeps the rest as booked). */
  complete: boolean
  /** True when the list is cut, so the bookings beyond it are kept as booked. */
  keepsRest: boolean
  /** What to send with the save. */
  decisions: AffectedDecisions
}

/** The decisions for one list. Pass `null` while there is nothing to decide. */
export function useAffectedState(list: ApiAffected | null): AffectedState {
  const [picks, setPicks] = React.useState<Record<number, Pick | undefined>>({})
  const setPick = React.useCallback((id: number, p: Pick | undefined) => setPicks((x) => ({ ...x, [id]: p })), [])
  const keepAll = React.useCallback(() => setPicks(Object.fromEntries((list?.items ?? []).map((i) => [i.id, { action: "keep" } as Pick]))), [list])
  const complete = (list?.items ?? []).every((i) => {
    const p = picks[i.id]
    return !!p && (p.action === "keep" || (!!p.date && !!p.time))
  })
  const keepsRest = !!list?.truncated
  const decisions = React.useMemo<AffectedDecisions>(() => {
    const choices: AffectedChoice[] = []
    for (const i of list?.items ?? []) {
      const p = picks[i.id]
      if (!p) continue
      choices.push(p.action === "keep" ? { appointment_id: i.id, version: i.version, action: "keep" } : { appointment_id: i.id, version: i.version, action: "move", date: p.date, time: p.time })
    }
    return { choices, keep_rest: keepsRest }
  }, [list, picks, keepsRest])
  return { picks, setPick, keepAll, complete, keepsRest, decisions }
}

/**
 * Runs a change that may stop on the affected-bookings list. `start` tries the change; if the API answers with the list
 * (422 affected_bookings) it is kept for the dialog, and `confirm` tries again with the person's decisions. A refusal
 * after the list is open (a time taken meanwhile, a booking changed) stays in the dialog as `error`; a refusal on the
 * first try is returned to the caller.
 */
export function useAffectedFlow() {
  const run = React.useRef<((d: AffectedDecisions) => Promise<void>) | null>(null)
  const [list, setList] = React.useState<ApiAffected | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<ApiError | null>(null)

  const attempt = React.useCallback(async (d: AffectedDecisions): Promise<ApiError | null> => {
    if (!run.current) return null
    setBusy(true)
    try {
      await run.current(d)
      setList(null)
      setError(null)
      run.current = null
      return null
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "network")
      if (err.code === "affected_bookings" && err.affected) {
        setList(err.affected)
        setError(null)
        return null
      }
      return err
    } finally {
      setBusy(false)
    }
  }, [])

  const start = React.useCallback((fn: (d: AffectedDecisions) => Promise<void>) => {
    run.current = fn
    setError(null)
    return attempt({})
  }, [attempt])
  const confirm = React.useCallback(async (d: AffectedDecisions) => {
    const err = await attempt(d)
    if (err) setError(err)
  }, [attempt])
  const cancel = React.useCallback(() => {
    run.current = null
    setList(null)
    setError(null)
  }, [])
  return { list, busy, error, start, confirm, cancel }
}

/** The list: one row per booking with Keep or Move, and the times to move to. */
export function AffectedBookings({ list, state, loadSlots, className }: { list: ApiAffected; state: AffectedState; loadSlots: LoadSlots; className?: string }) {
  const t = useTranslations("common.affectedBookings")
  const tc = useTranslations("common.availability")
  const canMove = useSignedInPermission(["appointments.edit", "appointments.edit.own"])
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium tabular-nums">{t("count", { n: list.total })}</p>
        <Button type="button" variant="ghost" size="sm" onClick={state.keepAll}>
          {t("keepAll")}
        </Button>
      </div>
      {list.truncated && (
        <p className="text-xs text-muted-foreground tabular-nums">{t("truncated", { shown: list.shown, total: list.total })}</p>
      )}
      <ul className="flex max-h-80 flex-col divide-y overflow-y-auto rounded-[10px] border bg-card">
        {list.items.map((b) => (
          <Row key={b.id} booking={b} pick={state.picks[b.id]} onPick={(p) => state.setPick(b.id, p)} loadSlots={loadSlots} canMove={canMove} />
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {t("smsNote")}
        <span className="block">{tc("thirdParty")}</span>
      </p>
    </div>
  )
}

function Row({ booking: b, pick, onPick, loadSlots, canMove }: { booking: ApiAffectedBooking; pick: Pick | undefined; onPick: (p: Pick | undefined) => void; loadSlots: LoadSlots; canMove: boolean }) {
  const t = useTranslations("common.affectedBookings")
  const { b: bi, dates } = useDoctorText()
  const when = `${dates.weekdayShort(b.date)} ${dates.dayMonth(b.date)} · ${b.start}`
  const name = b.patient ? bi({ en: b.patient.name_en, ar: b.patient.name_ar }) : t("patientHidden")
  const service = b.service ? bi({ en: b.service.name_en, ar: b.service.name_ar }) : ""
  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">{name}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{ltr([when, service, b.telehealth ? t("telehealth") : ""].filter(Boolean).join(" · "))}</span>
          <span className="text-xs text-warning-soft-foreground">{t.has(`reason.${b.reason}` as never) ? t(`reason.${b.reason}` as never) : t("reason.other")}</span>
        </div>
        <Segmented
          size="sm"
          aria-label={name}
          value={pick?.action ?? ("" as "keep")}
          onValueChange={(v) => onPick(v === "keep" ? { action: "keep" } : { action: "move", date: b.date, time: "" })}
          options={[
            { value: "keep", label: t("keep") },
            { value: "move", label: canMove ? t("move") : <span title={t("moveForbidden")}>{t("move")}</span> },
          ].filter((o) => o.value === "keep" || canMove || pick?.action === "move")}
        />
      </div>
      {pick?.action === "move" && <MovePicker booking={b} pick={pick} onPick={onPick} loadSlots={loadSlots} />}
    </li>
  )
}

function MovePicker({ booking: b, pick, onPick, loadSlots }: { booking: ApiAffectedBooking; pick: Extract<Pick, { action: "move" }>; onPick: (p: Pick) => void; loadSlots: LoadSlots }) {
  const t = useTranslations("common.affectedBookings")
  const [res, setRes] = React.useState<{ load: LoadSlots; date: string; slots: string[]; failed: boolean } | null>(null)
  const date = pick.date
  React.useEffect(() => {
    const ctl = new AbortController()
    loadSlots(date, b, ctl.signal)
      .then((slots) => setRes({ load: loadSlots, date, slots, failed: false }))
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setRes({ load: loadSlots, date, slots: [], failed: true })
      })
    return () => ctl.abort()
  }, [date, b, loadSlots])
  // The answer belongs to one day and one way of asking (the pending change); anything else is still loading.
  const fresh = res && res.load === loadSlots && res.date === date ? res : null
  const slots = fresh?.slots ?? null
  const failed = fresh?.failed ?? false
  return (
    <div className="flex flex-col gap-2 @container sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <DatePicker
          aria-label={t("date")}
          value={fromIso(date)}
          onChange={(d) => d && onPick({ action: "move", date: isoOf(d), time: "" })}
          placeholder="dd/mm/yyyy"
        />
      </div>
      <div className="min-w-0 flex-1">
        {slots === null ? (
          <span className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
            <Spinner size="sm" />
            {t("loadingSlots")}
          </span>
        ) : slots.length === 0 ? (
          <span className="flex min-h-9 items-center text-xs text-muted-foreground">{failed ? t("slotsFailed") : t("noSlots")}</span>
        ) : (
          <Select value={pick.time} onValueChange={(v) => onPick({ action: "move", date, time: v })}>
            <SelectTrigger aria-label={t("time")} className="w-full tabular-nums">
              <SelectValue placeholder={t("pickTime")} />
            </SelectTrigger>
            <SelectContent className="max-h-64">
              {slots.map((s) => (
                <SelectItem key={s} value={s}>
                  <bdi dir="ltr">{s}</bdi>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  )
}

/** The list in a dialog, for changes that have no form of their own (day switch, booking settings). */
export function AffectedBookingsDialog({
  list,
  title,
  description,
  busy,
  error,
  loadSlots,
  onConfirm,
  onCancel,
}: {
  list: ApiAffected
  title: React.ReactNode
  description?: React.ReactNode
  busy: boolean
  /** A refusal of the last try (a slot taken meanwhile, a booking changed). */
  error: string | null
  loadSlots: LoadSlots
  onConfirm: (d: AffectedDecisions) => void
  onCancel: () => void
}) {
  const t = useTranslations("common.affectedBookings")
  const state = useAffectedState(list)
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && !busy && onCancel()}
      title={title}
      description={description}
      icon="warning-2"
      width="sm:max-w-170 max-h-[calc(100dvh-2rem)] overflow-y-auto"
      secondary={
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => onConfirm(state.decisions)} disabled={busy || !state.complete}>
          {busy && <Spinner size="sm" tone="inverse" />}
          {t("confirm")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <AffectedBookings list={list} state={state} loadSlots={loadSlots} />
        {error && (
          <p role="alert" className="rounded-[10px] bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    </ResponsiveDialog>
  )
}
