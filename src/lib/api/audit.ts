import { api } from "./client.ts"

/** Settings > Audit log (SET-09): shapes and calls of /api/settings/audit (docs/api/settings-audit.md in the API repo). */
export type ApiAuditKind = "settings" | "signin" | "failed" | "export"
export type ApiAuditFilter = "all" | ApiAuditKind

export type ApiAuditRow = {
  id: number
  /** ISO 8601 with offset. */
  at: string
  kind: ApiAuditKind
  who: { en: string; ar: string; initials: string }
  /** `ar` is null when only the English line is known. */
  what: { en: string; ar: string | null }
  /** A Settings section key or `signin`. */
  where: string | null
  ip: string | null
}

export type AuditList = {
  data: ApiAuditRow[]
  meta: {
    has_more: boolean
    next_cursor: number | null
    /** First page only: the footer count (stops at 10,000) and the failed sign-in count. */
    total?: number
    total_capped?: boolean
    failed?: number
  }
}

export type AuditQuery = { filter: ApiAuditFilter; q: string }

const query = (q: AuditQuery) => ({ filter: q.filter === "all" ? undefined : q.filter, q: q.q.trim() || undefined })

/** One page, newest first: 6 rows first, then 20 per press with the `next_cursor` of the page before. */
export const listAudit = (q: AuditQuery, page: { cursor?: number | null; limit: number }, opts: { signal?: AbortSignal } = {}) =>
  api.get<AuditList>("/api/settings/audit", { query: { ...query(q), cursor: page.cursor ?? undefined, limit: page.limit }, signal: opts.signal })

/** Every row that matches the filter and search as a CSV (the API also writes the export row). */
export const exportAudit = (q: AuditQuery) => api.blob("/api/settings/audit/export", { query: query(q) })
