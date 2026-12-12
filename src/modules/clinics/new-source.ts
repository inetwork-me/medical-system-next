"use client"

import * as React from "react"

import { ApiError, createClinic, getClinicFormLists, onSessionEnded, saveClinicSettings, type ApiClinicFormLists, type ApiClinicPage, type NewClinicInput } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import type { Bi } from "@/lib/mock/bi"

/**
 * New clinic (CLN-02) on the real session: the lists of the form and the save. The sample build (`mock` mode) keeps the sample
 * lists and the session store, so this file only serves `api` mode.
 */

/** The lists of the form as the select boxes use them. Values are ids. */
export type ClinicFormLists = {
  status: "loading" | "ready" | "failed"
  specialties: { value: string; label: Bi }[]
  branches: { value: string; label: Bi }[]
  doctors: { value: string; label: Bi; initials: string }[]
  reload: () => void
}

const bi = (en: string, ar: string): Bi => ({ en, ar })

const toLists = (a: ApiClinicFormLists): Omit<ClinicFormLists, "status" | "reload"> => ({
  specialties: a.specialties.map((s) => ({ value: String(s.id), label: bi(s.name_en, s.name_ar) })),
  branches: a.branches.map((b) => ({ value: String(b.id), label: bi(b.name_en, b.name_ar) })),
  doctors: a.doctors.map((d) => ({ value: String(d.id), label: bi(d.name_en, d.name_ar), initials: d.initials })),
})

type Snap = { status: ClinicFormLists["status"]; lists: Omit<ClinicFormLists, "status" | "reload"> | null }

const EMPTY = { specialties: [], branches: [], doctors: [] }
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
  inflight = getClinicFormLists()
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
export function useClinicFormLists(): ClinicFormLists | undefined {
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
export type FieldProblem = "taken" | "invalid"
export type SaveResult =
  | { ok: true; id: string }
  | { ok: false; kind: "fields"; fields: Partial<Record<"nameEn" | "nameAr" | "specialty" | "head" | "ages" | "place" | "ext" | "whatsapp", FieldProblem>> }
  | { ok: false; kind: "failed" }

/** API field -> form field. */
const FIELD: Record<string, "nameEn" | "nameAr" | "specialty" | "head" | "ages" | "place" | "ext" | "whatsapp"> = {
  name_en: "nameEn",
  name_ar: "nameAr",
  specialty_id: "specialty",
  head_doctor_id: "head",
  ages_from: "ages",
  ages_to: "ages",
  floor: "place",
  wing: "place",
  ext: "ext",
  whatsapp: "whatsapp",
}

/** A 422 that names fields: the form fields with what is wrong with each (a name used twice is `taken`). */
function fieldProblems(e: unknown): Extract<SaveResult, { kind: "fields" }> | null {
  if (!(e instanceof ApiError && e.status === 422 && e.fieldErrors)) return null
  const fields: Extract<SaveResult, { kind: "fields" }>["fields"] = {}
  for (const key of Object.keys(e.fieldErrors)) {
    const field = FIELD[key.split(".")[0]]
    if (field) fields[field] = field === "nameEn" || field === "nameAr" ? "taken" : "invalid"
  }
  return Object.keys(fields).length ? { ok: false, kind: "fields", fields } : null
}

/** Save the clinic. A 422 maps to the fields it names (a name used twice in the branch is `taken`); any other failure is `failed`. */
export async function saveClinic(body: NewClinicInput): Promise<SaveResult> {
  try {
    const res = await createClinic(body)
    return { ok: true, id: String(res.data.id) }
  } catch (e) {
    return fieldProblems(e) ?? { ok: false, kind: "failed" }
  }
}

/** Save the settings of a clinic (CLN-04). Same answers as a new clinic, and the clinic as the API has it now. */
export async function saveSettings(id: string, body: NewClinicInput): Promise<{ ok: true; clinic: ApiClinicPage } | Exclude<SaveResult, { ok: true }>> {
  try {
    return { ok: true, clinic: (await saveClinicSettings(id, body)).data }
  } catch (e) {
    return fieldProblems(e) ?? { ok: false, kind: "failed" }
  }
}
