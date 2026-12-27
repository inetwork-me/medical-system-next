import { api } from "./client.ts"

/** Patients > Patient file > Eyes > Exam (PWS-05): shapes and calls of /api/patients/{id}/eyes/exams (docs/api/patient-eyes.md in the API repo). */

export type ApiEyeSide = "OD" | "OS"
export type ApiEyeMuscle = "LR" | "MR" | "SR" | "IR" | "SO" | "IO"
export type ApiEyeGaze = "upR" | "up" | "upL" | "right" | "primary" | "left" | "downR" | "down" | "downL"
export type ApiEyeGrades = Record<ApiEyeSide, Record<ApiEyeMuscle, number>>

/** The view of the 3D picture, kept with the exam (D10). */
export type ApiEyeExamView = {
  gaze: ApiEyeGaze
  angle: number
  eye: "both" | ApiEyeSide
  together: boolean
  show_muscles: boolean
  show_lines: boolean
  /** The muscle studied on Anatomy (PWS-06) and its eye. */
  muscle: ApiEyeMuscle | null
  muscle_eye: ApiEyeSide
}

/** The page that reads the exams, for the audit entry. */
export type ApiEyeExamPage = "exam" | "anatomy"

type EditableFindings = {
  icd10: string
  cover_test: "esotropia" | "exotropia" | "ortho"
  /** Prism dioptres, whole, 0 to 60. */
  deviation_near: number
  deviation_far: number
  diplopia: "none" | "right" | "left" | "vertical" | "most"
  head_posture_kind: "none" | "turnRight" | "turnLeft" | "tiltRight" | "tiltLeft"
  nystagmus: "none" | "horizontal" | "vertical"
  notes: string | null
}
export type ApiEyeFindings = EditableFindings & { head_posture_deg: number; limited_gazes: ApiEyeGaze[]; grades: ApiEyeGrades }

export type ApiEyeExam = ApiEyeFindings & {
  id: number
  /** The Riyadh day, set by the server. */
  date: string
  status: "draft" | "signed"
  kind: "first" | "followUp"
  doctor: { id: number | null; name_en: string | null; name_ar: string | null }
  /** The visit the exam is linked to; null when the patient had no open visit. */
  visit_id: number | null
  visual_acuity_od: string | null
  visual_acuity_os: string | null
  view: Partial<ApiEyeExamView> | null
  signed_at: string | null
}

export type ApiEyeDiagnosis = { code: string; name_en: string; name_ar: string }

export type ApiEyeExams = {
  /** The latest 20, newest first; an older exam asked for by its id comes last. */
  data: ApiEyeExam[]
  meta: {
    today: string
    /** What a new exam starts from; nothing is saved until the first change. */
    start: ApiEyeFindings & { kind: "first" | "followUp" }
    icd10: ApiEyeDiagnosis[]
    can: { edit: boolean; sign: boolean }
    pin_required: boolean
  }
}

/** One row of the history on the Eyes tab (PAT-08). */
export type ApiEyeExamRow = Pick<ApiEyeExam, "id" | "date" | "status" | "kind" | "doctor" | "cover_test" | "deviation_near"> & {
  /** The weakest muscle; null when none is weak. */
  worst: { eye: ApiEyeSide; muscle: ApiEyeMuscle; grade: number } | null
}

/** The Eyes tab (PAT-08): the latest signed exam, else the newest, and the newest 20 as a short list. */
export type ApiEyeSummary = {
  data: { latest: (Omit<ApiEyeExam, "notes" | "view"> & { icd10_name: { name_en: string; name_ar: string } | null }) | null; history: ApiEyeExamRow[] }
  meta: { today: string; total: number; can: { edit: boolean } }
}

/** One side of Compare (PWS-07). */
export type ApiEyeCompareExam = Pick<ApiEyeExam, "id" | "date" | "cover_test" | "deviation_near" | "diplopia" | "head_posture_kind" | "head_posture_deg" | "grades">

/** Eyes > Compare (PWS-07): the first signed exam and the latest; `data` is null with fewer than two. */
export type ApiEyeCompare = {
  data: { baseline: ApiEyeCompareExam; latest: ApiEyeCompareExam } | null
  meta: {
    /** The open draft, which Finish exam signs. */
    draft: { id: number; icd10: ApiEyeDiagnosis; grades: ApiEyeGrades } | null
    signed_today_at: string | null
    can: { sign: boolean }
    pin_required: boolean
  }
}

/** Only the fields that changed. */
export type ApiEyeExamChanges = Partial<EditableFindings> & {
  grades?: Partial<Record<ApiEyeSide, Partial<Record<ApiEyeMuscle, number>>>>
  view?: Partial<ApiEyeExamView>
}

const eyeExamsPath = (patient: string) => `/api/patients/${encodeURIComponent(patient)}/eyes/exams`

export const getEyeExams = (patient: string, query: { exam?: string; page?: ApiEyeExamPage }, signal?: AbortSignal) => api.get<ApiEyeExams>(eyeExamsPath(patient), { query, signal })

export const getEyeSummary = (patient: string, signal?: AbortSignal) => api.get<ApiEyeSummary>(`/api/patients/${encodeURIComponent(patient)}/eye-exams`, { signal })

export const getEyeCompare = (patient: string, signal?: AbortSignal) => api.get<ApiEyeCompare>(`/api/patients/${encodeURIComponent(patient)}/eyes/compare`, { signal })

/** The first change makes the draft. */
export const startEyeExamDraft = (patient: string, changes: ApiEyeExamChanges) => api.post<{ data: ApiEyeExam }>(eyeExamsPath(patient), changes)

export const saveEyeExamDraft = (patient: string, exam: number, changes: ApiEyeExamChanges) => api.patch<{ data: ApiEyeExam }>(`${eyeExamsPath(patient)}/${exam}`, changes)

export const signEyeExam = (patient: string, exam: number, pin?: string) => api.post<{ data: ApiEyeExam }>(`${eyeExamsPath(patient)}/${exam}/sign`, pin === undefined ? {} : { pin })
