"use client"

import * as React from "react"

import { ApiError, getNumbering, putNumberFormat, putPreferences, type ApiNumberingDoc, type ApiPreferences } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { DOC_KEYS, FORMATS_DEFAULT, formatNumber, pattern, type DocKey, type NumberFormat, type SavedFormat } from "@/lib/numbering"
import { setSignedInCalendar } from "@/lib/permissions"
import { SET_TODAY } from "./data"
import { saveFormat as saveMockFormat, savePrefs as saveMockPrefs, useFormats, usePrefs, writeAudit, type Prefs } from "./store"

/** One line of the table: the format in force, the one waiting, and the number it gets next. */
export type DocRow = { key: DocKey; current: NumberFormat; pending?: SavedFormat; next: string; nextCounter: number }

export type SaveResult = { ok: true } | { ok: false; fields: Record<string, string[]> }

export type NumberingSource = {
  docs: DocRow[]
  prefs: Prefs
  /** The centre's today (the server's date on the real session). */
  today: string
  state: "loading" | "error" | "ready"
  reload: () => void
  live: boolean
  saveFormat: (doc: DocKey, f: NumberFormat) => Promise<SaveResult>
  savePrefs: (next: Prefs) => Promise<SaveResult>
}

/** The next counter per document in the sample build (design: MRN-25103, V-2611-08420, INV-2611-0242 …). */
const MOCK_NEXT: Record<DocKey, number> = { mrn: 25103, visit: 8420, invoice: 242, credit: 13, rx: 389, lab: 143, request: 20, contract: 32 }

const toFormat = (f: { prefix: string; date_part: NumberFormat["date"]; digits: number; reset: NumberFormat["reset"] }): NumberFormat => ({ prefix: f.prefix, date: f.date_part, digits: f.digits, reset: f.reset })

/** API row → the table's row. */
function toRow(d: ApiNumberingDoc): DocRow {
  return {
    key: d.key,
    current: toFormat(d.current),
    pending: d.pending ? { format: toFormat(d.pending), from: d.pending.starts_on } : undefined,
    next: d.next_number,
    nextCounter: d.next_counter,
  }
}

// D102: the main calendar is the hospital's setting on the server (Hijri until changed); the API's `hijri` is the second date.
const toPrefs = (p: ApiPreferences): Prefs => ({ calendar: p.calendar === "gregorian" ? "gregory" : "hijri", second: p.hijri, date: p.date_format, time: p.time_format, week: p.week_start, digits: p.digits, currency: p.currency, language: p.language, zone: p.time_zone })
const toApiPrefs = (p: Prefs): ApiPreferences => ({ calendar: p.calendar === "gregory" ? "gregorian" : "hijri", date_format: p.date, hijri: p.second, time_format: p.time, week_start: p.week, digits: p.digits, currency: p.currency, language: p.language, time_zone: p.zone })

function failure(e: unknown): SaveResult {
  return { ok: false, fields: e instanceof ApiError && e.fieldErrors ? e.fieldErrors : {} }
}

/**
 * The numbering page's data. On the real session (`api`) one GET fills both cards and each save answers with the changed
 * row, so nothing is reloaded. In the sample build (`mock`) the formats and preferences come from the Settings store.
 */
export function useNumberingSource(): NumberingSource {
  const mode = useAuthMode()
  const saved = useFormats()
  const mockPrefs = usePrefs()

  const [api, setApi] = React.useState<{ docs: DocRow[]; prefs: Prefs | null; today: string }>({ docs: [], prefs: null, today: SET_TODAY })
  const [state, setState] = React.useState<"loading" | "error" | "ready">(mode === "api" ? "loading" : "ready")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (mode !== "api") return
    const ctl = new AbortController()
    getNumbering(ctl.signal).then(
      (res) => {
        setApi({ docs: res.data.documents.map(toRow), prefs: toPrefs(res.data.preferences), today: res.meta.today })
        setState("ready")
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setState("error")
      }
    )
    return () => ctl.abort()
  }, [mode, attempt])

  const reload = React.useCallback(() => {
    setState("loading")
    setAttempt((n) => n + 1)
  }, [])

  const mockDocs = React.useMemo<DocRow[]>(
    () =>
      DOC_KEYS.map((key) => {
        const s = saved[key]
        const pending = s && s.from > SET_TODAY ? s : undefined
        const current = s && !pending ? s.format : FORMATS_DEFAULT[key]
        return { key, current, pending, next: formatNumber(current, SET_TODAY, MOCK_NEXT[key]), nextCounter: MOCK_NEXT[key] }
      }),
    [saved]
  )

  const saveFormat = React.useCallback(
    async (doc: DocKey, f: NumberFormat): Promise<SaveResult> => {
      if (mode !== "api") {
        const start = saveMockFormat(doc, f)
        writeAudit({
          what: { en: `Changed ${doc} numbers to ${pattern(f)}, starting again ${f.reset} (from ${start})`, ar: `غيّر صيغة ${doc} إلى ${pattern(f)}` },
          where: "numbering",
        })
        return { ok: true }
      }
      try {
        const res = await putNumberFormat(doc, { prefix: f.prefix, date_part: f.date, digits: f.digits, reset: f.reset })
        const row = toRow(res.data)
        setApi((s) => ({ ...s, today: res.meta.today, docs: s.docs.map((d) => (d.key === doc ? row : d)) }))
        return { ok: true }
      } catch (e) {
        return failure(e)
      }
    },
    [mode]
  )

  const savePrefs = React.useCallback(
    async (next: Prefs): Promise<SaveResult> => {
      if (mode !== "api") {
        const changed = (Object.keys(next) as (keyof Prefs)[]).filter((k) => next[k] !== mockPrefs[k])
        saveMockPrefs(next)
        if (changed.length) writeAudit({ what: { en: `Changed dates and formats: ${changed.map((k) => `${k} → ${next[k]}`).join(", ")}`, ar: `غيّر التواريخ والصيغ (${changed.length})` }, where: "numbering" })
        return { ok: true }
      }
      try {
        const res = await putPreferences(toApiPrefs(next))
        setApi((s) => ({ ...s, prefs: toPrefs(res.data) }))
        // The whole app follows the saved calendar straight away (the session snapshot feeds the calendar gate).
        setSignedInCalendar({ main: res.data.calendar, second: res.data.hijri })
        return { ok: true }
      } catch (e) {
        return failure(e)
      }
    },
    [mode, mockPrefs]
  )

  return {
    docs: mode === "api" ? api.docs : mockDocs,
    prefs: mode === "api" ? (api.prefs ?? mockPrefs) : mockPrefs,
    today: mode === "api" ? api.today : SET_TODAY,
    state,
    reload,
    live: mode === "api",
    saveFormat,
    savePrefs,
  }
}
