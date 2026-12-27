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

/** Help article (HLP-02): shapes and calls of /api/help/articles (docs/api/help-article.md). */
export type ApiHelpReason = "mismatch" | "missing" | "hard" | "not_what"
export type ApiHelpAnswer = { helpful: boolean; reason: ApiHelpReason | null; comment: string | null }

export type ApiHelpArticle = {
  slug: string
  /** One answer a reader and version. */
  version: number
  topic: { key: string; icon: string; name_en: string; name_ar: string }
  title_en: string
  title_ar: string
  summary_en: string
  summary_ar: string
  minutes: number
  changed_on: string
  before: { en: string; ar: string }[]
  steps: { title_en: string; title_ar: string; text_en: string | null; text_ar: string | null }[]
  tip_en: string | null
  tip_ar: string | null
  /** A drawing of the front-end under step number `after`. */
  picture: { key: string; after: number; caption_en: string; caption_ar: string } | null
  /** The id of a guided flow. */
  flow: string | null
  related: ApiHelpArticleRow[]
  my_answer: ApiHelpAnswer | null
}

const article = (slug: string) => `/api/help/articles/${encodeURIComponent(slug)}`
export const getHelpArticle = (slug: string, signal?: AbortSignal) => api.get<{ data: ApiHelpArticle }>(article(slug), { signal })
export const readHelpArticle = (slug: string) => api.post<void>(`${article(slug)}/read`)
export const saveHelpAnswer = (slug: string, answer: { helpful: true } | { helpful: false; reason: ApiHelpReason; comment: string | null }) => api.put<{ data: ApiHelpAnswer }>(`${article(slug)}/feedback`, answer)
