/**
 * Glue between the data and the rules (pure TS): a unit's stops from its queue, its plan for today, and the unit
 * suggestions for a request. Screens call these with the store's visits and the live GPS positions.
 */
import type { LatLng } from "@/lib/integrations/gps"
import { patientOf } from "./data"
import { delayedEta, driveMin, isDelayed, schedule, suggestUnits, type Stop, type UnitCtx } from "./rules"
import type { Ambulance, Clock, Visit } from "./types"

export function stopOf(v: Visit): Stop {
  return { id: v.id, loc: patientOf(v.patientId)!.loc, window: v.window, duration: v.duration, status: v.status, etaAt: v.etaAt, startedAt: v.startedAt, arrivedAt: v.arrivedAt }
}

/** The unit's visits in queue order (done ones included). */
export const queueOf = (u: Ambulance, visits: Visit[], order?: string[]) =>
  (order ?? u.queue).map((id) => visits.find((v) => v.id === id)).filter((v): v is Visit => !!v && v.status !== "cancelled")

/** Where the unit is: the GPS fix, else the last stop it's at, else its base. */
export function unitPos(u: Ambulance, visits: Visit[], fix?: LatLng | null): LatLng {
  if (fix) return fix
  const at = queueOf(u, visits).find((v) => v.status === "atPatient")
  if (at) return patientOf(at.patientId)!.loc
  return u.route?.[0] ?? u.home
}

export function planOf(u: Ambulance, visits: Visit[], now: Clock, pos: LatLng, order?: string[]) {
  return schedule(queueOf(u, visits, order).map(stopOf), { now, pos, shiftEnd: u.shift.to })
}

export function unitCtx(u: Ambulance, visits: Visit[], now: Clock, pos: LatLng): UnitCtx {
  return { unit: u, stops: queueOf(u, visits).map(stopOf), pos, status: isDelayed(u, now) ? "delayed" : u.state }
}

export function suggestFor(v: Pick<Visit, "needs" | "window" | "duration" | "patientId">, units: Ambulance[], visits: Visit[], now: Clock, posOf: (u: Ambulance) => LatLng) {
  return suggestUnits(
    { needs: v.needs, loc: patientOf(v.patientId)!.loc, window: v.window, duration: v.duration },
    units.map((u) => unitCtx(u, visits, now, posOf(u))),
    now
  )
}

/**
 * The ETA to show for a unit's current stop right now. On the way with a live GPS fix, it's worked out again on every fix:
 * now + the drive from where the unit is to the door. Once the unit is Delayed (stopped more than 3 min on the way), the
 * stored ETA moves by the minutes stopped, never earlier than driving there from where it is. Without GPS, the stored ETA.
 */
export function etaNow(u: Ambulance, v: Visit, now: Clock, pos: LatLng, gpsLive = false): Clock | undefined {
  if (v.status === "atPatient") return v.arrivedAt
  if (v.etaAt === undefined) return undefined
  const drive = () => driveMin(pos, patientOf(v.patientId)!.loc)
  if (v.status === "onTheWay" && isDelayed(u, now)) return delayedEta(v.etaAt, Math.floor(now - (u.stoppedSince ?? now)), Math.floor(now), drive())
  if (v.status === "onTheWay" && gpsLive) return Math.round(now) + drive()
  return v.etaAt
}
/** The visit the unit is busy with (on the way to, or at). */
export const currentOf = (u: Ambulance, visits: Visit[]) => queueOf(u, visits).find((v) => v.status === "onTheWay" || v.status === "atPatient")
/** The next open visit after the current one. */
export const nextOf = (u: Ambulance, visits: Visit[]) => queueOf(u, visits).find((v) => v.status === "assigned" || v.status === "waiting")
