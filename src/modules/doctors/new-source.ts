"use client"

import * as React from "react"

import { ApiError, createDoctor, getDoctorFormLists, onSessionEnded, type ApiDoctorFormLists, type NewDoctorInput } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import type { Bi } from "@/lib/mock/bi"
import type { ProfileForm } from "./profile-form"

/**
 * Add doctor (DOC-02) on the real session: the form lists and the save. The sample build (`mock` mode) keeps the sample lists
 * and the session store, so this file only serves `api` mode.
 */

/** The lists of the form as the select boxes use them. Values are ids (specialty, clinic) or keys (nationality, language). */
export type FormLists = {
  status: "loading" | "ready" | "failed"
  specialties: { value: string; label: Bi }[]
  nationalities: { value: string; label: Bi }[]
  languages: { key: string; name: Bi }[]
  clinics: { value: string; label: Bi; rooms: string[] | null }[]
  reload: () => void
}

const bi = (en: string, ar: string): Bi => ({ en, ar })

export const toLists = (a: ApiDoctorFormLists): Omit<FormLists, "status" | "reload"> => ({
  specialties: a.specialties.map((s) => ({ value: String(s.id), label: bi(s.name_en, s.name_ar) })),
  nationalities: a.nationalities.map((n) => ({ value: n.key, label: bi(n.name_en, n.name_ar) })),
  languages: a.languages.map((l) => ({ key: l.key, name: bi(l.name_en, l.name_ar) })),
  clinics: a.clinics.map((c) => ({ value: String(c.id), label: bi(c.name_en, c.name_ar), rooms: c.rooms })),
})

type Snap = { status: FormLists["status"]; lists: Omit<FormLists, "status" | "reload"> | null }

const EMPTY = { specialties: [], nationalities: [], languages: [], clinics: [] }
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
  inflight = getDoctorFormLists()
    .then(
      (res) => publish({ status: "ready", lists: toLists(res.data) }),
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
export function useDoctorFormLists(): FormLists | undefined {
  const live = useAuthMode() === "api"
  const s = React.useSyncExternalStore(subscribe, () => snap, () => snap)
  React.useEffect(() => {
    if (!live) return
    void load()
    return onSessionEnded(() => publish({ status: "loading", lists: null }))
  }, [live])
  const reload = React.useCallback(() => void load(true), [])
  return React.useMemo(() => (live ? { status: s.status, ...(s.lists ?? EMPTY), reload } : undefined), [live, s, reload])
}

/** What a field can be wrong with after the save: the form shows its own text for each. */
export type FieldProblem = "required" | "taken" | "invalid"
export type SaveResult =
  | { ok: true; id: string }
  | { ok: false; kind: "fields"; fields: Partial<Record<keyof ProfileForm, FieldProblem>> }
  | { ok: false; kind: "limit" | "failed" }

/** API field -> form field. */
const FIELD: Record<string, keyof ProfileForm> = {
  name_en: "nameEn",
  name_ar: "nameAr",
  gender: "gender",
  birth_date: "birthDate",
  nationality: "nationality",
  languages: "languages",
  specialty_id: "specialty",
  grade: "grade",
  scfhs: "scfhs",
  years_experience: "years",
  main_clinic_id: "clinic",
  room: "room",
  mobile: "mobile",
  work_email: "email",
  system_role: "role",
  ext: "ext",
}

/** The body of the save. The branch is the session's: it is never sent. */
export function toInput(f: ProfileForm): NewDoctorInput {
  const years = f.years.trim()
  return {
    name_en: f.nameEn.trim(),
    name_ar: f.nameAr.trim(),
    gender: f.gender === "female" ? "female" : "male",
    birth_date: f.birthDate,
    nationality: f.nationality || undefined,
    languages: f.languages,
    specialty_id: Number(f.specialty),
    grade: f.grade === "" ? "specialist" : f.grade,
    scfhs: f.scfhs.trim().toUpperCase(),
    years_experience: /^\d+$/.test(years) ? Number(years) : undefined,
    main_clinic_id: Number(f.clinic),
    room: f.room || undefined,
    accepts_online: f.online,
    accepts_new: f.acceptsNew,
    mobile: f.mobile.trim() || undefined,
    work_email: f.email.trim(),
    system_role: f.role,
    ext: f.ext || undefined,
    e_prescribing: f.ePrescribing,
  }
}

/** Save the doctor. A 422 maps to the fields it names; a full plan and any other failure are told apart. */
export async function saveDoctor(f: ProfileForm): Promise<SaveResult> {
  // Years of experience is whole years; a value that is not is stopped here, like the other field rules.
  if (f.years.trim() && !/^\d+$/.test(f.years.trim())) return { ok: false, kind: "fields", fields: { years: "invalid" } }
  try {
    const res = await createDoctor(toInput(f))
    return { ok: true, id: String(res.data.id) }
  } catch (e) {
    if (e instanceof ApiError && e.code === "user_limit_reached") return { ok: false, kind: "limit" }
    if (e instanceof ApiError && e.status === 422 && e.fieldErrors) {
      const fields: Partial<Record<keyof ProfileForm, FieldProblem>> = {}
      for (const key of Object.keys(e.fieldErrors)) {
        const field = FIELD[key.split(".")[0]]
        if (!field) continue
        // The form has already checked the formats, so a value the server refuses on these fields is one that is in use;
        // an empty email is the account address the doctor cannot be saved without.
        if (field === "email") fields.email = f.email.trim() ? "taken" : "required"
        else if (field === "scfhs" || field === "ext") fields[field] = "taken"
        else fields[field] = "invalid"
      }
      if (Object.keys(fields).length) return { ok: false, kind: "fields", fields }
    }
    return { ok: false, kind: "failed" }
  }
}
