import { api } from "./client.ts"

/** Help > What's new (HLP-03): shapes and calls of /api/help/releases and /api/help/roadmap (docs/api/help-whats-new.md in the API repo). */
export type ApiHelpChange = {
  id: number
  kind: "new" | "improved" | "changed" | "fixed"
  /** Null when every branch sees it. */
  module: string | null
  module_en: string
  module_ar: string
  title_en: string
  title_ar: string
  text_en: string
  text_ar: string
  /** "Show me": a page of the app or the id of a guided flow. */
  link: string | null
  flow: string | null
}
export type ApiHelpRelease = { version: string; released_on: string; latest: boolean; changes: ApiHelpChange[] }
export type ApiHelpReleases = { data: ApiHelpRelease[]; meta: { page: number; per_page: number; total: number } }
export type ApiHelpReleaseKind = "all" | "new" | "improved" | "fixed"
export type ApiHelpRoadmapItem = { stage: "planned" | "testing" | "exploring" | "later"; title_en: string; title_ar: string; text_en: string; text_ar: string }

export function listHelpReleases(q: { search: string; locale: string; kind: ApiHelpReleaseKind; page: number }, signal?: AbortSignal) {
  const p = new URLSearchParams({ kind: q.kind, page: String(q.page) })
  if (q.search) {
    p.set("search", q.search)
    p.set("locale", q.locale)
  }
  return api.get<ApiHelpReleases>(`/api/help/releases?${p}`, { signal })
}
export const getHelpRoadmap = (signal?: AbortSignal) => api.get<{ data: ApiHelpRoadmapItem[] }>("/api/help/roadmap", { signal })
