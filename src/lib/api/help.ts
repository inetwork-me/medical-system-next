import { api } from "./client.ts"

/** Help topics (HLP-01): shapes and calls of /api/help/topics (docs/api/help-topics.md in the API repo). */
export type ApiHelpTopicRow = { key: string; icon: string; name_en: string; name_ar: string; articles: number }

export type ApiHelpArticleRow = { slug: string; title_en: string; title_ar: string; minutes: number }

export type ApiHelpTopic = ApiHelpTopicRow & {
  /** The newest change of its articles, "2027-01-04". */
  changed_on: string | null
  /** The names are null for the articles that have no section. */
  sections: { name_en: string | null; name_ar: string | null; articles: ApiHelpArticleRow[] }[]
}

export const listHelpTopics = (signal?: AbortSignal) => api.get<{ data: ApiHelpTopicRow[] }>("/api/help/topics", { signal })
export const getHelpTopic = (key: string, signal?: AbortSignal) => api.get<{ data: ApiHelpTopic }>(`/api/help/topics/${encodeURIComponent(key)}`, { signal })
