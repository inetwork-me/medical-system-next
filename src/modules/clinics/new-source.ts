"use client"

import * as React from "react"

import { ApiError, createClinic, getClinicFormLists, onSessionEnded, saveClinicSettings, type ApiClinicFormLists, type ApiClinicPage, type ClinicSettingsInput } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { nabdiFromApi, type NabdiSpecialty } from "@/lib/data/nabdi-specialties"
import type { Bi } from "@/lib/mock/bi"

/**
 * New clinic (CLN-02) on the real session: the lists of the form and the save. The sample build (`mock` mode) keeps the sample
 * lists and the session store, so this file only serves `api` mode.
 */

/** The lists of the form as the select boxes use them. Branch and doctor values are ids. */
export type ClinicFormLists = {
  status: "loading" | "ready" | "failed"
  /** The Nabdi catalogue (CLN-12); the form keeps the code. */
  specialties: NabdiSpecialty[]
  /** The branches the person reaches, the session branch first. */
  branches: { value: string; label: Bi }[]
  /** The session branch. */
  branch: string
  /** The doctors of the branch asked for, by default the session branch. */
  doctors: { value: string; label: Bi; initials: string }[]
  reload: () => void
}

const bi = (en: string, ar: string): Bi => ({ en, ar })

const doctorsOf = (a: ApiClinicFormLists): ClinicFormLists["doctors"] => a.doctors.map((d) => ({ value: String(d.id), label: bi(d.name_en, d.name_ar), initials: d.initials }))

const toLists = (a: ApiClinicFormLists): Omit<ClinicFormLists, "status" | "reload"> => ({
  specialties: nabdiFromApi(a.specialties),
  branches: a.branches.map((b) => ({ value: String(b.id), label: bi(b.name_en, b.name_ar) })),
  branch: String(a.branch_id),
  doctors: doctorsOf(a),
})

type Doctors = { status: ClinicFormLists["status"]; doctors: ClinicFormLists["doctors"] }
/** `others`: the doctors of the other branches picked on the form, by branch id. */
type Snap = { status: ClinicFormLists["status"]; lists: Omit<ClinicFormLists, "status" | "reload"> | null; others: Record<string, Doctors> }

const EMPTY = { specialties: [], branches: [], branch: "", doctors: [] }
const START: Snap = { status: "loading", lists: null, others: {} }
let snap: Snap = START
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
  if (snap.status !== "loading") publish(START)
  inflight = getClinicFormLists()
    .then(
      (res) => publish({ status: "ready", lists: toLists(res.data), others: {} }),
      () => publish({ ...START, status: "failed" })
    )
    .finally(() => {
      inflight = null
    })
  return inflight
}

/** The doctors of another branch, asked for once per session. An answer that comes after the session ended is dropped. */
function loadDoctors(branch: string, force = false) {
  if (!force && snap.others[branch]) return
  const session = snap.lists
  const put = (d: Doctors) => {
    if (snap.lists === session) publish({ ...snap, others: { ...snap.others, [branch]: d } })
  }
  put({ status: "loading", doctors: [] })
  getClinicFormLists(branch).then(
    (res) => put({ status: "ready", doctors: doctorsOf(res.data) }),
    () => put({ status: "failed", doctors: [] })
  )
}

const subscribe = (l: () => void) => {
  watchers.add(l)
  return () => {
    watchers.delete(l)
  }
}

/**
 * The lists of the form on the real session; `undefined` in the sample build (the form then uses its sample lists). `picked` is the branch
 * whose doctors to list; empty is the session branch.
 */
export function useClinicFormLists(picked = ""): ClinicFormLists | undefined {
  const live = useAuthMode() === "api"
  const s = React.useSyncExternalStore(subscribe, () => snap, () => snap)
  React.useEffect(() => {
    if (!live) return
    void load()
    return onSessionEnded(() => publish(START))
  }, [live])
  const other = !!s.lists && !!picked && picked !== s.lists.branch
  React.useEffect(() => {
    if (live && other) loadDoctors(picked)
  }, [live, other, picked])
  const reload = React.useCallback(() => (other ? loadDoctors(picked, true) : void load(true)), [other, picked])
  return React.useMemo(() => {
    if (!live) return undefined
    const lists = { status: s.status, ...(s.lists ?? EMPTY), reload }
    return other ? { ...lists, ...(s.others[picked] ?? { status: "loading" as const, doctors: [] }) } : lists
  }, [live, s, other, picked, reload])
}

/** What a field can be wrong with after the save: the form shows its own text for each. */
export type FieldProblem = "taken" | "invalid"
export type SaveResult =
  | { ok: true; id: string }
  | { ok: false; kind: "fields"; fields: Partial<Record<"nameEn" | "nameAr" | "specialty" | "branch" | "head" | "ages" | "place" | "ext" | "whatsapp", FieldProblem>> }
  | { ok: false; kind: "failed" }

/** API field -> form field. */
const FIELD: Record<string, "nameEn" | "nameAr" | "specialty" | "branch" | "head" | "ages" | "place" | "ext" | "whatsapp"> = {
  name_en: "nameEn",
  name_ar: "nameAr",
  specialty_code: "specialty",
  branch_id: "branch",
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
export async function saveClinic(body: Parameters<typeof createClinic>[0]): Promise<SaveResult> {
  try {
    const res = await createClinic(body)
    return { ok: true, id: String(res.data.id) }
  } catch (e) {
    return fieldProblems(e) ?? { ok: false, kind: "failed" }
  }
}

/** Save the settings of a clinic (CLN-04). Same answers as a new clinic, and the clinic as the API has it now. */
export async function saveSettings(id: string, body: ClinicSettingsInput): Promise<{ ok: true; clinic: ApiClinicPage } | Exclude<SaveResult, { ok: true }>> {
  try {
    return { ok: true, clinic: (await saveClinicSettings(id, body)).data }
  } catch (e) {
    return fieldProblems(e) ?? { ok: false, kind: "failed" }
  }
}
