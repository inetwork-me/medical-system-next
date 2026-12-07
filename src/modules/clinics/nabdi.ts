import type { Bi } from "@/lib/mock/bi"
import { syncNabdi, type NabdiTarget } from "@/lib/integrations/nabdi"
import { nabdiSpecialty } from "@/lib/data/nabdi-specialties"
import { writeAudit } from "@/modules/settings/store"

/**
 * v13.6 · "Book through Nabdi" switched on a clinic or a doctor: publish / unpublish on Nabdi (lib/integrations/nabdi, a mock
 * until go-live) and write the audit row, e.g. "Turned on Nabdi booking for Pediatrics".
 */
export function nabdiSwitched(target: NabdiTarget, name: Bi, on: boolean, specialtyCode?: string | null) {
  // v15.2: a clinic is filed on Nabdi under its specialty (code + category slug); "Not on Nabdi" is never published.
  const s = nabdiSpecialty(specialtyCode)
  if (target.kind === "clinic" && on && !s) return
  void syncNabdi(target, on, s ? { id: target.id, name, specialtyCode: s.code, categorySlug: s.categorySlug } : undefined)
  writeAudit({
    what: on
      ? { en: `Turned on Nabdi booking for ${name.en}`, ar: `شغّل الحجز عن طريق نبضي لـ${name.ar}` }
      : { en: `Turned off Nabdi booking for ${name.en}`, ar: `قفّل الحجز عن طريق نبضي لـ${name.ar}` },
    where: target.kind === "clinic" ? "clinics" : "doctors",
  })
}
