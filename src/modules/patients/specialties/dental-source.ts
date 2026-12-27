"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, getDentalGums, getDentalHistory, getDentalPlan, getDentalProcedures, getPatientDental, type ApiDentalChart, type ApiDentalGums, type ApiDentalHistory, type ApiDentalHistoryRow, type ApiDentalPlan, type ApiDentalProcedure, type ApiDentalXray } from "@/lib/api"
import { useText } from "../profile/use-patient"
import type { HistoryRow } from "./dental-chart-layout"
import type { DentalChartRecord, Procedure, Surface, ToothRecord } from "./data"
import type { ToothDraft } from "./dental-store"

/**
 * The dental chart on the real session (PWS-01): GET /api/patients/{id}/dental, the procedures list (once per session) and the
 * history when its sheet opens. Every change goes through the API; nothing of the chart is kept in the browser.
 */

type Got = { attempt: number; state: "ready" | "notfound" | "error"; chart?: ApiDentalChart; canEdit: boolean }

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

/** One patient's chart: mount it with a key per patient. `view` is the page that reads it, for the audit entry. */
export function usePatientDental(id: string, view: "chart" | "3d") {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)

  React.useEffect(() => {
    const ctl = new AbortController()
    getPatientDental(id, view, ctl.signal).then(
      (res) => setGot({ attempt, state: "ready", chart: res.data, canEdit: res.meta.can_edit }),
      (e) => {
        if (!isAbort(e)) setGot({ attempt, state: e instanceof ApiError && e.status === 404 ? "notfound" : "error", canEdit: false })
      },
    )
    return () => ctl.abort()
  }, [id, view, attempt])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  const change = (fn: (c: ApiDentalChart) => ApiDentalChart) => setGot((g) => (g?.chart ? { ...g, chart: fn(g.chart) } : g))
  /** The answer of a saved tooth. An x-ray that was uploaded in the meantime stays. */
  const replace = (next: ApiDentalChart) => change((c) => ({ ...next, xrays: mergeXrays(next.xrays, c.xrays) }))
  const addXrays = (rows: ApiDentalXray[]) => change((c) => ({ ...c, xrays: mergeXrays(rows, c.xrays) }))

  const now = got?.attempt === attempt ? got : null
  return { state: now?.state ?? ("loading" as const), chart: now?.chart ?? null, canEdit: now?.canEdit ?? false, reload, replace, addXrays }
}

const mergeXrays = (a: ApiDentalXray[], b: ApiDentalXray[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))]

/* ---------------------------------------------------------------- treatment plan */

/** The treatment plan page (PWS-02): the chart record with the insurance card, the pre-approval request and the consent. */
export function useDentalPlan(id: string) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; state: "ready" | "notfound" | "error"; plan?: ApiDentalPlan; canEdit: boolean } | null>(null)

  React.useEffect(() => {
    const ctl = new AbortController()
    getDentalPlan(id, ctl.signal).then(
      (res) => setGot({ attempt, state: "ready", plan: res.data, canEdit: res.meta.can_edit }),
      (e) => {
        if (!isAbort(e)) setGot({ attempt, state: e instanceof ApiError && e.status === 404 ? "notfound" : "error", canEdit: false })
      },
    )
    return () => ctl.abort()
  }, [id, attempt])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  /** Every write answers with the whole plan. */
  const replace = (plan: ApiDentalPlan) => setGot((g) => (g?.plan ? { ...g, plan } : g))

  const now = got?.attempt === attempt ? got : null
  return { state: now?.state ?? ("loading" as const), plan: now?.plan ?? null, canEdit: now?.canEdit ?? false, reload, replace }
}

/* ---------------------------------------------------------------- gum chart */

/** The gum chart page (PWS-03): the measurements with the figures worked out by the API. */
export function useDentalGums(id: string) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; state: "ready" | "notfound" | "error"; gums?: ApiDentalGums; canEdit: boolean } | null>(null)

  React.useEffect(() => {
    const ctl = new AbortController()
    getDentalGums(id, ctl.signal).then(
      (res) => setGot({ attempt, state: "ready", gums: res.data, canEdit: res.meta.can_edit }),
      (e) => {
        if (!isAbort(e)) setGot({ attempt, state: e instanceof ApiError && e.status === 404 ? "notfound" : "error", canEdit: false })
      },
    )
    return () => ctl.abort()
  }, [id, attempt])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  const now = got?.attempt === attempt ? got : null
  return { state: now?.state ?? ("loading" as const), gums: now?.gums ?? null, canEdit: now?.canEdit ?? false, reload }
}

/* ---------------------------------------------------------------- the chosen tooth */

let chosen: { id: string; fdi: number | null } | null = null

/**
 * The tooth chosen for a patient, the same on every dental workspace while the app stays open. It is only held in memory. `initial` is
 * the tooth the page was opened with and wins.
 */
export function useSharedTooth(id: string, initial: number | null = null): [number | null, (fdi: number | null) => void] {
  const [fdi, setFdi] = React.useState<number | null>(() => initial ?? (chosen?.id === id ? chosen.fdi : null))
  React.useEffect(() => {
    chosen = { id, fdi }
  }, [id, fdi])
  return [fdi, setFdi]
}

/* ---------------------------------------------------------------- keys */

/** A UUID for one press of a button; the browser only offers `randomUUID` on https. */
export function newKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const x = crypto.getRandomValues(new Uint8Array(16))
  x[6] = (x[6] & 0x0f) | 0x40
  x[8] = (x[8] & 0x3f) | 0x80
  const hex = Array.from(x, (v) => v.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/* ---------------------------------------------------------------- procedures */

let procedures: Promise<Procedure[]> | null = null

const toProcedure = (p: ApiDentalProcedure): Procedure => ({
  cdt: p.cdt,
  name: { en: p.name_en, ar: p.name_ar },
  fee: p.fee,
  coveragePct: p.coverage_pct,
  preApproval: p.pre_approval,
  ...(p.mark ? { mark: p.mark } : {}),
  ...(p.condition ? { condition: p.condition } : {}),
})

/** The client's procedures for the treatment field; a failed load is asked again on `reload`. */
export function useDentalProcedures() {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; list: Procedure[] | null } | null>(null)

  React.useEffect(() => {
    let on = true
    const wait = (procedures ??= getDentalProcedures().then((r) => r.data.map(toProcedure)))
    wait.then(
      (list) => on && setGot({ attempt, list }),
      () => {
        if (procedures === wait) procedures = null
        if (on) setGot({ attempt, list: null })
      },
    )
    return () => {
      on = false
    }
  }, [attempt])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  const now = got?.attempt === attempt ? got : null
  return { state: !now ? ("loading" as const) : now.list ? ("ready" as const) : ("error" as const), list: now?.list ?? NONE, attempt, reload }
}
const NONE: Procedure[] = []

/* ---------------------------------------------------------------- history */

/** The dental history, asked again each time the sheet opens. */
export function useDentalHistory(id: string) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; data: ApiDentalHistory | null } | null>(null)

  React.useEffect(() => {
    if (!attempt) return
    const ctl = new AbortController()
    getDentalHistory(id, ctl.signal).then(
      (data) => setGot({ attempt, data }),
      (e) => {
        if (!isAbort(e)) setGot({ attempt, data: null })
      },
    )
    return () => ctl.abort()
  }, [id, attempt])

  const load = React.useCallback(() => setAttempt((n) => n + 1), [])
  const now = got?.attempt === attempt ? got : null
  return { state: !now ? ("loading" as const) : now.data ? ("ready" as const) : ("error" as const), data: now?.data ?? null, load }
}

/** The rows of the history as the sheet and the Dental tab draw them. */
export function useHistoryRows(): (rows: ApiDentalHistoryRow[]) => HistoryRow[] {
  const tt = useTranslations("specialties.tooth")
  const td = useTranslations("specialties.dental")
  const { b } = useText()
  return (rows) =>
    rows.map((r) => {
      const what = r.procedure ? b({ en: r.procedure.name_en, ar: r.procedure.name_ar }) : r.condition ? tt(`cond.${r.condition}`) : null
      const surfaces = r.surfaces.length ? ` (${r.surfaces.join(", ")})` : ""
      return {
        key: String(r.id),
        date: r.date,
        title: what ? `${what} · ${r.fdi}${surfaces}` : `${td("toothN", { n: r.fdi })}${surfaces}`,
        by: b({ en: r.by.name_en, ar: r.by.name_ar }),
        status: r.status,
      }
    })
}

/* ---------------------------------------------------------------- shapes */

/** What the chart, the panel and the plan draw. */
export function toChartRecord(c: Pick<ApiDentalChart, "teeth" | "plan" | "insurance">): DentalChartRecord {
  const teeth: Record<number, ToothRecord> = {}
  for (const x of c.teeth)
    teeth[x.fdi] = {
      ...(x.state ? { state: x.state } : {}),
      surfaces: x.surfaces,
      ...(x.planned ? { planned: true as const } : {}),
      ...(x.marks.length ? { marks: x.marks } : {}),
    }
  const i = c.insurance
  return {
    chart: { teeth, selected: 0 },
    plan: c.plan.map((p) => ({
      id: String(p.id),
      phase: p.phase,
      teeth: p.teeth,
      procedure: { en: p.name_en, ar: p.name_ar },
      cdt: p.cdt,
      fee: p.fee,
      coveragePct: p.coverage_pct,
      insuranceStatus: p.insurance_status,
      status: p.status,
      doneToday: p.done_today,
    })),
    insurance: {
      insured: i.insured,
      payerShort: { en: i.short_en ?? i.name_en ?? "—", ar: i.short_ar ?? i.name_ar ?? "—" },
      className: i.class?.toUpperCase() ?? "—",
    },
  }
}

/** What the panel opens with: the saved tooth and its plan row. A treatment the clinic no longer offers has to be chosen again. */
export function liveDraft(c: ApiDentalChart, fdi: number, list: Procedure[]): ToothDraft {
  const tooth = c.teeth.find((x) => x.fdi === fdi)
  const s = tooth?.surfaces ?? {}
  const all = Object.keys(s) as Surface[]
  const decay = all.filter((k) => s[k] === "decay")
  const items = c.plan.filter((i) => i.teeth.includes(fdi))
  const item = items.find((i) => i.status === "planned") ?? items[0]
  return {
    surfaces: decay.length ? decay : all,
    condition: tooth?.condition ?? (tooth?.state === "missing" ? "missing" : null),
    treatment: item && list.some((p) => p.cdt === item.cdt) ? item.cdt : null,
    status: item?.status ?? "existing",
    notes: tooth?.note ?? "",
  }
}

/** A tooth number of `?tooth=`: permanent 11–48, baby 51–85. */
export function toothFrom(param: string | null): number | null {
  return param && /^([1-4][1-8]|[5-8][1-5])$/.test(param) ? Number(param) : null
}
