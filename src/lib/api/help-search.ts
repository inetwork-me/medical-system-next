import { api } from "./client.ts"
import type { ApiSupportReplyTime } from "./help-requests.ts"

/** Search in Help (HLP-11): shapes and calls of /api/help/search (docs/api/help-search.md in the API repo). */
export type ApiHelpHitKind = "article" | "guide" | "news" | "request"

export type ApiHelpHit = {
  kind: ApiHelpHitKind
  /** Slug, id of the guide, id of the change, or number of the request. */
  key: string
  title_en: string
  title_ar: string
  text_en: string | null
  text_ar: string | null
  /** Topic and section of an article, version of a change. */
  path_en: string[]
  path_ar: string[]
  /** Only on requests: did the reader open it? */
  mine?: boolean
}

export type ApiHelpSearch = {
  data: ApiHelpHit[]
  meta: {
    total: number
    /** A kind the reader may not see is not there. */
    counts: { all: number } & Partial<Record<ApiHelpHitKind, number>>
    reply_time: ApiSupportReplyTime | null
    /** With no result at all: words that do have results. */
    try: string[]
  }
}

/** A POST, so what somebody types never stands in an address. */
export const searchHelp = (body: { q: string; locale: string; kind: ApiHelpHitKind | null; offset: number }, signal?: AbortSignal) => api.post<ApiHelpSearch>("/api/help/search", body, { signal })
export const askForHelpGuide = (body: { topic: string; reason: string }) => api.post<null>("/api/help/guide-requests", body)
