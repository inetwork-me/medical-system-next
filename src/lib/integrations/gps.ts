/**
 * GPS adapter (v16.0 · Home care).
 *
 * Provider-agnostic: this is the ONLY file that changes when a real vehicle-tracking provider is connected. Every Home care
 * screen (Live map, the ambulance page, the public tracking page) goes through `subscribe()` and `eta()`. Today it's a mock
 * feed that moves each on-duty ambulance along the route the Home care module registers, one step every 10 s.
 *
 * When a provider is connected: open its stream (WebSocket / SSE / polling) in `subscribe()`, map each message to a
 * `GpsFix`, and use its routing API in `eta()`. Keep the shapes the same. No map SDK or API key lives here.
 */

export type LatLng = { lat: number; lng: number }
/** One position report. `speed` in km/h; `updatedAt` ISO. `null` = GPS off (maintenance, no signal). */
export type GpsFix = { lat: number; lng: number; speed: number; updatedAt: string } | null
export type GpsListener = (fix: GpsFix) => void

/** The mock feed ticks every 10 s ("GPS live · 10 s ago"). */
export const TICK_MS = 10_000
/** Average city driving speed used for ETAs (km/h) until a routing provider answers. */
export const CITY_KMH = 32

const EARTH_KM = 6371
const rad = (d: number) => (d * Math.PI) / 180

/** Straight-line distance in km (haversine). */
export function kmBetween(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Minutes to drive from → to: road distance ≈ 1.3 × straight line, at the city speed, rounded up (at least 1). */
export function driveMinutes(from: LatLng, to: LatLng, kmh = CITY_KMH): number {
  const km = kmBetween(from, to) * 1.3
  return Math.max(1, Math.ceil((km / kmh) * 60))
}

/** Arrival time (ISO, minute precision) when leaving `from` at `at` (default now) for `to`. */
export function eta(from: LatLng, to: LatLng, at: string | Date = new Date()): string {
  const start = typeof at === "string" ? new Date(at) : at
  const t = new Date(start.getTime() + driveMinutes(from, to) * 60_000)
  t.setSeconds(0, 0)
  return t.toISOString()
}

/* ------------------------------------------------------------------ mock feed */

type Route = { points: LatLng[]; i: number; speed: number; off: boolean; stoppedSince?: number }
const ROUTES = new Map<string, Route>()
const LISTENERS = new Map<string, Set<GpsListener>>()
let timer: ReturnType<typeof setInterval> | null = null

/**
 * Home care registers each ambulance's route for the mock (its polyline for today, or a single point when parked).
 * `off` = GPS off (maintenance). `speed` 0 = stopped (used to test the "Delayed" rule). Not part of the provider contract.
 */
export function registerRoute(ambulanceId: string, points: LatLng[], opts: { speed?: number; off?: boolean; start?: number } = {}) {
  ROUTES.set(ambulanceId, { points, i: Math.min(opts.start ?? 0, Math.max(0, points.length - 1)), speed: opts.speed ?? CITY_KMH, off: !!opts.off })
}

function fixOf(r: Route | undefined, now: number): GpsFix {
  if (!r || r.off || r.points.length === 0) return null
  const p = r.points[r.i]
  return { lat: p.lat, lng: p.lng, speed: r.speed, updatedAt: new Date(now).toISOString() }
}

/** Mock only: report a unit's fix to its followers now (after Home care changed its route, without waiting for the tick). */
export function emit(ambulanceId: string, now = Date.now()) {
  const fix = fixOf(ROUTES.get(ambulanceId), now)
  LISTENERS.get(ambulanceId)?.forEach((cb) => cb(fix))
}

/** The latest fix without subscribing (null when off or unknown). */
export function current(ambulanceId: string, now = Date.now()): GpsFix {
  return fixOf(ROUTES.get(ambulanceId), now)
}

/** Move every moving ambulance one point along its route (exported so tests can step the mock without timers). */
export function tick(now = Date.now()) {
  for (const [id, r] of ROUTES) {
    if (!r.off && r.speed > 0 && r.i < r.points.length - 1) r.i += 1
    const fix = fixOf(r, now)
    LISTENERS.get(id)?.forEach((cb) => cb(fix))
  }
}

/** Follow one ambulance: the callback gets a fix now and on every tick. Returns the unsubscribe function. */
export function subscribe(ambulanceId: string, cb: GpsListener): () => void {
  let set = LISTENERS.get(ambulanceId)
  if (!set) LISTENERS.set(ambulanceId, (set = new Set()))
  set.add(cb)
  cb(current(ambulanceId))
  if (!timer && typeof window !== "undefined") timer = setInterval(() => tick(), TICK_MS)
  return () => {
    set!.delete(cb)
    if (set!.size === 0) LISTENERS.delete(ambulanceId)
    if (LISTENERS.size === 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }
}
