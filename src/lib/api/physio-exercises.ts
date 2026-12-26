import { api } from "./client.ts"

/** Physiotherapy > Exercise library (PHY-01): shapes and calls of /api/physiotherapy/exercises (docs/api/physiotherapy-exercises.md in the API repo). Reference data, no patient. */
export type ApiPhysioArea = "knee" | "back_neck" | "shoulder" | "balance" | "hip" | "ankle" | "neuro" | "pediatric" | "womens_health"
export type ApiPhysioAreaFilter = "knee" | "back_neck" | "shoulder" | "balance" | "other"
export type ApiPhysioEquipment = "mat" | "ankle_weight" | "band" | "ball"
export type ApiPhysioLevel = "easy" | "medium" | "hard"
export type ApiPhysioGroupKind = "adults" | "children" | "older"

export type ApiPhysioExercise = {
  code: string
  name_en: string
  name_ar: string
  area: ApiPhysioArea
  /** Empty is None. */
  equipment: ApiPhysioEquipment[]
  sets: number
  reps: number
  level: ApiPhysioLevel
  active: boolean
}

/** Over the whole library: neither the search nor the area changes them. */
export type ApiPhysioExerciseCounts = { exercises: number; areas: number; all_have_video: boolean }

export type ApiPhysioExerciseList = {
  data: ApiPhysioExercise[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiPhysioExerciseCounts }
}

/** The next free code of each area; null when no number is left. */
export type ApiPhysioExerciseOptions = { next_codes: Record<ApiPhysioArea, string | null> }

export type ApiPhysioExerciseInput = {
  name_en: string
  name_ar: string
  area: ApiPhysioArea
  level: ApiPhysioLevel
  code: string
  shown_as: "video" | "photos"
  equipment: ApiPhysioEquipment[]
  position: string | null
  muscle: string | null
  minutes: number | null
  warn_pain: boolean
  sets: number
  reps: number
  rest_seconds: number | null
  /** Only kept: nothing opens it. */
  video_url: string | null
  stage: string
  progression: string | null
  max_level: number
  groups: { kind: ApiPhysioGroupKind; sex: "male" | "female" | null; from_week: number; to_week: number | null }[]
  not_before_week: number | null
  max_weight_kg: number | null
  times_a_day: number
  pain_warning: string | null
  active: boolean
}

export type ApiPhysioExerciseSaved = { data: ApiPhysioExercise; meta: { counts: ApiPhysioExerciseCounts } }

export type ApiPhysioExerciseQuery = { search: string; area: ApiPhysioAreaFilter | null }

const query = (q: ApiPhysioExerciseQuery) => ({ search: q.search.trim() || undefined, area: q.area ?? undefined })

export const listPhysioExercises = (q: ApiPhysioExerciseQuery, page: number, signal?: AbortSignal) =>
  api.get<ApiPhysioExerciseList>("/api/physiotherapy/exercises", { query: { ...query(q), page: page > 1 ? page : undefined }, signal })

export const getPhysioExerciseOptions = (signal?: AbortSignal) => api.get<{ data: ApiPhysioExerciseOptions }>("/api/physiotherapy/exercises/options", { signal })

/** 422 with a `code` field error when the code is already used. */
export const addPhysioExercise = (body: ApiPhysioExerciseInput) => api.post<ApiPhysioExerciseSaved>("/api/physiotherapy/exercises", body)

export const setPhysioExerciseActive = (code: string, active: boolean) => api.patch<{ data: ApiPhysioExercise }>(`/api/physiotherapy/exercises/${encodeURIComponent(code)}`, { active })

export const exportPhysioExercises = (q: ApiPhysioExerciseQuery, locale: "en" | "ar") => api.blob("/api/physiotherapy/exercises/export", { query: { ...query(q), locale } })
