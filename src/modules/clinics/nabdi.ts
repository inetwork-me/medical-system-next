import type { Bi } from "@/lib/mock/bi"
import { syncNabdi, type NabdiTarget } from "@/lib/integrations/nabdi"
import { writeAudit } from "@/modules/settings/store"

/**
 * v13.6 · "Book through Nabdi" switched on a clinic or a doctor: publish / unpublish on Nabdi (lib/integrations/nabdi, a mock
 * until go-live) and write the audit row, e.g. "Turned on Nabdi booking for Pediatrics".
 */
export function nabdiSwitched(target: NabdiTarget, name: Bi, on: boolean) {
  void syncNabdi(target, on)
  writeAudit({
    what: on
      ? { en: `Turned on Nabdi booking for ${name.en}`, ar: `شغّل الحجز عن طريق نبضي لـ${name.ar}` }
      : { en: `Turned off Nabdi booking for ${name.en}`, ar: `قفّل الحجز عن طريق نبضي لـ${name.ar}` },
    where: target.kind === "clinic" ? "clinics" : "doctors",
  })
}
