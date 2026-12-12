"use client"

import * as React from "react"

import type { Bi } from "@/lib/mock/bi"
import { useAuthMode } from "@/components/shell/session"
import type { Patient } from "../data"
import { applyForm } from "../edit/apply"
import { ageFrom, initialForm, toLocal, type EditForm } from "../edit/form"
import { patientRecord } from "../profile/record"
import { useText } from "../profile/use-patient"
import { usePatientsStore } from "../store"
import { LiveMerge } from "./live"
import { EmptyPair, MergeView, type Commit, type Facts, type Side } from "./merge-view"

/**
 * Patients · Merge patients. On the real session the page reads the API (live.tsx); in the sample build it keeps the session store.
 * ?a = main file (kept), ?b = file closed into it.
 */
export function MergePatients({ a, b }: { a?: string; b?: string }) {
  return useAuthMode() === "api" ? <LiveMerge a={a} b={b} /> : <MockMerge a={a} b={b} />
}

/** The design's closed sample file (MRN 004520) — values that differ from the generated record. */
function sampleOverrides(locale: string): Partial<EditForm> {
  const L = (v: Bi) => (locale === "ar" ? v.ar : v.en)
  return {
    birthDate: "2011-03-12",
    idNumber: "1102 334 551",
    city: "riyadh",
    district: L({ en: "Al Malqa", ar: "الملقا" }),
    street: L({ en: "Bldg 4", ar: "مبنى 4" }),
    insurer: "tawuniya",
    insuranceClass: "",
    policy: "TW-1180 2240",
    expiry: "2025-06-30",
    selfPay: false,
    guardianName: "",
    guardianRelation: "",
    guardianMobile: "",
    guardianId: "",
  }
}
const SAMPLE_COUNTS: Record<string, { invoices: number; files: number }> = { "004520": { invoices: 5, files: 3 } }

function useFacts(p: Patient | undefined): Facts | null {
  const { savedForm } = usePatientsStore()
  const { locale } = useText()
  return React.useMemo(() => {
    if (!p) return null
    const saved = savedForm(p.id)
    const base = patientRecord(p)
    const record = saved ? applyForm(base, saved) : base
    const form = saved ?? { ...initialForm(p, record, locale), ...(p.id === "004520" ? sampleOverrides(locale) : {}) }
    const counts = SAMPLE_COUNTS[p.id] ?? { invoices: record.invoices.filter((i) => i.status !== "void").length, files: record.files.length }
    const patient: Side = { id: p.id, mrn: p.mrn, name: p.name, age: p.age, visits: p.visits, tags: p.tags, banned: p.tags.includes("banned"), archived: false }
    return { patient, form, ...counts }
  }, [p, savedForm, locale])
}

function MockMerge({ a: aId, b: bId }: { a?: string; b?: string }) {
  const { get, merge } = usePatientsStore()
  const a = get(aId ?? "")
  const b = get(bId ?? "") ?? (a?.duplicateOf ? get(a.duplicateOf) : undefined)
  const keep = useFacts(a)
  const drop = useFacts(b)

  if (!keep || !drop || keep.patient.id === drop.patient.id) return <EmptyPair same={!!keep && !!drop} />

  const commit: Commit = async ({ merged, after, missing }) => {
    const tags = keep.patient.tags.filter((x) => x !== "duplicate" && (x !== "incomplete" || missing > 0))
    const fields: Partial<Patient> = {
      name: { en: merged.nameEn, ar: merged.nameAr },
      mobile: toLocal(merged.mobile),
      age: ageFrom(merged.birthDate) ?? keep.patient.age,
      visits: after.visits,
      tags,
      duplicateOf: undefined,
    }
    const undo = merge(keep.patient.id, drop.patient.id, fields, merged)
    return { undo: async () => (undo(), true) }
  }
  return <MergeView key={`${keep.patient.id}-${drop.patient.id}`} keep={keep} drop={drop} commit={commit} />
}
