"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { getPlanRun, type ApiAffected, type ApiPlanRun, type ApiPlanRunRef, type ApiWriteResult } from "@/lib/api"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Spinner } from "@/components/ds/spinner"
import { Button } from "@/components/ui/button"
import { ltr, useDoctorText } from "./text"

/**
 * What a plan for a long list of affected bookings did (D27, D57). A plan of a few bookings is applied in the request: if some could
 * not be placed they are listed here and stay booked. A long plan runs in the queue: this dialog polls the run until it is done, and
 * the person may close it meanwhile. Nothing is cancelled unless the person picked Cancel.
 */

type View = { kind: "run"; run: ApiPlanRunRef } | { kind: "left"; unplaced: ApiAffected; moved: number; cancelled: number }

/** Reads one run: a doctor's by default, a clinic's for a pause or an archive (CLN-04). */
export type ReadPlanRun = (id: string, run: number, signal?: AbortSignal) => Promise<{ data: ApiPlanRun }>

/** `report` takes the answer of a write; `node` is the dialog to render (or null). */
export function usePlanOutcome(id: string, refresh: () => Promise<void>, readRun: ReadPlanRun = getPlanRun) {
  const [view, setView] = React.useState<View | null>(null)
  const report = React.useCallback((r: ApiWriteResult) => {
    if (r.plan_run) setView({ kind: "run", run: r.plan_run })
    else if (r.unplaced && r.unplaced.total > 0) setView({ kind: "left", unplaced: r.unplaced, moved: r.moved ?? 0, cancelled: r.cancelled ?? 0 })
  }, [])
  const close = React.useCallback(() => setView(null), [])
  const node = view ? <PlanOutcomeDialog id={id} view={view} refresh={refresh} readRun={readRun} onClose={close} /> : null
  return { report, node }
}

const POLL_MS = 1500

function PlanOutcomeDialog({ id, view, refresh, readRun, onClose }: { id: string; view: View; refresh: () => Promise<void>; readRun: ReadPlanRun; onClose: () => void }) {
  const t = useTranslations("common.affectedBookings")
  const [run, setRun] = React.useState<ApiPlanRun | null>(null)
  const runId = view.kind === "run" ? view.run.id : null
  const settled = run?.status === "done" || run?.status === "failed"

  React.useEffect(() => {
    if (runId === null) return
    const ctl = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      try {
        const r = (await readRun(id, runId, ctl.signal)).data
        setRun(r)
        if (r.status === "queued" || r.status === "running") timer = setTimeout(() => void tick(), POLL_MS)
        else void refresh()
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return
        timer = setTimeout(() => void tick(), POLL_MS * 2)
      }
    }
    void tick()
    return () => {
      ctl.abort()
      clearTimeout(timer)
    }
  }, [id, runId, refresh, readRun])

  const left = view.kind === "left" ? view.unplaced : (run?.unplaced ?? null)
  const moved = view.kind === "left" ? view.moved : (run?.placed ?? 0)
  const cancelled = view.kind === "left" ? view.cancelled : (run?.cancelled ?? 0)
  const waiting = view.kind === "run" && !settled
  const failed = run?.status === "failed"

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={waiting ? t("planWaitingTitle") : failed ? t("planFailedTitle") : t("planDoneTitle")}
      description={waiting ? t("planWaitingText") : failed ? t("planFailed") : t("planDoneText", { moved, cancelled, kept: left?.total ?? 0 })}
      icon={failed ? "warning-2" : "tick-circle"}
      width="sm:max-w-170 max-h-[calc(100dvh-2rem)] overflow-y-auto"
      primary={<Button onClick={onClose}>{t("close")}</Button>}
    >
      <div className="flex flex-col gap-3">
        {waiting && (
          <p className="flex items-center gap-2 text-sm tabular-nums" role="status">
            <Spinner size="sm" />
            {t("planProgress", { n: view.kind === "run" ? view.run.total : 0 })}
          </p>
        )}
        {left && left.total > 0 && <LeftList list={left} />}
      </div>
    </ResponsiveDialog>
  )
}

/** The bookings that could not be placed: they stay booked. Read only. */
function LeftList({ list }: { list: ApiAffected }) {
  const t = useTranslations("common.affectedBookings")
  const { b, dates } = useDoctorText()
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium tabular-nums">{t("leftTitle", { n: list.total })}</p>
      <p className="text-xs text-muted-foreground">{t("leftText")}</p>
      {list.truncated && <p className="text-xs text-muted-foreground tabular-nums">{t("truncated", { shown: list.shown, total: list.total })}</p>}
      <ul className="flex max-h-80 flex-col divide-y overflow-y-auto rounded-[10px] border bg-card">
        {list.items.map((x) => (
          <li key={x.id} className="flex flex-col gap-0.5 p-3">
            <span className="text-sm font-medium">{x.patient ? b({ en: x.patient.name_en, ar: x.patient.name_ar }) : t("patientHidden")}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {ltr([`${dates.weekdayShort(x.date)} ${dates.dayMonth(x.date)} · ${x.start}`, x.service ? b({ en: x.service.name_en, ar: x.service.name_ar }) : ""].filter(Boolean).join(" · "))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
