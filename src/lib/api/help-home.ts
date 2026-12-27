import { api } from "./client.ts"
import type { ApiHelpArticleRow, ApiHelpTopicRow } from "./help.ts"
import type { ApiHelpRelease } from "./help-releases.ts"
import type { ApiHelpStatus } from "./help-status.ts"

/** Help home and the help panel (HLP-12): shapes and calls of /api/help/home and /api/help/panel (docs/api/help-home.md). */
type Named = { id: number; name_en: string; name_ar: string | null }
type Notice = { id: number; title_en: string; title_ar: string }

export type ApiHelpHome = {
  popular: string[]
  topics: ApiHelpTopicRow[]
  /** Empty until ten articles were read this month (D450). */
  most_read: (ApiHelpArticleRow & { topic_en: string; topic_ar: string })[]
  guides: { id: number; title: string; language: "en" | "ar"; branches: Named[]; roles: Named[]; updated_on: string }[]
  support: {
    /** Null for who may not read requests. */
    counts: { open: number; waiting: number } | null
    waiting_subject: string | null
    /** False until our team can answer: the card then says so. */
    answers_open: boolean
    /** Null until our support lead sets them. 0 is Sunday, Saudi time. */
    hours: { days: number[]; from: string; to: string } | null
    urgent_any_time: boolean
    phone: string | null
  }
  release: ApiHelpRelease | null
  status: { incidents: Notice[]; services: ApiHelpStatus["services"] }
}

export type ApiHelpPanel = {
  articles: ApiHelpArticleRow[]
  guides: { id: number; title: string; language: "en" | "ar" }[]
  news: Notice | null
  incidents: Notice[]
}

export const getHelpHome = (locale: string, signal?: AbortSignal) => api.get<{ data: ApiHelpHome }>("/api/help/home", { query: { locale }, signal })
/** `screen` is the pattern of the route, never the address with an id. */
export const getHelpPanel = (screen: string, locale: string) => api.get<{ data: ApiHelpPanel }>("/api/help/panel", { query: { screen, locale } })
