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

/** The clinic's own guides (HLP-05): shapes and calls of /api/help/guides (docs/api/help-guides.md). A guide has one text, in one language. */
export type ApiHelpGuideFilter = "all" | "published" | "draft" | "review_due" | "archived"
export type ApiHelpGuideStatus = Exclude<ApiHelpGuideFilter, "all">
export type ApiHelpNamed = { id: number; name_en: string; name_ar: string | null }
export type ApiHelpPerson = { id: number; name: string; name_ar: string | null }

export type ApiHelpGuideRow = {
  id: number
  title: string
  language: "en" | "ar"
  /** Always "published" for a reader. */
  status: ApiHelpGuideStatus
  owner: ApiHelpPerson | null
  /** Empty = every branch. */
  branches: ApiHelpNamed[]
  roles: ApiHelpNamed[]
  updated_on: string
  /** This month. */
  reads: number
}

export type ApiHelpGuideList = {
  data: ApiHelpGuideRow[]
  /** The counts a reader may not know are null. They do not follow the search. */
  meta: {
    total: number
    shown: number
    requests: number | null
    counts: { all: number; published: number; draft: number | null; review_due: number | null; archived: number | null; reads: number }
  }
}

export type ApiHelpGuideRequest = { id: number; topic: string; reason: string | null; asked_by: { name: string; name_ar: string | null } | null; asked_at: string }

export const listHelpGuides = (params: { filter: ApiHelpGuideFilter; q: string; offset: number }, signal?: AbortSignal) =>
  api.get<ApiHelpGuideList>(`/api/help/guides?${new URLSearchParams({ filter: params.filter, offset: String(params.offset), ...(params.q ? { q: params.q } : {}) })}`, { signal })
export const restoreHelpGuide = (id: number) => api.post<void>(`/api/help/guides/${id}/restore`)
export const listHelpGuideRequests = (offset: number, signal?: AbortSignal) => api.get<{ data: ApiHelpGuideRequest[]; meta: { total: number } }>(`/api/help/guide-requests?offset=${offset}`, { signal })
export const answerHelpGuideRequest = (id: number, state: "written" | "not_needed") => api.patch<void>(`/api/help/guide-requests/${id}`, { state })

/** Read a guide (HLP-06). `id` of a block is stable while the guide is written. */
export type ApiHelpBlock =
  | { id: string; kind: "heading"; text: string }
  | { id: string; kind: "steps"; items: string[] }
  | { id: string; kind: "picture"; picture: number | null; caption: string; width: number | null; height: number | null }
  | { id: string; kind: "tip"; tone: "info" | "warning"; text: string }
  /** `screen` is a page address of the app: "/billing/invoices". */
  | { id: string; kind: "link"; label: string; screen: string }

export type ApiHelpGuide = {
  id: number
  version: number
  title: string
  summary: string | null
  language: "en" | "ar"
  updated_on: string
  status: ApiHelpGuideStatus
  owner: ApiHelpPerson | null
  branches: ApiHelpNamed[]
  roles: ApiHelpNamed[]
  next_review: string | null
  reads: number
  blocks: ApiHelpBlock[]
  ask_confirm: boolean
  confirmed_at: string | null
  my_answer: ApiHelpAnswer | null
  can_message: boolean
  related: {
    articles: (ApiHelpArticleRow & { topic_en: string; topic_ar: string })[]
    guides: { id: number; title: string; language: "en" | "ar" }[]
  }
}

const guide = (id: number) => `/api/help/guides/${id}`
export const getHelpGuide = (id: number, signal?: AbortSignal) => api.get<{ data: ApiHelpGuide }>(guide(id), { signal })
export const getHelpGuidePicture = (id: number, picture: number, signal?: AbortSignal) => api.blob(`${guide(id)}/pictures/${picture}`, { signal })
export const readHelpGuide = (id: number) => api.post<void>(`${guide(id)}/read`)
export const confirmHelpGuide = (id: number, version: number) => api.post<{ data: { confirmed_at: string } }>(`${guide(id)}/confirm`, { version })
export const saveHelpGuideAnswer = (id: number, answer: { helpful: true } | { helpful: false; reason: ApiHelpReason; comment: string | null }) => api.put<{ data: ApiHelpAnswer }>(`${guide(id)}/feedback`, answer)
