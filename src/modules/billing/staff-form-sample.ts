"use client"

import type { Bi } from "@/lib/mock/bi"
import { useClinics } from "@/modules/clinics/store"
import type { Contract, PartyCandidate } from "./data"
import { LAMA_PAPERS } from "./staff-data"
import { toNum, weeklyHours, type StaffFormLike } from "./staff-form"
import type { Employment, StaffTerms } from "./staff-terms"
import { templateById } from "./templates-store"

/* New contract · Staff in the sample build: the drawn employee, the sample templates' terms and the sample contract made from the form. */

/** "Filled from the template": the staff terms each employment template starts with. */
export function staffTemplateDefaults(template: string, locale = "en"): Partial<StaffFormLike> {
  const locum = !!templateById(template)?.locum
  return {
    autoRenew: true,
    noticeDays: 60,
    employment: locum ? "locum" : "full",
    probationDays: locum ? 0 : 90,
    workingHours: locale === "ar" ? "48 ساعة بالأسبوع" : "48 h a week",
    leaveDays: 30,
    gosi: true,
  }
}

/**
 * New contract · Staff as drawn: Dr. Lama Al-Saud (Pediatrics · Riyadh), 1 Dec 2026 – 30 Nov 2028, SAR 30,000 +
 * 7,500 + 3,000 + 1,500 on-call = 42,000, her offer letter and SCFHS licence; she signs first, then the center.
 * Applies when the form opens on the doctors' employment template.
 */
export function staffSample(template: string, lama: PartyCandidate | undefined): Partial<StaffFormLike> & { papers?: PartyCandidate["papers"]; signers?: string[] } {
  if (template !== "staff-doctors" || !lama) return {}
  return {
    partyId: lama.id,
    mobile: lama.mobile,
    clinic: lama.clinic ?? "peds",
    start: "2026-12-01",
    end: "2028-11-30",
    basic: "30,000",
    housing: "7,500",
    transport: "3,000",
    onCall: "1,500",
    papers: LAMA_PAPERS,
    signers: ["party", "center"],
  }
}

const EMPLOYMENT_DETAIL: Record<Employment, Bi> = {
  full: { en: "employment", ar: "عقد عمل" },
  part: { en: "part-time employment", ar: "دوام جزئي" },
  locum: { en: "locum", ar: "تعاقد مؤقت" },
}

/** The staff parts of a contract built from the form: detail line, party, department and terms. */
export function staffContractParts(f: StaffFormLike, p: PartyCandidate, department?: Bi): Pick<Contract, "kindDetail" | "party" | "department"> & { terms: StaffTerms } {
  const onCall = toNum(f.onCall)
  return {
    kindDetail: EMPLOYMENT_DETAIL[f.employment],
    party: { kind: "employee", initials: p.initials, name: p.name, short: p.short, female: p.female, role: p.role, nationalId: p.nationalId, licence: p.licence, ref: p.ref },
    department,
    terms: {
      employment: f.employment,
      jobTitle: p.role,
      clinic: f.clinic,
      workingHours: f.workingHours,
      gosi: f.gosi,
      reminderDays: f.autoRenew ? undefined : 90,
      basic: toNum(f.basic),
      housing: toNum(f.housing),
      transport: toNum(f.transport),
      allowances: onCall ? [{ label: { en: "on-call", ar: "مناوبات" }, amount: onCall }] : [],
      probationDays: f.probationDays,
      hoursPerWeek: weeklyHours(f.workingHours) || 48,
      leaveDays: f.leaveDays,
      payDay: 27,
    },
  }
}

/** "Pediatrics · Riyadh": the clinic's name and its branch city. */
const clinicLabel = (c: { name: Bi; branch: Bi }): Bi => ({
  en: `${c.name.en} · ${c.branch.en.replace(/ branch$/, "")}`,
  ar: `${c.name.ar} · ${c.branch.ar.replace(/^فرع /, "")}`,
})

/** The clinics to choose from, by key. */
export function useClinicChoices() {
  return useClinics().map((c) => ({ key: c.key, label: clinicLabel(c) }))
}

/** "Pediatrics · Riyadh" for the clinic key (the contract's department). */
export function useClinicName() {
  const clinics = useClinics()
  return (key: string): Bi | undefined => {
    const c = clinics.find((x) => x.key === key)
    return c ? clinicLabel(c) : undefined
  }
}
