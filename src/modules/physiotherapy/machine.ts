import { PT_NOW, PT_TODAY, addDays, addMins, minsBetween } from "./data"
import type { MissReason, PlanOfCare, PlanStatus, ProgressReport, RedFlag, Session, SoapNote } from "./types"
import type { PatientSendEvent } from "@/lib/patient-send"

/*
 * Physiotherapy status machine (brief v15.0 §2). Pure functions: each step takes the current plan / session and returns
 * the next one, or a refusal the screen can explain. The store only applies what these return.
 */

export type Refusal = "empty" | "state" | "approval" | "paused" | "unsigned"
export type Step<T> = { ok: true; value: T } | { ok: false; reason: Refusal }
const ok = <T>(value: T): Step<T> => ({ ok: true, value })
const no = <T>(reason: Refusal): Step<T> => ({ ok: false, reason })

/* ------------------------------------------------------------------ plans */

/** Every N sessions (default 6) the plan needs a progress report before it goes on. */
export const reportDue = (p: PlanOfCare) => p.sessionsUsed > 0 && p.sessionsUsed - p.lastReportAt >= p.reportEvery

/** The plan's status: paused (red flag or by hand) wins, then a due report, then done / assessment / active. */
export function planStatus(p: PlanOfCare): PlanStatus {
  if (p.status === "discharged" || p.status === "completed") return p.status
  if (p.pausedReason) return "paused"
  if (reportDue(p)) return "needs_report"
  if (p.sessionsUsed >= p.sessionsPlanned) return "completed"
  if (p.sessionsUsed === 0) return "assessment"
  return "active"
}
/** The Plans list's Progress badge: Report due while a report is due, else what the therapist set. */
export const planProgress = (p: PlanOfCare) => (reportDue(p) ? "report_due" : p.progress === "report_due" ? "on_track" : p.progress)

/** Ending within the next 7 days. */
export const endsThisWeek = (p: PlanOfCare) => p.endDate >= PT_TODAY && p.endDate <= addDays(PT_TODAY, 7)

/** The insurer approved fewer sessions than this session's number (and nobody has asked for more yet). */
export function approvalShort(p: PlanOfCare | undefined, s: Pick<Session, "n">) {
  if (!p || p.approvedSessions === undefined || !p.insurer) return false
  return s.n > p.approvedSessions && !p.approvalRequested
}

export function pausePlan(p: PlanOfCare): Step<PlanOfCare> {
  if (p.pausedReason) return no("state")
  return ok({ ...p, pausedReason: "manual" })
}
/** Resume: clears a manual pause, or a red flag once the doctor has cleared the patient. */
export function resumePlan(p: PlanOfCare, at: string = PT_NOW): Step<PlanOfCare> {
  if (!p.pausedReason) return no("state")
  return ok({ ...p, pausedReason: undefined, redFlag: p.redFlag ? { ...p.redFlag, clearedAt: at } : undefined })
}
export function requestApproval(p: PlanOfCare): Step<PlanOfCare> {
  return ok({ ...p, approvalRequested: true })
}
/** Signing a progress report clears the flag until the next N sessions. */
export function signReport(p: PlanOfCare): Step<PlanOfCare> {
  if (!reportDue(p)) return no("state")
  return ok({ ...p, lastReportAt: p.sessionsUsed, progress: p.progress === "report_due" ? "on_track" : p.progress })
}

/* ------------------------------------------------------------------ sessions */

export type DayFilter = "all" | "checkedIn" | "notes" | "missed" | "done"
export function inFilter(s: Session, f: DayFilter) {
  if (f === "all") return true
  if (f === "checkedIn") return s.status === "checked_in"
  if (f === "notes") return s.status === "note_to_write"
  if (f === "missed") return s.status === "missed"
  return s.status === "done"
}
export function dayCounts(list: Session[]) {
  const c = { all: list.length, checkedIn: 0, notes: 0, notesLate: 0, missed: 0, done: 0, inSession: 0, upcoming: 0 }
  for (const s of list) {
    if (s.status === "checked_in") c.checkedIn++
    if (s.status === "note_to_write") {
      c.notes++
      if (s.start.slice(0, 10) < PT_TODAY) c.notesLate++
    }
    if (s.status === "missed") c.missed++
    if (s.status === "done") c.done++
    if (s.status === "in_session") c.inSession++
    if (s.status === "upcoming") c.upcoming++
  }
  return c
}
/** Upcoming and its start time has passed: can be marked as missed. */
export const overdue = (s: Session) => s.status === "upcoming" && minsBetween(s.start) > 10

export function checkIn(s: Session, at: string, ticket: string): Step<Session> {
  if (s.status !== "upcoming") return no("state")
  return ok({ ...s, status: "checked_in", checkedInAt: at, ticket })
}

export type StartInput = { at: string; therapistId: string; painBefore: number; done: string[]; todo: string[] }
/**
 * Start session: two identifiers checked, a tick per exercise for today (unticked ones stay "to do"), therapist,
 * time and pain before. Refused while the insurer hasn't approved this session number or the plan is paused.
 * The plan counts the session; every N sessions it now needs a progress report.
 */
export function startSession(s: Session, p: PlanOfCare, input: StartInput): Step<{ session: Session; plan: PlanOfCare }> {
  if (s.status !== "checked_in" && s.status !== "upcoming") return no("state")
  if (p.pausedReason) return no("paused")
  if (approvalShort(p, s)) return no("approval")
  return ok({
    session: { ...s, status: "in_session", checkedInAt: s.checkedInAt ?? input.at, startedAt: input.at, therapistId: input.therapistId, painBefore: input.painBefore, exercisesDone: input.done, exercisesTodo: input.todo },
    plan: { ...p, sessionsUsed: Math.max(p.sessionsUsed, s.n), therapistId: p.therapistId },
  })
}

/** Ends the session; it waits in "Notes to write" until the note is signed. */
export function endSession(s: Session, at: string = PT_NOW): Step<Session> {
  if (s.status !== "in_session") return no("state")
  return ok({ ...s, status: "note_to_write", endedAt: at })
}

export function saveDraft(s: Session, note: SoapNote): Step<Session> {
  if (s.status === "done") return no("state")
  return ok({ ...s, note })
}
/** A therapist without the sign permission sends the note to the senior therapist. */
export function submitNote(s: Session, note: SoapNote, at: string = PT_NOW): Step<Session> {
  if (s.status === "done") return no("state")
  return ok({ ...s, note: { ...note, submittedAt: at } })
}
/** Signing the SOAP note ends a running session and closes it (done). */
export function signNote(s: Session, note: SoapNote, by: string, at: string = PT_NOW): Step<Session> {
  if (s.status !== "in_session" && s.status !== "note_to_write") return no("state")
  if (!note.plan.trim()) return no("unsigned")
  return ok({ ...s, status: "done", endedAt: s.endedAt ?? at, note: { ...note, signedBy: by, signedAt: at } })
}

export function markMissed(s: Session, reason: MissReason, offered: string | undefined, toldDoctor: boolean, at: string = PT_NOW): Step<Session> {
  if (s.status !== "upcoming" && s.status !== "checked_in") return no("state")
  return ok({ ...s, status: "missed", missed: { reason, offered, toldDoctor, at } })
}

/** The next free slot offered after a miss (design: Sun 10:00). */
export function nextFreeSlot(from: string = PT_NOW) {
  let d = addDays(from, 1)
  // Fri / Sat are off.
  while ([5, 6].includes(new Date(`${d.slice(0, 10)}T12:00:00Z`).getUTCDay())) d = addDays(d, 1)
  return `${d.slice(0, 10)}T10:00`
}

/**
 * Report a red flag: stops the session (it waits for its note), logs the call with read-back and the doctor's
 * instruction, and pauses the plan until the patient is cleared.
 */
export function logRedFlag(s: Session, p: PlanOfCare, flag: Omit<RedFlag, "sessionId">): Step<{ session: Session; plan: PlanOfCare }> {
  if (s.status !== "in_session" && s.status !== "checked_in") return no("state")
  if (!flag.readBack) return no("state")
  return ok({
    session: { ...s, status: s.status === "in_session" ? "note_to_write" : "cancelled", endedAt: flag.foundAt },
    plan: { ...p, pausedReason: "red_flag", redFlag: { ...flag, sessionId: s.id } },
  })
}

/* ------------------------------------------------------------------ report */

export function sendReport(r: ProgressReport, to: ProgressReport["sentTo"], note?: string, at: string = PT_NOW, patient?: PatientSendEvent): ProgressReport {
  return { ...r, signedAt: r.signedAt ?? at, sentTo: [...new Set([...r.sentTo, ...to])], note: note ?? r.note, patientSends: patient ? [...(r.patientSends ?? []), patient] : r.patientSends }
}

/** First 2 sessions of a new plan: the next working days at the therapist's free time. */
export function firstSessions(planId: string, therapistId: string, firstAt: string, perWeek: number): Session[] {
  const gap = perWeek >= 3 ? 2 : 3
  let second = addDays(firstAt, gap)
  while ([5, 6].includes(new Date(`${second.slice(0, 10)}T12:00:00Z`).getUTCDay())) second = addDays(second, 1)
  return [firstAt, second].map((start, i) => ({ id: `${planId}-0${i + 1}`, planId, n: i + 1, therapistId, start, status: "upcoming", exercisesDone: [], exercisesTodo: [] }))
}

export const sessionEnds = (s: Session) => s.endedAt ?? addMins(s.startedAt ?? s.start, 45)
