"use client"

import * as React from "react"

import { ApiError, getPatientEdit, updatePatient, type ApiPatientEdit, type ApiPatientMatch, type UpdatePatientInput } from "@/lib/api"
import { ageFrom, toIntl, type EditForm, type ErrorKey, type FieldKey, type ServerText } from "./form"

/**
 * Edit a patient file on the real session (PAT-04): GET /api/patients/{id}/edit fills the form, PUT /api/patients/{id} saves it
 * with the version that was read. The sample build keeps the session store and requests nothing.
 */
export type EditState = "loading" | "notfound" | "error" | "ready"

/** A patient id is a number on the real session; anything else is not a file. */
const isId = (key: string) => /^\d{1,12}$/.test(key)

export function usePatientEdit(id: string): { state: EditState; data: ApiPatientEdit | null; reload: () => void } {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ id: string; attempt: number; state: "ready" | "notfound" | "error"; data?: ApiPatientEdit } | null>(null)

  React.useEffect(() => {
    if (!isId(id)) return
    const ctl = new AbortController()
    getPatientEdit(id, ctl.signal).then(
      (res) => setGot({ id, attempt, state: "ready", data: res.data }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setGot({ id, attempt, state: e instanceof ApiError && e.status === 404 ? "notfound" : "error" })
      }
    )
    return () => ctl.abort()
  }, [id, attempt])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])

  if (!isId(id)) return { state: "notfound", data: null, reload }
  if (!got || got.id !== id || got.attempt !== attempt) return { state: "loading", data: null, reload }
  return { state: got.state, data: got.data ?? null, reload }
}

/** The saved values as the form holds them. Phone numbers show as "+966 5X XXX XXXX", the blood type with the typographic minus. */
export function toForm(a: ApiPatientEdit): EditForm {
  const sameWhatsapp = !a.whatsapp || a.whatsapp === a.mobile
  return {
    nameEn: a.name_en,
    nameAr: a.name_ar,
    gender: a.gender,
    birthDate: a.birth_date ?? "",
    birthHijri: a.birth_hijri ?? "",
    birthEstimated: a.birth_estimated,
    nationality: a.nationality ?? "",
    classification: a.classification,
    mobile: toIntl(a.mobile),
    whatsapp: toIntl(sameWhatsapp ? a.mobile : a.whatsapp),
    sameWhatsapp,
    email: a.email ?? "",
    language: a.language,
    smsReminders: a.sms_opt_in,
    whatsappMessages: a.whatsapp_opt_in,
    idType: a.id_type ?? "",
    idNumber: a.id_number ?? "",
    city: a.city ?? "",
    district: a.district ?? "",
    street: a.street ?? "",
    postal: a.postal_code ?? "",
    insurer: a.insurance?.insurer ?? "",
    insuranceClass: a.insurance?.class ?? "",
    policy: a.insurance?.policy_no ?? "",
    expiry: a.insurance?.expiry ?? "",
    selfPay: a.payment_type === "self_pay",
    guardianName: a.guardian?.name ?? "",
    guardianRelation: a.guardian?.relation ?? "",
    guardianMobile: a.guardian?.mobile ? toIntl(a.guardian.mobile) : "",
    guardianId: a.guardian?.id_number ?? "",
    bloodType: a.blood_type ? a.blood_type.replace("-", "−") : "",
    clinic: a.clinic ?? "",
    allergies: a.allergies,
    conditions: a.conditions,
    notes: a.notes ?? "",
  }
}

/** The body of the save. The branch, the file number and the registration details are the server's: never sent. */
export function toInput(f: EditForm, version: number, overridden: boolean): UpdatePatientInput {
  const age = ageFrom(f.birthDate)
  const text = (v: string) => v.trim() || undefined
  return {
    version,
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
    payment_type: f.selfPay ? "self_pay" : "insurance",
    insurance: f.selfPay ? undefined : { insurer: f.insurer, class: f.insuranceClass, policy_no: f.policy.trim(), expiry: f.expiry },
    guardian:
      age !== null && age < 18 ? { name: f.guardianName.trim(), relation: f.guardianRelation, mobile: f.guardianMobile.trim(), id_number: text(f.guardianId) } : undefined,
    blood_type: f.bloodType ? f.bloodType.replace("−", "-") : undefined,
    clinic: text(f.clinic),
    allergies: f.allergies,
    conditions: f.conditions,
    notes: text(f.notes),
    duplicate_overridden: overridden,
  }
}

export type SaveResult =
  | { ok: true }
  | { ok: false; kind: "stale" | "forbidden" | "notfound" | "failed" }
  | { ok: false; kind: "duplicate"; matches: ApiPatientMatch[] }
  | { ok: false; kind: "fields"; fields: Partial<Record<FieldKey, ErrorKey | ServerText>>; other: string[] }

/** API field -> form field. */
const FIELD: Record<string, FieldKey> = {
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
  clinic: "clinic",
  allergies: "allergies",
  conditions: "conditions",
  notes: "notes",
  "guardian.name": "guardianName",
  "guardian.relation": "guardianRelation",
  "guardian.mobile": "guardianMobile",
  "guardian.id_number": "guardianId",
}

/** The error text each field shows after the server refuses it. */
const PROBLEM: Partial<Record<FieldKey, ErrorKey>> = {
  nameAr: "nameArabic",
  mobile: "mobile",
  whatsapp: "mobile",
  guardianMobile: "mobile",
  email: "email",
  postal: "postal",
  birthDate: "birthFuture",
}

/** Save the form. A stale file, a match and a 422 each come back as their own kind; nothing else leaks the API's words. */
export async function savePatientEdit(id: string, f: EditForm, version: number, overridden: boolean): Promise<SaveResult> {
  try {
    await updatePatient(id, toInput(f, version, overridden))
    return { ok: true }
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.status === 409 && e.code === "stale_file") return { ok: false, kind: "stale" }
      if (e.code === "duplicate_found") return { ok: false, kind: "duplicate", matches: e.matches ?? [] }
      if (e.status === 403) return { ok: false, kind: "forbidden" }
      if (e.status === 404) return { ok: false, kind: "notfound" }
      if (e.status === 422 && e.fieldErrors) {
        const fields: Partial<Record<FieldKey, ErrorKey | ServerText>> = {}
        const other: string[] = []
        for (const [key, messages] of Object.entries(e.fieldErrors)) {
          const said = (messages ?? []).find((m) => typeof m === "string" && m.trim()) ?? ""
          const field = FIELD[key] ?? FIELD[key.split(".")[0]]
          if (!field) {
            if (said) other.push(said)
            continue
          }
          // The fixed text fits when the rule is the one it was written for; any other rule shows the server's own words.
          if (/required|must be present/i.test(said) || !said) fields[field] = "required"
          else if (field === "idNumber") fields[field] = f.idType === "iqama" ? "iqama" : f.idType === "passport" ? "passport" : "nationalId"
          else fields[field] = !/greater than|at most|characters/i.test(said) && PROBLEM[field] ? PROBLEM[field] : { text: said }
        }
        if (Object.keys(fields).length || other.length) return { ok: false, kind: "fields", fields, other }
      }
    }
    return { ok: false, kind: "failed" }
  }
}
