import type { Bi } from "@/lib/mock/bi"
import type { PatientSendEvent } from "@/lib/patient-send"
import type { CriticalFinding } from "@/modules/imaging/types"

/* Physiotherapy data model (brief v15.0 §1). Dates are ISO Gregorian; times "YYYY-MM-DDTHH:MM". */

export type PlanStatus = "assessment" | "active" | "needs_report" | "paused" | "completed" | "discharged"
export type SessionStatus = "upcoming" | "checked_in" | "in_session" | "note_to_write" | "done" | "missed" | "cancelled"
export type Specialty = "sports_ortho" | "spine" | "pediatrics" | "womens_health" | "neuro" | "home_visits"
/** The row's Type column: after surgery, a clinic patient, or a child. */
export type CareType = "post_op" | "clinic" | "pediatric"
/** Plans of care › Progress: Report due (red), On track, Slow progress, Normal. */
export type Progress = "report_due" | "on_track" | "slow" | "normal"
export type MissReason = "forgot" | "pain" | "transport" | "work" | "insurance"

export type PtPatient = {
  patientId?: string
  initials: string
  name: Bi
  mrn: string
  sex: "male" | "female"
  ageMonths: number
  payer?: Bi
}

export type Therapist = {
  key: string
  name: Bi
  initials: string
  specialty: Specialty
  female?: boolean
  senior?: boolean
  /** Dietitians sign food plans (permission physio.foodplan). */
  dietitian?: boolean
}

export type Referral = {
  doctorId: string
  clinic: Bi
  diagnosis: Bi
  icd: string
  surgery?: Bi
  medicines?: Bi
  allergies?: Bi
  note?: Bi
}

/**
 * A red flag found in a session (calf swelling, chest pain, new numbness). Same shape as the Lab / Imaging critical
 * call: who was called, when, how, the read-back and the doctor's instruction.
 */
export type RedFlag = Pick<CriticalFinding, "how" | "readBack" | "loggedBy"> & {
  sessionId: string
  finding: Bi
  foundAt: string
  calledTo: string
  calledAt: string
  instruction?: string
  clearedAt?: string
}

export type PlanOfCare = {
  id: string
  patient: PtPatient
  referral: Referral
  therapistId: string
  type: CareType
  /** Program / condition chips ("ACL rehab", "Left knee"). */
  program: Bi[]
  goals: Bi[]
  sessionsPlanned: number
  /** Sessions started so far (today's included). */
  sessionsUsed: number
  frequencyPerWeek: number
  startDate: string
  endDate: string
  status: PlanStatus
  insurer?: Bi
  approvedSessions?: number
  /** Asked the insurer for more sessions (check-in warning answered). */
  approvalRequested?: boolean
  /** A progress report every N sessions (default 6). */
  reportEvery: number
  /** Session number of the last signed progress report. */
  lastReportAt: number
  progress: Progress
  /** "Sun 10:00" in the Plans list; ISO. */
  nextSession?: string
  /** The next session is late to book (red in the list). */
  nextLate?: boolean
  pausedReason?: "red_flag" | "manual"
  redFlag?: RedFlag
  /** Weeks since surgery / start (the waiting room "week 3"). */
  week?: number
  createdAt?: string
  /** Detailed plans have measures, notes, prescriptions, a food plan and a report. */
  detailed?: boolean
}

export type Val = number | Bi
export type MeasureGroup = "rom" | "strength" | "function"
export type Trend = "below" | "above" | "on" | "improving"
export type Measure = {
  key: string
  group: MeasureGroup
  label: Bi
  unit: Bi | string
  start: Val
  current: Val
  goal: Val
  trend: Trend
  side?: "left" | "right"
}

export type SoapNote = {
  subjective: string
  subjectiveDetail?: string
  objective: string
  objectiveDetail?: string
  treatment: string
  treatmentDetail?: string
  assessment: string
  plan: string
  template?: string
  signedBy?: string
  signedAt?: string
  submittedAt?: string
}

export type Session = {
  id: string
  planId: string
  n: number
  therapistId: string
  room?: Bi
  /** Booked start, ISO. */
  start: string
  status: SessionStatus
  ticket?: string
  checkedInAt?: string
  startedAt?: string
  endedAt?: string
  note?: SoapNote
  painBefore?: number
  painAfter?: number
  exercisesDone: string[]
  exercisesTodo: string[]
  missed?: { reason: MissReason; offered?: string; toldDoctor?: boolean; at: string }
  /** Waiting-room chips (Shoulder · Sling on · Pain 4/10). */
  chips?: { text: Bi; tone: "amber" | "red" | "violet" | "sky" | "gray" }[]
}

export type ExerciseArea = "knee" | "back_neck" | "shoulder" | "balance" | "hip" | "ankle" | "neuro" | "pediatric" | "womens_health"
export type Exercise = {
  code: string
  nameEn: string
  nameAr: string
  area: ExerciseArea
  muscle?: Bi
  startPosition?: Bi
  equipment: Bi[]
  shownAs: "video" | "photos"
  video?: string
  defaultDose: { sets: number; reps?: number; holdSec?: number; restSec?: number; perDay?: number; text: Bi }
  level: "easy" | "medium" | "hard"
  stages: { stage: Bi; notBeforeWeek: number; progression?: Bi; maxLevel: number }[]
  groups?: { group: Bi; sex: "all" | "male" | "female"; fromWeek: number; toWeek?: number }[]
  painWarning: boolean
  painText?: Bi
  active: boolean
}

export type HomeProgram = {
  planId: string
  items: { exerciseCode: string; dose: Bi; notes?: Bi; done?: number; isNew?: boolean }[]
  perDay: number
  sentToApp: boolean
  /** How it last went to the patient (v15.4): the channel and whether the Nabdi app got it too. */
  sent?: PatientSendEvent
}

export type AidAdvice = {
  planId: string
  items: { kind: "aid" | "advice" | "medicine"; tag: Bi; tone: "info" | "success" | "warning" | "neutral"; title: Bi; text: Bi; until?: string }[]
}

export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack"
export type FoodPlan = {
  planId: string
  templateId?: string
  dietitianId: string
  kcal: number
  proteinG: number
  waterL: number
  why: Bi
  meals: { slot: MealSlot; kcal: number; proteinG: number; items: Bi }[]
  rules: { tag: Bi; title: Bi; text: Bi }[]
  checkIns: { date: string; weightKg: number }[]
  targetKg: number
  signedBy?: string
  signedAt?: string
  sentToApp: boolean
  /** How it last went to the patient (v15.4). */
  sent?: PatientSendEvent
}

export type FoodGoal = "weight" | "muscle" | "bone" | "diabetes" | "other"
export type FoodPlanTemplate = {
  code: string
  nameEn: string
  nameAr: string
  goal: FoodGoal
  kcal: number
  proteinG: number
  patients: number
  tags: string[]
  active: boolean
}

export type ReportTarget = "doctor" | "insurer" | "patient"
export type ProgressReport = {
  planId: string
  /** The session the report covers (6 of 12). */
  atSession: number
  measures: string[]
  summary: Bi
  request?: { extraSessions: number; perWeek: number }
  signedBy: string
  code: string
  signedAt?: string
  sentTo: ReportTarget[]
  note?: string
  /** Every send to the patient (v15.4): channel, destination, link expiry, Nabdi app, when, who. */
  patientSends?: PatientSendEvent[]
}
