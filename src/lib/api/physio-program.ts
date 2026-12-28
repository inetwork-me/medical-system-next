import { api } from "./client.ts"
import type { ApiPhysioArea } from "./physio-exercises.ts"
import type { ApiPhysioName } from "./physio-today.ts"

/** Physiotherapy > Plan of care > Prescriptions (PHY-09): shapes and calls of docs/api/physiotherapy-program.md in the API repo. */

export type ApiPhysioProgramStop = { code: "not_for_patient" | "too_early"; week: number | null }
export type ApiPhysioProgramLimits = { stops: ApiPhysioProgramStop[]; warnings: ("over_level" | "over_weight")[] }

/** An exercise with the dose for this patient. */
export type ApiPhysioProgramExercise = ApiPhysioName & {
  code: string
  area: ApiPhysioArea
  /** False: switched off in the library since. */
  active: boolean
  warn_pain: boolean
  pain_warning: string | null
  max_weight_kg: number | null
  sets: number
  reps: number
  rest_seconds: number | null
  weight_kg: number | null
  times_a_day: number
  limits: ApiPhysioProgramLimits
}
export type ApiPhysioProgramItem = ApiPhysioProgramExercise & { new_today: boolean; override_reason: string | null }

export type ApiPhysioAidKind = "brace" | "crutches" | "ice" | "sport" | "other"
export type ApiPhysioAid = { id: number; kind: ApiPhysioAidKind; text: string; until: string | null }
export type ApiPhysioAidInput = Omit<ApiPhysioAid, "id">

/** A prescription of Records that still runs; its number is for those who may open it. */
export type ApiPhysioPrescription = {
  no: string | null
  doctor: ApiPhysioName | null
  medicines: (ApiPhysioName & { dose: string; frequency: string; days: number; instructions: string | null })[]
}

export type ApiPhysioProgram = {
  /** 0 when there is no program yet. */
  version: number
  saved_at: string | null
  saved_by: string | null
  items: ApiPhysioProgramItem[]
  aids: ApiPhysioAid[]
  prescriptions: ApiPhysioPrescription[]
  reach: { mobile: boolean; email: boolean }
  can: { edit: boolean; override: boolean }
}

export type ApiPhysioProgramPick = ApiPhysioName & { code: string }
export type ApiPhysioProgramInput = {
  version: number
  items: { code: string; sets: number; reps: number; rest_seconds: number | null; weight_kg: number | null; times_a_day: number; override_reason: string | null }[]
  aids_added: ApiPhysioAidInput[]
  aids_ended: number[]
}
export type ApiPhysioHandOver = "either" | "guardian" | "patient"

const programPath = (no: string) => `/api/physiotherapy/plans/${encodeURIComponent(no)}/program`

export const getPhysioProgram = (no: string, signal?: AbortSignal) => api.get<{ data: ApiPhysioProgram }>(programPath(no), { signal })
/** The active exercises that match, at most 20, those of the area of the plan first. */
export const pickPhysioProgramExercises = (no: string, search: string, signal?: AbortSignal) =>
  api.get<{ data: ApiPhysioProgramPick[] }>(`${programPath(no)}/exercises`, { query: { search: search || undefined }, signal })
export const checkPhysioProgramExercise = (no: string, code: string) => api.post<{ data: ApiPhysioProgramExercise }>(`${programPath(no)}/check`, { code })
export const savePhysioProgram = (no: string, body: ApiPhysioProgramInput) => api.put<{ data: ApiPhysioProgram }>(programPath(no), body)
export const recordPhysioProgramPrint = (no: string, body: { version: number; copies: number; hand_over: ApiPhysioHandOver | null }) =>
  api.post<{ data: { printed: boolean } }>(`${programPath(no)}/printed`, body)
