"use client"

import * as React from "react"

import { ApiError, listMsgSignatures, listMsgTemplates, type ApiMsgSignature, type ApiMsgTemplate, type ApiTemplateCounts } from "@/lib/api"
import type { AudienceFilter } from "./templates"

/** Not a failure to show: the request was dropped, or the session ended and the shell takes over. */
const ignored = (e: unknown) => (e instanceof DOMException && e.name === "AbortError") || (e instanceof ApiError && e.status === 401)

type Loaded = { key: string; rows: ApiMsgTemplate[]; total: number; page: number; counts: ApiTemplateCounts; more: "idle" | "busy" | "failed" }

/**
 * The templates of a filter and a search, a page at a time (MSG-03). While another filter loads, the rows on the screen stay (`busy`);
 * the first load and a failed one have none.
 */
export function useTemplatesData(audience: AudienceFilter, q: string) {
  const [state, setState] = React.useState<Loaded | null>(null)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const key = `${attempt}|${audience}|${q}`

  React.useEffect(() => {
    const ctl = new AbortController()
    listMsgTemplates({ audience, q, page: 1 }, ctl.signal).then(
      (r) => !ctl.signal.aborted && setState({ key, rows: r.data, total: r.meta.total, page: 1, counts: r.meta.counts, more: "idle" }),
      (e: unknown) => !ctl.signal.aborted && !ignored(e) && setFailedKey(key)
    )
    return () => ctl.abort()
  }, [key, audience, q])

  const loadMore = () => {
    if (!state || state.key !== key || state.more === "busy") return
    const page = state.page + 1
    // A late answer is dropped when the list was changed or read again in the meantime.
    const patch = (fn: (s: Loaded) => Loaded) => setState((s) => (s && s.key === key && s.page === page - 1 ? fn(s) : s))
    patch((s) => ({ ...s, more: "busy" }))
    listMsgTemplates({ audience, q, page }).then(
      (r) => patch((s) => ({ ...s, rows: [...s.rows, ...r.data.filter((x) => !s.rows.some((y) => y.id === x.id))], total: r.meta.total, page, counts: r.meta.counts, more: "idle" })),
      () => patch((s) => ({ ...s, more: "failed" }))
    )
  }

  return {
    state,
    failed: failedKey === key,
    busy: state !== null && state.key !== key && failedKey !== key,
    loadMore,
    reload: () => setAttempt((n) => n + 1),
    replace: (row: ApiMsgTemplate) => setState((s) => s && { ...s, rows: s.rows.map((x) => (x.id === row.id ? row : x)) }),
  }
}

/** The signatures card: one read, then a saved signature takes the place of its row. */
export function useSignaturesData() {
  const [rows, setRows] = React.useState<ApiMsgSignature[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    listMsgSignatures(ctl.signal).then(
      (r) => !ctl.signal.aborted && setRows(r.data),
      (e: unknown) => !ctl.signal.aborted && !ignored(e) && setFailed(true)
    )
    return () => ctl.abort()
  }, [attempt])

  return {
    rows,
    failed,
    reload: () => {
      setFailed(false)
      setAttempt((n) => n + 1)
    },
    replace: (row: ApiMsgSignature) => setRows((list) => list && list.map((x) => (x.id === row.id ? row : x))),
  }
}
