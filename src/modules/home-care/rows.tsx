"use client"

import * as React from "react"

import { useRouter } from "@/i18n/navigation"
import type { GpsFix, LatLng } from "@/lib/integrations/gps"
import { toast } from "@/components/ds/toast"
import { patientOf } from "./data"
import { ambulanceHref } from "./href"
import { useLive } from "./live"
import { useNotify } from "./notify"
import { ltrRun } from "./parts"
import { currentOf, etaNow, nextOf, queueOf, unitPos } from "./plan"
import { alertsOf, roadKm, unitStatus } from "./rules"
import { readSends, useUnits, useVisits } from "./store"
import { useHc } from "./text"
import type { Ambulance, Clock, UnitStatus, Visit } from "./types"

export type UnitRow = {
  u: Ambulance
  status: UnitStatus
  fix: GpsFix | undefined
  pos: LatLng
  cur?: Visit
  next?: Visit
  eta?: Clock
  minLeft?: number
  kmLeft?: number
  /** 0–100: on the way = time elapsed since it left; at a patient = time on site of the visit length. */
  progress: number
  onSite?: number
  /** Minutes standing still on the way. */
  stopped?: number
  total: number
  done: number
}

/** Every unit with its live position, status, current visit and ETA (Live map, Ambulances, the ambulance page). */
export function useUnitRows() {
  const units = useUnits()
  const visits = useVisits()
  const live = useLive()
  const now = live.now
  return React.useMemo(() => {
    const rows = units.map((u0): UnitRow => {
      const fix = live.fixes[u0.id]
      // Stopped since: the seeded stop, else what the GPS feed reports (speed 0 in a row while on the way).
      const u = u0.state === "onTheWay" && u0.stoppedSince === undefined && live.stopped[u0.id] !== undefined ? { ...u0, stoppedSince: live.stopped[u0.id] } : u0
      const pos = unitPos(u, visits, fix ?? undefined)
      const q = queueOf(u, visits)
      const cur = currentOf(u, visits)
      const eta = cur ? etaNow(u, cur, now, pos, !!fix) : undefined
      const status = unitStatus(u, now)
      let progress = 0
      let onSite: number | undefined
      if (cur?.status === "onTheWay" && eta !== undefined && cur.leftAt !== undefined) progress = ((now - cur.leftAt) / Math.max(1, eta - cur.leftAt)) * 100
      if (cur?.status === "atPatient" && cur.startedAt !== undefined) {
        onSite = Math.floor(now - cur.startedAt)
        progress = (onSite / cur.duration) * 100
      }
      if (u.state === "available") progress = 100
      if (u.state === "maintenance") progress = 55
      return {
        u,
        status,
        fix,
        pos,
        cur,
        next: nextOf(u, visits),
        eta,
        minLeft: cur?.status === "onTheWay" && eta !== undefined ? Math.max(1, Math.ceil(eta - now)) : undefined,
        kmLeft: cur?.status === "onTheWay" ? roadKm(pos, patientOf(cur.patientId)!.loc) : undefined,
        progress,
        onSite,
        stopped: u.state === "onTheWay" && u.stoppedSince !== undefined ? Math.max(0, Math.floor(now - u.stoppedSince)) : undefined,
        total: q.length,
        done: q.filter((v) => v.status === "done").length,
      }
    })
    const ORDER: UnitStatus[] = ["onTheWay", "atPatient", "delayed", "available", "maintenance"]
    rows.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.u.id.localeCompare(b.u.id))
    const alerts = alertsOf(
      rows.map((r) => ({ unit: r.u, eta: r.eta, visitId: r.cur?.id })),
      now
    )
    return { rows, alerts, now, visits }
  }, [units, visits, live, now])
}

/**
 * The Delayed rule's auto-notify: when a unit on the way has been stopped for more than 3 min, the patient gets the new
 * time (once per visit) and the dispatcher sees "AMB-03 is running 4 min late". Mounted once, in the module frame.
 */
export function useDelayWatch() {
  const { rows, alerts, now } = useUnitRows()
  const notify = useNotify()
  const router = useRouter()
  const { t, first, time } = useHc()
  // Told this page load (the session's send log covers reloads and other tabs; this covers the render before it's saved).
  const told = React.useRef(new Set<string>())
  React.useEffect(() => {
    for (const a of alerts) {
      if (a.kind !== "delayed" || !a.visitId) continue
      const r = rows.find((x) => x.u.id === a.unitId)!
      const v = r.cur!
      // Once per visit: the patient gets the new time when the unit turns Delayed.
      if (told.current.has(v.id) || readSends().some((s) => s.visitId === v.id && s.kind === "delay")) continue
      told.current.add(v.id)
      const late = a.eta - (v.etaAt ?? a.eta)
      // By the patient's own channel (WhatsApp → SMS), plus the Nabdi app when they have it.
      const sent = notify(v, "delay", a.eta, { at: Math.floor(now) })
      toast.warning(<bdi>{t("delayed.title", { unit: ltrRun(a.unitId), n: late })}</bdi>, {
        description: <bdi>{t("delayed.text", { name: first(v), time: ltrRun(time(a.eta)), via: t(`via.${sent.channel}`) })}</bdi>,
        action: { label: t("callCrew"), onClick: () => router.push(ambulanceHref(a.unitId)) },
      })
    }
    // Only when the alerts change (a new delay or a new time).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alerts.map((a) => (a.kind === "delayed" ? a.unitId : "")).join()])
}
