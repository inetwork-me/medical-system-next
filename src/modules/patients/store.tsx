"use client"

import * as React from "react"

import type { Bi } from "@/lib/mock/bi"
import { TODAY, allPatients, type Patient, type Tag } from "./data"
import type { EditForm } from "./edit/form"
import type { ActivityItem, Medication, Note, PatientFile, Visit } from "./profile/record"

/**
 * Client-side changes made during this session (mock persistence): VIP toggles, bans, archives.
 * Lives in the Patients layout so the list, side sheet and patient page agree. Swap for API mutations later.
 */
/** Clinical / scheduling changes made from the patient page overlays (session only). */
export type PatientChanges = {
  notes: Note[]
  visits: Visit[]
  visitEdits: Record<string, Partial<Visit>>
  /** Keyed by the appointment's original date. */
  apptEdits: Record<string, { date?: string; time?: string; cancelled?: boolean }>
  meds: Medication[]
  files: PatientFile[]
  activity: ActivityItem[]
}
export const NO_CHANGES: PatientChanges = { notes: [], visits: [], visitEdits: {}, apptEdits: {}, meds: [], files: [], activity: [] }

/** A payment taken at the desk (Collect payment overlay). */
export type Collection = { invoice: string; amount: number; method: "mada" | "cash" | "card"; receipt: string; at: string }

type Override = { tags?: Tag[]; archived?: boolean; fields?: Partial<Patient>; form?: EditForm }

type Store = {
  patients: Patient[]
  setTags: (id: string, tags: Tag[]) => void
  archive: (id: string) => void
  /** Save from the Edit page: list fields (name, mobile, tags…) + the full form for the patient page. */
  save: (id: string, fields: Partial<Patient>, form: EditForm) => void
  /** Merge page: `drop` is closed into `keep` (fields + form for the kept file). Returns an undo function. */
  merge: (keep: string, drop: string, fields: Partial<Patient>, form: EditForm) => () => void
  /** Payments collected this session, per patient. */
  collections: (id: string) => Collection[]
  collect: (id: string, c: Omit<Collection, "receipt" | "at">) => Collection
  changes: (id: string) => PatientChanges
  change: (id: string, fn: (c: PatientChanges) => PatientChanges) => void
  /** Add-patient wizard: create a file (shown first in the list); returns its MRN. */
  add: (patient: Omit<Patient, "id" | "mrn">, form: EditForm) => string
  /** Last saved edit form for a patient (this session). */
  savedForm: (id: string) => EditForm | undefined
  get: (id: string) => Patient | undefined
  /** Bulk actions: what the given files look like now (tags, archived), to put back with `restore` (Undo). */
  snapshot: (ids: string[]) => Snapshot
  restore: (snap: Snapshot) => void
  /** One activity-log entry per patient (bulk actions log every patient they touch). */
  log: (ids: string[], text: Bi, kind?: "added" | "edited" | "flagged") => void
}

export type Snapshot = Record<string, Override | undefined>

/** The signed-in user, who the activity log names (session mock). */
const SESSION_USER: Bi = { en: "Dr. Khaled Mansour", ar: "د. خالد منصور" }
const nowTime = () => new Date().toTimeString().slice(0, 5)

const Ctx = React.createContext<Store | null>(null)
const NONE: Collection[] = []

export function PatientsStoreProvider({ children }: { children: React.ReactNode }) {
  const [overrides, setOverrides] = React.useState<Record<string, Override>>({})
  const [added, setAdded] = React.useState<Patient[]>([])
  const [paid, setPaid] = React.useState<Record<string, Collection[]>>({})
  const [edits, setEdits] = React.useState<Record<string, PatientChanges>>({})
  const base = React.useMemo(() => allPatients(), [])

  const patients = React.useMemo(
    () =>
      [...added, ...base]
        .filter((p) => !overrides[p.id]?.archived)
        .map((p) => {
          const o = overrides[p.id]
          if (!o) return p
          return { ...p, ...o.fields, ...(o.tags ? { tags: o.tags } : {}) }
        }),
    [base, added, overrides]
  )

  const store = React.useMemo<Store>(
    () => ({
      patients,
      setTags: (id, tags) => setOverrides((o) => ({ ...o, [id]: { ...o[id], tags } })),
      archive: (id) => setOverrides((o) => ({ ...o, [id]: { ...o[id], archived: true } })),
      save: (id, fields, form) =>
        setOverrides((o) => ({ ...o, [id]: { ...o[id], fields: { ...o[id]?.fields, ...fields }, form, ...(fields.tags ? { tags: fields.tags } : {}) } })),
      savedForm: (id) => overrides[id]?.form,
      merge: (keep, drop, fields, form) => {
        const snapshot = overrides
        setOverrides((o) => ({
          ...o,
          [keep]: { ...o[keep], fields: { ...o[keep]?.fields, ...fields }, form, ...(fields.tags ? { tags: fields.tags } : {}) },
          [drop]: { ...o[drop], archived: true },
        }))
        return () => setOverrides(snapshot)
      },
      collections: (id) => paid[id] ?? NONE,
      collect: (id, c) => {
        const done: Collection = { ...c, receipt: c.invoice.replace("INV", "RCP"), at: new Date().toISOString() }
        setPaid((p) => ({ ...p, [id]: [...(p[id] ?? []), done] }))
        return done
      },
      changes: (id) => edits[id] ?? NO_CHANGES,
      change: (id, fn) => setEdits((e) => ({ ...e, [id]: fn(e[id] ?? NO_CHANGES) })),
      add: (patient, form) => {
        // Next file number after the design's latest sample (MRN 004912 for the first new patient).
        const mrn = String(4912 + added.length).padStart(6, "0")
        setAdded((a) => [{ ...patient, id: mrn, mrn }, ...a])
        setOverrides((o) => ({ ...o, [mrn]: { form } }))
        return mrn
      },
      get: (id) => patients.find((p) => p.id === id),
      snapshot: (ids) => Object.fromEntries(ids.map((id) => [id, overrides[id]])),
      restore: (snap) =>
        setOverrides((o) => {
          const next = { ...o }
          for (const [id, v] of Object.entries(snap)) {
            if (v) next[id] = v
            else delete next[id]
          }
          return next
        }),
      log: (ids, text, kind = "edited") => {
        const item = { date: TODAY, time: nowTime(), initials: "KM", by: SESSION_USER, kind, text }
        setEdits((e) => {
          const next = { ...e }
          for (const id of ids) next[id] = { ...(next[id] ?? NO_CHANGES), activity: [item, ...(next[id] ?? NO_CHANGES).activity] }
          return next
        })
      },
    }),
    [patients, overrides, added.length, paid, edits]
  )

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function usePatientsStore() {
  const ctx = React.useContext(Ctx)
  if (!ctx) throw new Error("usePatientsStore outside PatientsStoreProvider")
  return ctx
}

/** Tag add/remove helper (keeps tag order stable). */
export const toggleTag = (tags: Tag[], tag: Tag, on: boolean): Tag[] =>
  on ? (tags.includes(tag) ? tags : [tag, ...tags]) : tags.filter((t) => t !== tag)
