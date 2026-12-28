import { api } from "./client.ts"
import type { ApiPhysioName } from "./physio-today.ts"

/** Physiotherapy > Plan of care > Food plan (PHY-10): shapes and calls of /api/physiotherapy/plans/{no}/food (docs/api/physiotherapy-food-plan.md in the API repo). */
export type ApiPhysioMealSlot = "breakfast" | "lunch" | "dinner" | "snack"
export type ApiPhysioMeal = { slot: ApiPhysioMealSlot; text: string; kcal: number; protein_g: number }
/** A meal, or the line of the snacks, whose text holds the name of an allergy of the file. */
export type ApiPhysioAllergyHit = { slot: ApiPhysioMealSlot; allergy: string }

/** The targets and rules, as typed. */
export type ApiPhysioFoodRules = {
  kcal: number
  protein_g: number
  water: string | null
  snacks: string | null
  cut_down: string | null
  check_in: string | null
  why: string | null
  target_weight_kg: number | null
}

export type ApiPhysioFoodVersion = ApiPhysioFoodRules & {
  version: number
  status: "draft" | "signed"
  template: (ApiPhysioName & { code: string }) | null
  /** False: a template as it is, nobody typed anything. */
  written: boolean
  meals: ApiPhysioMeal[]
  /** The meals added up; `off` is more than 10% from the target. */
  totals: { kcal: number; protein_g: number; kcal_off: boolean; protein_off: boolean }
  allergy_hits: ApiPhysioAllergyHit[]
  signed_by: ApiPhysioName | null
  signed_at: string | null
}

export type ApiPhysioFoodPlan = {
  /** The newest version; 0 when there is no food plan. */
  version: number
  /** Both when a change waits for the signature: the signed one counts until then. */
  draft: ApiPhysioFoodVersion | null
  signed: ApiPhysioFoodVersion | null
  /** Read from the patient's file at that moment. */
  file: { allergies: string[]; no_known_allergies: boolean; conditions: string[]; dietitian_only: ("under18" | "pregnant" | "diabetes" | "kidney")[] }
  /** The last 12 months in every branch, the oldest first. */
  weights: { date: string; kg: number }[]
  /** People with the Dietitian job in the session branch. */
  dietitians: number
  pin_required: boolean
  reach: { mobile: boolean; email: boolean }
  can: { start: boolean; write: boolean; sign: boolean; fill_template: boolean }
}

export type ApiPhysioFoodPick = ApiPhysioName & { code: string; kcal: number; protein_g: number; has_meals: boolean }
export type ApiPhysioFoodPlanInput = ApiPhysioFoodRules & { version: number; meals: ApiPhysioMeal[]; save_to_template: boolean }

const foodPath = (no: string) => `/api/physiotherapy/plans/${encodeURIComponent(no)}/food`

export const getPhysioFoodPlan = (no: string, signal?: AbortSignal) => api.get<{ data: ApiPhysioFoodPlan }>(foodPath(no), { signal })
/** The active templates that match, at most 20. */
export const pickPhysioFoodTemplates = (no: string, search: string, signal?: AbortSignal) =>
  api.get<{ data: ApiPhysioFoodPick[] }>(`${foodPath(no)}/templates`, { query: { search: search || undefined }, signal })
export const startPhysioFoodPlan = (no: string, body: { version: number; template: string }) => api.post<{ data: ApiPhysioFoodPlan }>(foodPath(no), body)
export const savePhysioFoodPlan = (no: string, body: ApiPhysioFoodPlanInput) => api.put<{ data: ApiPhysioFoodPlan }>(foodPath(no), body)
export const signPhysioFoodPlan = (no: string, body: { version: number; confirm_allergies: boolean; opened: ApiPhysioMealSlot[]; pin: string | null }) =>
  api.post<{ data: ApiPhysioFoodPlan }>(`${foodPath(no)}/sign`, body)
export const recordPhysioFoodPrint = (no: string, body: { version: number; copies: number; hand_over: "either" | "guardian" | "patient" | null }) =>
  api.post<{ data: { printed: boolean } }>(`${foodPath(no)}/printed`, body)
