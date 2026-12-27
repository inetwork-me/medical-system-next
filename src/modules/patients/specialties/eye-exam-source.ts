"use client"

import * as React from "react"

import {
  ApiError,
  getEyeExams,
  saveEyeExamDraft,
  signEyeExam,
  startEyeExamDraft,
  type ApiEyeExam,
  type ApiEyeExamChanges,
  type ApiEyeExamPage,
  type ApiEyeExams,
  type ApiEyeExamView,
  type ApiEyeFindings,
} from "@/lib/api"
import { isPatientId } from "../profile/file-source"
import { MUSCLES, type EyeExam } from "./data"
import { DEFAULT_VIEW, type EyeView } from "./eye-store"

/**
 * The eye exam on the real session (PWS-05): GET /api/patients/{id}/eyes/exams once, then autosave. Opening the page saves nothing; the
 * first change makes the draft (POST) and later changes go on it (PATCH) a moment after the last one, one request at a time and only the
 * fields that changed. What is typed shows at once and stays when a save fails. The view of the 3D picture never makes a request of its
 * own: it goes along with the next save (D10).
 */

const SAVE_AFTER_MS = 2000
const EYES = ["OD", "OS"] as const

export type EyeExamsState = "loading" | "error" | "forbidden" | "notfound" | "ready"

const hasChanges = (c: ApiEyeExamChanges) => Object.keys(c).length > 0

/** `b` over `a`; the grades of each eye are merged muscle by muscle. */
function mergeChanges(a: ApiEyeExamChanges, b: ApiEyeExamChanges): ApiEyeExamChanges {
  const out: ApiEyeExamChanges = { ...a, ...b }
  if (a.grades && b.grades) out.grades = { OD: { ...a.grades.OD, ...b.grades.OD }, OS: { ...a.grades.OS, ...b.grades.OS } }
  return out
}

const withChanges = (f: ApiEyeFindings, c: ApiEyeExamChanges): ApiEyeFindings => ({
  ...f,
  ...c,
  // The server empties the degrees when the posture changes.
  head_posture_deg: c.head_posture_kind !== undefined && c.head_posture_kind !== f.head_posture_kind ? 0 : f.head_posture_deg,
  grades: { OD: { ...f.grades.OD, ...c.grades?.OD }, OS: { ...f.grades.OS, ...c.grades?.OS } },
})

/** The shape the exam widgets draw. The notes are stored once, as typed (D30), so both languages show the same text. */
function toExam(f: ApiEyeFindings, row: ApiEyeExam | null, today: string): EyeExam {
  const signed = row?.status === "signed"
  return {
    id: row ? String(row.id) : "",
    date: row?.date ?? today,
    doctor: { en: row?.doctor.name_en ?? "", ar: row?.doctor.name_ar ?? "" },
    status: signed ? "signed" : "draft",
    kind: signed ? row.kind : "today",
    trend: "draft",
    grades: f.grades,
    icd10: f.icd10,
    coverTest: f.cover_test,
    deviation: { near: f.deviation_near, far: f.deviation_far },
    diplopia: f.diplopia,
    headPosture: { kind: f.head_posture_kind, deg: f.head_posture_deg },
    nystagmus: f.nystagmus,
    acuity: { OD: row?.visual_acuity_od ?? "", OS: row?.visual_acuity_os ?? "" },
    limited: f.limited_gazes,
    notes: { en: f.notes ?? "", ar: f.notes ?? "" },
  }
}

/** What a widget changed, as the API's fields: only what differs from the exam on the screen. */
function toChanges(exam: EyeExam, p: Partial<EyeExam>): ApiEyeExamChanges {
  const c: ApiEyeExamChanges = {}
  if (p.icd10 !== undefined && p.icd10 !== exam.icd10) c.icd10 = p.icd10
  if (p.coverTest !== undefined && p.coverTest !== exam.coverTest) c.cover_test = p.coverTest
  if (p.deviation && p.deviation.near !== exam.deviation.near) c.deviation_near = p.deviation.near
  if (p.deviation && p.deviation.far !== exam.deviation.far) c.deviation_far = p.deviation.far
  if (p.diplopia !== undefined && p.diplopia !== exam.diplopia) c.diplopia = p.diplopia
  if (p.headPosture && p.headPosture.kind !== exam.headPosture.kind) c.head_posture_kind = p.headPosture.kind
  if (p.nystagmus !== undefined && p.nystagmus !== exam.nystagmus) c.nystagmus = p.nystagmus
  if (p.notes) {
    const text = p.notes.en !== exam.notes.en ? p.notes.en : p.notes.ar
    if (text !== exam.notes.en) c.notes = text
  }
  if (p.grades) {
    const next = p.grades
    const grades: NonNullable<ApiEyeExamChanges["grades"]> = {}
    for (const eye of EYES)
      for (const { key } of MUSCLES) if (next[eye][key] !== exam.grades[eye][key]) grades[eye] = { ...grades[eye], [key]: next[eye][key] }
    if (Object.keys(grades).length > 0) c.grades = grades
  }
  return c
}

const viewToApi = (v: EyeView): ApiEyeExamView => ({
  gaze: v.gaze,
  angle: v.angle,
  eye: v.eye,
  together: v.together,
  show_muscles: v.showMuscles,
  show_lines: v.showLines,
  muscle: v.muscle,
  muscle_eye: v.muscleEye,
})

function viewFromApi(v: Partial<ApiEyeExamView> | null | undefined): EyeView {
  return {
    ...DEFAULT_VIEW,
    gaze: v?.gaze ?? DEFAULT_VIEW.gaze,
    angle: v?.angle ?? DEFAULT_VIEW.angle,
    eye: v?.eye ?? DEFAULT_VIEW.eye,
    together: v?.together ?? DEFAULT_VIEW.together,
    showMuscles: v?.show_muscles ?? DEFAULT_VIEW.showMuscles,
    showLines: v?.show_lines ?? DEFAULT_VIEW.showLines,
    muscle: v?.muscle ?? DEFAULT_VIEW.muscle,
    muscleEye: v?.muscle_eye ?? DEFAULT_VIEW.muscleEye,
  }
}

/** The exam the page is about: a past one, the open draft, the one signed today, or none yet. */
function rowOf(page: ApiEyeExams, examId: string | undefined) {
  const asked = examId ? page.data.find((e) => String(e.id) === examId) : undefined
  const today = page.data.find((e) => e.status === "draft") ?? page.data.find((e) => e.status === "signed" && e.date === page.meta.today) ?? null
  const past = asked && asked.id !== today?.id ? asked : null
  return { past, today, latest: page.data[0] ?? null }
}

export function useEyeExam({
  patient,
  examId,
  page: from,
  startView,
  mobile,
  allowed,
  onSaveError,
}: {
  patient: string
  /** A past exam from the history (`?exam=`). */
  examId?: string
  /** The page that shows the exam. */
  page: ApiEyeExamPage
  /** A view to open with, over the one saved with the exam. */
  startView?: Partial<EyeView>
  /** Phones are view-only and never start an exam. */
  mobile: boolean
  /** May the user read the medical record? Without it nothing is requested. */
  allowed: boolean
  /** A save failed; what was typed is kept. */
  onSaveError: (error: unknown, retry: () => void) => void
}) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; state: Exclude<EyeExamsState, "loading">; page: ApiEyeExams | null } | null>(null)
  /** Changes the server has not confirmed yet, over the last answer. */
  const [unsaved, setUnsaved] = React.useState<ApiEyeExamChanges>({})
  const [picked, setPicked] = React.useState<Partial<EyeView>>(startView ?? {})

  // The save queue lives outside the render: changes still to send, the draft's id, the timer and the request in flight.
  const waiting = React.useRef<ApiEyeExamChanges>({})
  const draftId = React.useRef<number | null>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const chain = React.useRef<Promise<unknown>>(Promise.resolve())
  const viewToSend = React.useRef<ApiEyeExamView | null>(null)

  React.useEffect(() => {
    if (!allowed || !isPatientId(patient)) return
    const ctl = new AbortController()
    getEyeExams(patient, { exam: examId, page: from }, ctl.signal).then(
      (page) => {
        draftId.current = page.data.find((e) => e.status === "draft")?.id ?? null
        setGot({ attempt, state: "ready", page })
      },
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        const status = e instanceof ApiError ? e.status : 0
        setGot({ attempt, state: status === 403 ? "forbidden" : status === 404 || status === 422 ? "notfound" : "error", page: null })
      },
    )
    return () => ctl.abort()
  }, [patient, examId, from, allowed, attempt])

  const reload = React.useCallback(() => {
    clearTimeout(timer.current)
    waiting.current = {}
    setUnsaved({})
    setAttempt((n) => n + 1)
  }, [])

  const putRow = React.useCallback((row: ApiEyeExam) => {
    setGot((g) => (g?.page ? { ...g, page: { ...g.page, data: [row, ...g.page.data.filter((e) => e.id !== row.id)] } } : g))
  }, [])

  /** Send what is waiting now, after any request in flight. `create` makes the draft even when nothing was changed (Finish & sign). */
  const flush = React.useCallback(
    (create = false): Promise<void> => {
      clearTimeout(timer.current)
      const run = async () => {
        const changes = waiting.current
        if (!hasChanges(changes) && !(create && draftId.current === null)) return
        const view = viewToSend.current
        waiting.current = {}
        viewToSend.current = null
        const body: ApiEyeExamChanges = view ? { ...changes, view } : changes
        try {
          const res = draftId.current === null ? await startEyeExamDraft(patient, body) : await saveEyeExamDraft(patient, draftId.current, body)
          draftId.current = res.data.id
          putRow(res.data)
          setUnsaved(waiting.current)
        } catch (e) {
          waiting.current = mergeChanges(changes, waiting.current)
          viewToSend.current = viewToSend.current ?? view
          throw e
        }
      }
      const next = chain.current.catch(() => undefined).then(run)
      chain.current = next
      return next
    },
    [patient, putRow],
  )

  const failed = React.useRef(onSaveError)
  React.useEffect(() => {
    failed.current = onSaveError
  }, [onSaveError])

  const save = React.useCallback(() => {
    const attemptSave = () => {
      flush().catch((e) => {
        // 409: the exam was signed on another screen, so the changes cannot be saved any more: Try again reads the exam again.
        failed.current(e, e instanceof ApiError && e.status === 409 ? reload : attemptSave)
      })
    }
    attemptSave()
  }, [flush, reload])

  // Leaving the page (or hiding the tab) sends what is waiting instead of dropping it; closing the browser asks first.
  React.useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && hasChanges(waiting.current)) save()
    }
    const onUnload = (e: BeforeUnloadEvent) => {
      if (hasChanges(waiting.current)) {
        save()
        e.preventDefault()
      }
    }
    document.addEventListener("visibilitychange", onHide)
    window.addEventListener("beforeunload", onUnload)
    return () => {
      document.removeEventListener("visibilitychange", onHide)
      window.removeEventListener("beforeunload", onUnload)
      clearTimeout(timer.current)
      if (hasChanges(waiting.current)) save()
    }
  }, [save])

  const state: EyeExamsState = !allowed ? "forbidden" : !isPatientId(patient) ? "notfound" : !got || got.attempt !== attempt ? "loading" : got.state
  const page = state === "ready" ? (got?.page ?? null) : null
  const { past, today, latest } = page ? rowOf(page, examId) : { past: null, today: null, latest: null }

  const signed = past?.status === "signed" || (!past && today?.status === "signed")
  const canEdit = page?.meta.can.edit ?? false
  const readOnly = mobile || !canEdit || !!past || signed
  const starts = !past && !today && !readOnly

  const exam = React.useMemo<EyeExam | null>(() => {
    if (!page) return null
    const row = past ?? today ?? (starts ? null : latest)
    if (!row && !starts) return null
    const base: ApiEyeFindings = row ?? page.meta.start
    return toExam(readOnly ? base : withChanges(base, unsaved), row, page.meta.today)
  }, [page, past, today, latest, starts, readOnly, unsaved])

  const patch = React.useCallback(
    (p: Partial<EyeExam>) => {
      if (readOnly || !exam) return
      const changes = toChanges(exam, p)
      if (!hasChanges(changes)) return
      waiting.current = mergeChanges(waiting.current, changes)
      setUnsaved((u) => mergeChanges(u, changes))
      clearTimeout(timer.current)
      timer.current = setTimeout(save, SAVE_AFTER_MS)
    },
    [exam, readOnly, save],
  )

  const shownView = (past ?? today)?.view
  const view = React.useMemo<EyeView>(() => ({ ...viewFromApi(shownView), ...picked }), [shownView, picked])
  const setView = React.useCallback(
    (p: Partial<EyeView>) => {
      const next = { ...view, ...p }
      setPicked((v) => ({ ...v, ...p }))
      if (!readOnly) viewToSend.current = viewToApi(next)
    },
    [view, readOnly],
  )

  /** Save what is waiting (or make the draft of an unchanged exam), then sign it. Throws the ApiError of the step that failed. */
  const sign = React.useCallback(
    async (pin?: string): Promise<ApiEyeExam> => {
      await flush(true)
      if (draftId.current === null) throw new Error("No draft to sign")
      const res = await signEyeExam(patient, draftId.current, pin)
      draftId.current = null
      putRow(res.data)
      return res.data
    },
    [flush, patient, putRow],
  )

  return {
    state,
    reload,
    exam,
    /** The patient has an exam in the file; `exam` can also be one that is not saved yet. */
    hasExams: (page?.data.length ?? 0) > 0,
    view,
    setView,
    patch,
    sign,
    readOnly,
    /** When the exam on the screen was signed. */
    signedAt: (past ?? today)?.signed_at ?? null,
    /** Finish shows to a signer on a tablet or computer, for a draft or an exam that can be started here. */
    canSign: (page?.meta.can.sign ?? false) && !mobile && (signed || today?.status === "draft" || starts),
    pinRequired: page?.meta.pin_required ?? false,
    diagnoses: page?.meta.icd10 ?? [],
  }
}
