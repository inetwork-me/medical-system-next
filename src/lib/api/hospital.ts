import { publicApi } from "./client.ts"

/**
 * The hospital's name and logo for the sign-in pages and the shell (D103, HIS-51): GET /api/public/hospital
 * (docs/api/public-hospital.md in the API repo). Public: no sign-in. The hospital is the web address the browser opened.
 */
export type ApiPublicHospital = {
  name_en: string
  name_ar: string
  short_en: string
  short_ar: string
  /** A signed link to the logo, or null when the hospital has none. */
  logo_url: string | null
}

export type PublicHospitalAnswer = { data: ApiPublicHospital }

export const getPublicHospital = (signal?: AbortSignal) => publicApi.get<PublicHospitalAnswer>("/api/public/hospital", { signal })
