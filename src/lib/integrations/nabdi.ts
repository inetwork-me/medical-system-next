/**
 * Nabdi (نبضي) · outside medical booking website and system (v13.6).
 *
 * GO-LIVE: this is the only file that changes when Nabdi is connected. Until then every call is a mock that logs and
 * succeeds, so the "Book through Nabdi" switches on clinics and doctors work and save normally (no "coming soon" UI).
 * Swap the body of `adapter` for the real client (slots sync, incoming bookings, cancellations) and keep the interface.
 */
import { ACTIVE_BRANCH, BRANCHES, branchConfig } from "@/config/branches"
import { readSignedIn } from "@/lib/permissions"

/** Who is published on Nabdi: a whole clinic or one doctor. */
export type NabdiTarget = { kind: "clinic" | "doctor"; id: string }
/** A free slot as Nabdi lists it: ISO date + "HH:MM" start + length in minutes. */
export type NabdiSlot = { date: string; start: string; minutes: number }
/** A booking made on Nabdi; importing it creates an appointment with `bookedVia: "nabdi"`. */
export type NabdiBooking = { ref: string; target: NabdiTarget; slot: NabdiSlot; patient: { name: string; mobile: string; nationalId?: string } }
export type NabdiResult = { ok: true } | { ok: false; error: string }
/**
 * v15.2 · how a clinic is filed on Nabdi: its Nabdi specialty code and category slug (lib/data/nabdi-specialties), so the
 * go-live connection lists it under the right specialty. A clinic without a specialty ("Not on Nabdi") is never published.
 */
export type NabdiClinicListing = { id: string; name: { en: string; ar: string }; specialtyCode: string; categorySlug: string }

export interface NabdiAdapter {
  publishAvailability(target: NabdiTarget, slots: NabdiSlot[], listing?: NabdiClinicListing): Promise<NabdiResult>
  unpublish(target: NabdiTarget): Promise<NabdiResult>
  /** Subscribe to bookings made on Nabdi; returns the unsubscribe. */
  onBooking(cb: (b: NabdiBooking) => void): () => void
  /** Turn one Nabdi booking into an appointment (`bookedVia: "nabdi"`); returns the appointment id. */
  importBooking(payload: NabdiBooking): Promise<{ ok: true; appointmentId: string } | { ok: false; error: string }>
  cancelBooking(ref: string): Promise<NabdiResult>
}

const log = (...args: unknown[]) => {
  if (process.env.NODE_ENV !== "production") console.info("[nabdi · mock]", ...args)
}
const listeners = new Set<(b: NabdiBooking) => void>()

/** Mock until go-live: logs and returns success. */
export const nabdi: NabdiAdapter = {
  async publishAvailability(target, slots, listing) {
    log("publish", target, `${slots.length} slots`, listing ? `${listing.specialtyCode} · ${listing.categorySlug}` : "")
    return { ok: true }
  },
  async unpublish(target) {
    log("unpublish", target)
    return { ok: true }
  },
  onBooking(cb) {
    listeners.add(cb)
    return () => listeners.delete(cb)
  },
  async importBooking(payload) {
    log("import", payload.ref)
    listeners.forEach((cb) => cb(payload))
    return { ok: true, appointmentId: `nabdi-${payload.ref}` }
  },
  async cancelBooking(ref) {
    log("cancel", ref)
    return { ok: true }
  },
}

/** Branch flag (config/branches · `integrations.nabdi`, on unless set to false): off hides every Nabdi switch, chip and badge. */
export const isNabdiEnabled = () => branchConfig().integrations?.nabdi !== false

/**
 * Where a Nabdi switch is drawn: where Nabdi is on, and on the real session too, where it stays visible and switched off
 * with "Third-party service, not connected yet" (D107). Chips, badges and report channels use `isNabdiEnabled` (off there).
 */
export const showNabdiSwitch = () => isNabdiEnabled() || readSignedIn()?.held !== undefined

/**
 * Where the specialty list of a clinic is named after Nabdi ("Nabdi specialty", "Not on Nabdi") instead of "Specialty" and "Other"
 * (CLN-12). The real session keeps Nabdi off because it is not connected yet, and that alone does not rename the list: there only
 * a build whose branch has Nabdi off uses the plain words.
 */
export const showNabdiCatalogue = () => (readSignedIn()?.held !== undefined ? BRANCHES[ACTIVE_BRANCH]?.integrations?.nabdi !== false : isNabdiEnabled())

/** A switch was turned on or off: publish (clinics with their Nabdi specialty listing) or unpublish on Nabdi. */
export function syncNabdi(target: NabdiTarget, on: boolean, listing?: NabdiClinicListing) {
  return on ? nabdi.publishAvailability(target, [], listing) : nabdi.unpublish(target)
}
