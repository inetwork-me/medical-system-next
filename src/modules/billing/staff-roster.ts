"use client"

import type { Bi } from "@/lib/mock/bi"
import { contactOf, staffRoleOf, type Doctor } from "@/modules/doctors/data"
import { getDoctors } from "@/modules/doctors/store"
import { PARTY_CANDIDATES, type BillDocument, type ContractKind, type PartyCandidate } from "./data"
import { LAMA_PAPERS } from "./staff-data"

/*
 * v13.4 · Choose the employee reads the shared staff roster (Doctors module: doctors, nurses and therapists since
 * v13.2), not a Billing-only list. The roster is shared data, so the picker still searches it by name, national ID or
 * SCFHS number when the Doctors module is hidden for the branch. HR's own record (national ID, the licence on the
 * employment file, the job title on the contract) sits on top where HR has one.
 */

const bi = (en: string, ar: string): Bi => ({ en, ar })

type HrRecord = { nationalId: string; licence: { no: string; validTo: string }; jobTitle?: Bi; mobile?: string; papers?: BillDocument[] }

/** HR files for the drawn employees (Choose the employee: Dr. Ahmed Zaki · Dr. Lama Al-Saud · Dr. Reem Al-Otaibi). */
const HR_RECORDS: Record<string, HrRecord> = {
  zaki: { nationalId: "2381920571", licence: { no: "19RM2210", validTo: "2027-02-28" }, jobTitle: bi("Consultant pediatrician", "استشاري أطفال"), mobile: "+966 50 812 0571" },
  saud: {
    nationalId: "1048213417",
    licence: { no: "22RM0417", validTo: "2028-06-30" },
    jobTitle: bi("Consultant pediatrician", "استشارية أطفال"),
    mobile: "+966 55 870 3417",
    papers: LAMA_PAPERS,
  },
  otaibi: { nationalId: "1052290934", licence: { no: "21RO0934", validTo: "2027-12-09" }, jobTitle: bi("Ophthalmologist", "طبيبة عيون"), mobile: "+966 55 300 0934" },
}
/** The drawn picker lists these first, in this order. */
const FIRST = Object.keys(HR_RECORDS)

/** A stable 10-digit national ID for roster people without an HR record yet. */
const idFor = (key: string) => `10${String([...key].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 99_999_989, 7)).padStart(8, "0")}`

function candidateOf(d: Doctor): PartyCandidate {
  const hr = HR_RECORDS[d.key]
  const scfhs = d.credentials.find((c) => c.type === "scfhs")
  const licence = hr?.licence ?? (scfhs ? { no: scfhs.number, validTo: scfhs.expires } : undefined)
  const nationalId = hr?.nationalId ?? idFor(d.key)
  const words = d.name.en.split(/\s+/)
  const wordsAr = d.name.ar.split(/\s+/)
  const dr = /^Dr\./.test(d.name.en)
  return {
    id: `emp-${d.key}`,
    kind: "employee",
    initials: d.initials,
    name: d.name,
    short: dr ? bi(words.slice(0, 2).join(" "), wordsAr.slice(0, 2).join(" ")) : bi(words[0], wordsAr[0]),
    female: d.female,
    role: hr?.jobTitle ?? d.title,
    nationalId,
    licence,
    mobile: hr?.mobile ?? contactOf(d).mobile,
    contactNationalId: nationalId,
    clinic: d.clinic,
    ref: d.key,
    papers:
      hr?.papers ??
      (licence
        ? [{ id: `${d.key}-scfhs`, kind: "licence", title: bi("SCFHS licence", "رخصة الهيئة"), file: `SCFHS-${licence.no}.pdf`, format: "PDF", validTo: licence.validTo, status: "valid", version: 1 }]
        : undefined),
  }
}

let cache: { list: Doctor[]; out: PartyCandidate[] } | null = null

/** Every active person on the roster as an employee the contract can be with (doctors, nurses, therapists). */
export function staffCandidates(): PartyCandidate[] {
  const list = getDoctors()
  if (cache?.list === list) return cache.out
  const rank = (k: string) => (FIRST.includes(k) ? FIRST.indexOf(k) : FIRST.length)
  const out = list
    .filter((d) => d.active && ["doctor", "nurse", "therapist"].includes(staffRoleOf(d)))
    .sort((a, b) => rank(a.key) - rank(b.key))
    .map(candidateOf)
  cache = { list, out }
  return out
}

/** The people or companies Choose party searches, per contract type. */
export const partyCandidates = (kind: ContractKind): PartyCandidate[] => (kind === "staff" ? staffCandidates() : PARTY_CANDIDATES[kind])
