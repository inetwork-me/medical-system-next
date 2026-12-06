"use client"

import * as React from "react"

import {
  ApiError,
  checkPatientDuplicates,
  createPatient,
  getPatientLists,
  onSessionEnded,
  type ApiPatientLists,
  type ApiPatientMatch,
  type NewPatientInput,
} from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import type { Bi } from "@/lib/mock/bi"
import { ageFrom, type AnyKey, type ErrorKey, type FullForm, type OptionKey } from "../edit/form"

/**
 * Register a patient (PAT-02) on the real session: the form lists, the duplicate check and the save. The sample build (`mock`
 * mode) keeps the sample lists and the session store, so this file only serves `api` mode. The draft is never sent: it stays in
 * the browser session (D81).
 */

type Opt = { value: string; label: Bi }
export type PatientLists = {
  status: "loading" | "ready" | "failed"
  options: Partial<Record<OptionKey, Opt[]>>
  total: number
  reload: () => void
}

const bi = (en: string, ar: string): Bi => ({ en, ar })
const opts = (l: { key: string; name_en: string; name_ar: string }[]): Opt[] => l.map((x) => ({ value: x.key, label: bi(x.name_en, x.name_ar) }))

const toOptions = (a: ApiPatientLists): PatientLists["options"] => ({
  nationality: opts(a.nationalities),
  city: opts(a.cities),
  insurer: opts(a.insurers),
  insuranceClass: opts(a.insurance_classes),
})

type Snap = { status: PatientLists["status"]; lists: ApiPatientLists | null }
let snap: Snap = { status: "loading", lists: null }
let inflight: Promise<void> | null = null
const watchers = new Set<() => void>()

const publish = (next: Snap) => {
  snap = next
  for (const w of watchers) w()
}

/** One request per session: the answer is kept until the session ends (the next one may be another branch or tenant). */
function load(force = false) {
  if (inflight) return inflight
  if (!force && snap.lists) return Promise.resolve()
  if (snap.status !== "loading") publish({ status: "loading", lists: null })
  inflight = getPatientLists()
    .then(
      (res) => publish({ status: "ready", lists: res.data }),
      () => publish({ status: "failed", lists: null })
    )
    .finally(() => {
      inflight = null
    })
  return inflight
}

const subscribe = (l: () => void) => {
  watchers.add(l)
  return () => {
    watchers.delete(l)
  }
}

/** The lists of the form on the real session; `undefined` in the sample build (the form then uses its sample lists). */
export function usePatientLists(): PatientLists | undefined {
  const live = useAuthMode() === "api"
  const s = React.useSyncExternalStore(subscribe, () => snap, () => snap)
  React.useEffect(() => {
    if (!live) return
    void load()
    return onSessionEnded(() => publish({ status: "loading", lists: null }))
  }, [live])
  const reload = React.useCallback(() => void load(true), [])
  return React.useMemo(() => (live ? { status: s.status, options: s.lists ? toOptions(s.lists) : {}, total: s.lists?.patients_total ?? 0, reload } : undefined), [live, s, reload])
}

/** A matching file as the duplicate card shows it. */
export type Match = ApiPatientMatch

/** The files that match; a failed check answers none (the server checks again when the patient is saved). */
export async function findMatches(q: { nationalId?: string; mobile?: string; birthDate?: string }, signal?: AbortSignal): Promise<Match[]> {
  try {
    return (await checkPatientDuplicates(q, signal)).data
  } catch {
    return []
  }
}

export type SaveResult =
  | { ok: true; id: number; mrn: string }
  | { ok: false; kind: "duplicate"; matches: Match[] }
  | { ok: false; kind: "fields"; fields: Partial<Record<AnyKey, ErrorKey>>; card: boolean; other: boolean }
  | { ok: false; kind: "forbidden" | "failed" }

/** API field -> form field. */
const FIELD: Record<string, AnyKey> = {
  name_en: "nameEn",
  name_ar: "nameAr",
  gender: "gender",
  birth_date: "birthDate",
  nationality: "nationality",
  classification: "classification",
  id_type: "idType",
  id_number: "idNumber",
  mobile: "mobile",
  whatsapp: "whatsapp",
  email: "email",
  language: "language",
  city: "city",
  district: "district",
  street: "street",
  postal_code: "postal",
  insurance: "insurer",
  "insurance.insurer": "insurer",
  "insurance.class": "insuranceClass",
  "insurance.policy_no": "policy",
  "insurance.expiry": "expiry",
  blood_type: "bloodType",
  "emergency.mobile": "emergencyMobile",
  "guardian.name": "guardianName",
  "guardian.relation": "guardianRelation",
  "guardian.mobile": "guardianMobile",
  "guardian.id_number": "guardianId",
  consent: "consent",
}

/** The error text each field shows after the server refuses it. */
const PROBLEM: Partial<Record<AnyKey, ErrorKey>> = {
  nameAr: "nameArabic",
  mobile: "mobile",
  whatsapp: "mobile",
  guardianMobile: "mobile",
  emergencyMobile: "mobile",
  email: "email",
  postal: "postal",
  consent: "consent",
  idNumber: "idRequired",
}

/** The body of the save. The branch and the file number are the server's: never sent. */
export function toInput(f: FullForm, overridden: boolean): NewPatientInput {
  const age = ageFrom(f.birthDate)
  const insured = f.payment === "insurance"
  const text = (v: string) => v.trim() || undefined
  return {
    name_en: f.nameEn.trim(),
    name_ar: f.nameAr.trim(),
    gender: f.gender === "female" ? "female" : "male",
    birth_date: f.birthDate,
    birth_hijri: text(f.birthHijri),
    birth_estimated: f.birthEstimated,
    nationality: f.nationality,
    classification: f.classification,
    id_type: f.idType,
    id_number: f.idNumber.replace(/\s/g, ""),
    mobile: f.mobile.trim(),
    whatsapp: f.sameWhatsapp ? undefined : text(f.whatsapp),
    email: text(f.email),
    language: f.language,
    city: f.city,
    district: f.district.trim(),
    street: f.street.trim(),
    postal_code: text(f.postal),
    sms_opt_in: f.smsReminders,
    whatsapp_opt_in: f.whatsappMessages,
    welcome_sms: f.welcomeSms,
    payment_type: insured ? "insurance" : "self_pay",
    insurance: insured ? { insurer: f.insurer, class: f.insuranceClass, policy_no: f.policy.trim(), expiry: f.expiry } : undefined,
    blood_type: f.bloodType && f.bloodType !== "unknown" ? f.bloodType.replace("−", "-") : undefined,
    no_known_allergies: f.noAllergies,
    allergies: f.noAllergies ? [] : f.allergies,
    emergency: f.emergencyName.trim() || f.emergencyMobile.trim() ? { name: text(f.emergencyName), mobile: text(f.emergencyMobile) } : undefined,
    guardian:
      age !== null && age < 18
        ? { name: f.guardianName.trim(), relation: f.guardianRelation, mobile: f.guardianMobile.trim(), id_number: text(f.guardianId) }
        : undefined,
    consent: f.consent,
    duplicate_overridden: overridden,
  }
}

/** Save the patient. A matching file is handed back for the duplicate card; a 422 maps to the fields it names. */
export async function savePatient(f: FullForm, card: File | null, overridden: boolean): Promise<SaveResult> {
  try {
    const res = await createPatient(toInput(f, overridden), f.payment === "insurance" ? card : null)
    return { ok: true, id: res.data.id, mrn: res.data.mrn }
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.code === "duplicate_found") return { ok: false, kind: "duplicate", matches: e.matches ?? [] }
      if (e.status === 403) return { ok: false, kind: "forbidden" }
      if (e.status === 422 && e.fieldErrors) {
        const fields: Partial<Record<AnyKey, ErrorKey>> = {}
        let card = false
        let other = false
        for (const key of Object.keys(e.fieldErrors)) {
          const field = FIELD[key] ?? FIELD[key.split(".")[0]]
          if (field) fields[field] = PROBLEM[field] ?? "required"
          else if (key === "insurance_card") card = true
          else other = true
        }
        if (fields.idNumber) fields.idNumber = f.idType === "iqama" ? "iqama" : f.idType === "passport" ? "passport" : "nationalId"
        if (Object.keys(fields).length || card || other) return { ok: false, kind: "fields", fields, card, other }
      }
    }
    return { ok: false, kind: "failed" }
  }
}
