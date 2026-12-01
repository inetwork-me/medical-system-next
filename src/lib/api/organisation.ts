import { api } from "./client.ts"

/** Settings > General (SET-01): shapes and calls of /api/settings/organisation (docs/api/settings-general.md in the API repo). */
export type ApiOrganisationBranch = { id: number; key: string; name_en: string; name_ar: string; city: string | null }

export type ApiOrganisation = {
  name_en: string
  name_ar: string
  short_en: string
  short_ar: string
  cr: string
  vat: string
  moh: string
  /** `YYYY-MM-DD`, or empty when the page was never saved. */
  moh_expires: string
  cchi: string
  nphies: string
  phone: string
  email: string
  website: string
  main_branch_id: number | null
  /** A signed link to the logo file (same site), or null when there is none. */
  logo_url: string | null
  updated_at: string | null
  /** The branches that are Open, for the Main branch select. */
  branches: ApiOrganisationBranch[]
}

export type OrganisationAnswer = { data: ApiOrganisation }

export type OrganisationInput = Omit<ApiOrganisation, "logo_url" | "updated_at" | "branches">

export const getOrganisation = (signal?: AbortSignal) => api.get<OrganisationAnswer>("/api/settings/organisation", { signal })
export const putOrganisation = (body: OrganisationInput) => api.put<OrganisationAnswer>("/api/settings/organisation", body)

export function uploadOrganisationLogo(file: File) {
  const form = new FormData()
  form.append("logo", file)
  return api.post<OrganisationAnswer>("/api/settings/organisation/logo", form)
}
