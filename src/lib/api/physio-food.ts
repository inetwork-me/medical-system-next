import { api } from "./client.ts"

/** Physiotherapy > Food plans (PHY-02): shapes and calls of /api/physiotherapy/food-templates (docs/api/physiotherapy-food-plans.md in the API repo). Reference data, no patient. */
export type ApiPhysioFoodGoal = "weight" | "muscle" | "bone" | "diabetes" | "other"

export type ApiPhysioFoodTemplate = {
  code: string
  name_en: string
  name_ar: string
  goal: ApiPhysioFoodGoal
  kcal: number
  protein_g: number
  /** Patients of the session branch who have it in an active plan of care; 0 until food plans can be given (PHY-10). */
  patients: number
  has_meals: boolean
  active: boolean
}

export type ApiPhysioFoodTemplateList = {
  data: ApiPhysioFoodTemplate[]
  meta: {
    page: number
    per_page: number
    total: number
    last_page: number
    /** Over the whole list: neither the search nor the goal changes them. */
    counts: { templates: number; patients: number }
    /** The code the next template gets; null when no number is left. */
    next_code: string | null
    /** Active people of the branch with the Dietitian job; the names only when there is one. */
    dietitians: { count: number; name_en: string | null; name_ar: string | null }
  }
}

/** The server gives the code. */
export type ApiPhysioFoodTemplateInput = { name_en: string; name_ar: string; goal: ApiPhysioFoodGoal; kcal: number; protein_g: number; active: boolean }

export type ApiPhysioFoodTemplateQuery = { search: string; goal: ApiPhysioFoodGoal | null }

const query = (q: ApiPhysioFoodTemplateQuery) => ({ search: q.search.trim() || undefined, goal: q.goal ?? undefined })

export const listPhysioFoodTemplates = (q: ApiPhysioFoodTemplateQuery, page: number, signal?: AbortSignal) =>
  api.get<ApiPhysioFoodTemplateList>("/api/physiotherapy/food-templates", { query: { ...query(q), page: page > 1 ? page : undefined }, signal })

export const addPhysioFoodTemplate = (body: ApiPhysioFoodTemplateInput) => api.post<{ data: ApiPhysioFoodTemplate }>("/api/physiotherapy/food-templates", body)

export const setPhysioFoodTemplateActive = (code: string, active: boolean) => api.patch<{ data: ApiPhysioFoodTemplate }>(`/api/physiotherapy/food-templates/${encodeURIComponent(code)}`, { active })

export const exportPhysioFoodTemplates = (q: ApiPhysioFoodTemplateQuery, locale: "en" | "ar") => api.blob("/api/physiotherapy/food-templates/export", { query: { ...query(q), locale } })
