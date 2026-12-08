/**
 * Home care types (v16.0). Pure TS (no React, no JSON) so `rules.ts` and its tests can import them.
 * Times of day are minutes since midnight (`Clock`), e.g. 10:58 → 658; dates are ISO days.
 */
import type { LatLng } from "@/lib/integrations/gps"

export type Bi = { en: string; ar: string }
export type Clock = number

/** What an ambulance can carry. Oxygen has a level (%), the cold boxes a temperature (°C). */
export type ServiceKey = "ecg" | "defib" | "oxygen" | "ivPump" | "ventilator" | "nebuliser" | "labColdBox" | "vaccineColdBox" | "woundKit"
/**
 * What a visit needs on board. `coldBox` = either cold box; `nurse` = a nurse in the crew; `glucoseMeter` is standard kit on
 * every unit (always met). The rest are services by name.
 */
export type NeedKey = ServiceKey | "coldBox" | "nurse" | "glucoseMeter"

export type Service = { key: ServiceKey; level?: number; temp?: number; state?: "ready" | "restocked" | "inService" }

export type CrewRole = "paramedic" | "nurse" | "driver"
export type CrewMember = { name: Bi; initials: string; role: CrewRole; lead?: boolean; phone: string }

/** The unit's own state; "delayed" is derived (on the way and stopped for more than 3 min). */
export type UnitState = "onTheWay" | "atPatient" | "available" | "maintenance"
export type UnitStatus = UnitState | "delayed"

export type Ambulance = {
  id: string
  plate: string
  base: string
  state: UnitState
  crew: CrewMember[]
  services: Service[]
  /** Shift, minutes of the day. */
  shift: { from: Clock; to: Clock }
  /** Ordered visit ids for today (done ones stay at the top). */
  queue: string[]
  /** Parked position (base) — where it starts and where it is when GPS has nothing else. */
  home: LatLng
  /** Today's route for the mock GPS feed (polyline), and how fast it moves. */
  route?: LatLng[]
  speed?: number
  /** On the way and standing still since (Clock). */
  stoppedSince?: Clock
  /** Why it's stopped (traffic…) and where. */
  stopReason?: Bi
  stopNear?: Bi
  /** Last GPS fix age in seconds (design: "GPS live · 8 s ago"). */
  gpsAge?: number
  /** Maintenance: what, where, back at. */
  maintenance?: { what: Bi; where: Bi; backAt: Clock }
  /** Crew & equipment check. */
  checkedAt?: Clock
  checkedBy?: Bi
  shiftBase?: Bi
}

export type Priority = "urgent" | "high" | "routine"
export type Source = "nabdiApp" | "appointments" | "callCentre"
export type VisitStatus = "waiting" | "assigned" | "onTheWay" | "atPatient" | "done" | "cancelled"

export type HcPatient = {
  id: string
  mrn: string
  name: Bi
  /** First name + initial for the map pins ("Sara A."). */
  short: Bi
  ageYears: number
  /** For he / she in messages and alerts. */
  sex: "m" | "f"
  birthDate: string
  /** A child's guardian (everything goes to them). */
  guardian?: { name: Bi; relation: Bi; phone: string }
  phone?: string
  email?: string
  /** Shown in the table under the name ("diabetic"). */
  note?: Bi
  area: Bi
  address: Bi
  loc: LatLng
}

export type Visit = {
  id: string
  patientId: string
  service: Bi
  needs: NeedKey[]
  area: Bi
  /** The booked window, minutes of the day. */
  window: { from: Clock; to: Clock }
  /** Time on site, minutes. */
  duration: number
  priority: Priority
  source: Source
  status: VisitStatus
  date: string
  requestedAt: Clock
  /** Requested on an earlier day (booked ahead): not counted in "Requests today". */
  earlier?: boolean
  ambulanceId?: string
  etaAt?: Clock
  arrivedAt?: Clock
  doneAt?: Clock
  startedAt?: Clock
  /** When the ambulance left for this visit (the tracking link goes out then). */
  leftAt?: Clock
  cancelReason?: Bi
  /** Tracking link token, once one was sent. */
  token?: string
  /** The tracking link was opened (history). */
  opened?: boolean
}
