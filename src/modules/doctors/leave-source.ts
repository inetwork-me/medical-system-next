"use client"

import * as React from "react"

import {
  listAwayLeaves,
  listPendingLeaves,
  onSessionEnded,
  type ApiAwayRow,
  type ApiLeaveRequest,
} from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { weekOf } from "./leave-week"

/** The page asks for the first 100 waiting requests (the API maximum); the count in the heading is the API's total. */
const PENDING = 100

const useHolds = (names: string[]) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => names.some((n) => holdsPermission(n)),
    () => false
  )

/**
 * Add leave needs doctors create, or the doctor's own request permission (D94, for their own leave only); Decline and Review
 * need doctors approve (the API checks all of them too). `ownOnly` is true for a doctor who may request for themselves only.
 */
export function useLeaveRights(): { canRequest: boolean; canApprove: boolean; ownOnly: boolean } {
  const create = useHolds(["doctors.create", "doctors.create.own"])
  const own = useHolds(["doctors.leave.request.own"])
  const approve = useHolds(["doctors.approve", "doctors.approve.own"])
  return { canRequest: create || own, canApprove: approve, ownOnly: own && !create }
}

export type LeaveBoardSource = {
  today: string
  week: string[]
  pending: ApiLeaveRequest[]
  pendingTotal: number
  away: ApiAwayRow[]
  state: "loading" | "error" | "ready"
  /** Read both lists again. */
  reload: () => void
  /** Take a request off the list now (it was declined or approved), before the lists are read again. */
  drop: (id: number) => void
}

/** The two requests of the page: the waiting list and the week grid. */
export function useLeaveBoard(): LeaveBoardSource {
  const live = useAuthMode() === "api"
  const today = riyadhToday()
  const week = React.useMemo(() => weekOf(today), [today])
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<{ pending: ApiLeaveRequest[]; total: number; away: ApiAwayRow[] } | null>(null)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    const run = async () => {
      const [waiting, away] = await Promise.all([listPendingLeaves(PENDING, ctl.signal), listAwayLeaves(week[0], week[week.length - 1], ctl.signal)])
      setFailed(false)
      setData({ pending: waiting.data, total: waiting.meta.total, away: away.data })
    }
    run().catch((e) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(true)
    })
    const off = onSessionEnded(() => setData(null))
    return () => {
      ctl.abort()
      off()
    }
  }, [live, attempt, week])

  const reload = React.useCallback(() => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }, [])
  const drop = React.useCallback((id: number) => setData((d) => (d ? { ...d, pending: d.pending.filter((l) => l.id !== id), total: Math.max(0, d.total - (d.pending.some((l) => l.id === id) ? 1 : 0)) } : d)), [])

  return { today, week, pending: data?.pending ?? [], pendingTotal: data?.total ?? 0, away: data?.away ?? [], state: failed ? "error" : data ? "ready" : "loading", reload, drop }
}
