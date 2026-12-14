import { CRITICAL_CALL_MIN, IMG_NOW, KIDNEY_TEST_DAYS, OTHER_TODAY, addMins, minsBetween } from "./data"
import type { Bi } from "@/lib/mock/bi"
import type { CriticalFinding, ImagingExam, ImagingOrder, ImgChannel, ImgEvent, OrderStatus, RescanReason, ReportSection, Series } from "./types"
import type { PatientSendEvent } from "@/lib/patient-send"

/**
 * Imaging status machine. Every change to an order goes through one of these pure steps; the store only applies
 * the result. A step can refuse (Sign & send with an uncalled critical finding), and the caller shows why.
 */
export type Step = { ok: true; order: ImagingOrder } | { ok: false; reason: "critical" | "nothing" | "empty" | "notScanned" }

const SCANNABLE = new Set(["ordered", "checked_in", "rescan"])
export const isActive = (e: ImagingExam) => e.status !== "cancelled"
export const toScan = (e: ImagingExam) => e.status === "ordered" || e.status === "checked_in" || e.status === "rescan" || e.status === "scanning"
export const canStart = (e: ImagingExam) => SCANNABLE.has(e.status)
export const canWrite = (e: ImagingExam) => e.status === "scanning" || e.status === "to_report"

/** The order's worklist status: the most urgent step any of its exams is at. */
export function orderStatus(o: ImagingOrder): OrderStatus {
  const ex = o.exams.filter(isActive)
  if (!ex.length) return "cancelled"
  if (ex.some((e) => e.status === "rescan")) return "rescan"
  if (ex.some((e) => e.status === "to_sign")) return "to_sign"
  if (ex.some((e) => e.status === "to_report")) return "to_report"
  if (ex.some(toScan)) return "to_scan"
  return "reported"
}

export type WorklistFilter = "all" | "toScan" | "toReport" | "toSign" | "reported"
export function inFilter(o: ImagingOrder, f: WorklistFilter) {
  const s = orderStatus(o)
  if (f === "all") return s !== "cancelled"
  if (f === "toScan") return s === "to_scan" || s === "rescan"
  if (f === "toReport") return s === "to_report"
  if (f === "toSign") return s === "to_sign"
  return s === "reported"
}

/** Today's counts: the live sample orders plus the rest of the day (64 · 12 · 18 · 9 · 25 in the design). */
export function dayCounts(orders: ImagingOrder[]) {
  const n = (f: WorklistFilter) => orders.filter((o) => inFilter(o, f)).length
  const toScan = n("toScan") + OTHER_TODAY.toScan
  const toReport = n("toReport") + OTHER_TODAY.toReport
  const toSign = n("toSign") + OTHER_TODAY.toSign
  const reported = n("reported") + OTHER_TODAY.reported
  return {
    all: toScan + toReport + toSign + reported,
    toScan,
    toScanStat: orders.filter((o) => inFilter(o, "toScan") && o.priority === "stat").length + OTHER_TODAY.toScanStat,
    toReport,
    toSign,
    reported,
  }
}

/** Uncalled critical findings, with the call-by deadline (found + 30 min). */
export function uncalledCriticals(o: ImagingOrder) {
  return o.exams
    .filter((e) => isActive(e) && e.critical && !e.critical.calledAt)
    .map((e) => ({ exam: e, finding: e.critical!, deadline: addMins(e.critical!.foundAt, CRITICAL_CALL_MIN) }))
}
export const criticals = (o: ImagingOrder) => o.exams.filter((e) => isActive(e) && e.critical)
/** Minutes left to the deadline (negative = late). */
export const minsToDeadline = (deadline: string, now = IMG_NOW) => -minsBetween(deadline, now)

/** Patients waiting in the scan queue (checked in, ticket), STAT first then oldest. */
export function scanQueue(orders: ImagingOrder[]) {
  return orders
    .filter((o) => o.ticket && o.queuedAt && o.exams.some((e) => e.status === "checked_in" || e.status === "rescan"))
    .sort((a, z) => (a.priority === z.priority ? a.queuedAt!.localeCompare(z.queuedAt!) : a.priority === "stat" ? -1 : 1))
}

/** Reading queue: orders waiting for a radiologist to read and sign, STAT first then oldest. */
export function readingQueue(orders: ImagingOrder[]) {
  return orders
    .filter((o) => orderStatus(o) === "to_sign")
    .sort((a, z) => (a.priority === z.priority ? readyAt(a).localeCompare(readyAt(z)) : a.priority === "stat" ? -1 : 1))
}
/** When the exam came into the reading queue (the report draft time, else the end of the scan). */
export const readyAt = (o: ImagingOrder) =>
  o.exams
    .filter((e) => e.status === "to_sign")
    .map((e) => e.reportedAt ?? e.scannedAt ?? o.createdAt)
    .sort()
    .at(-1) ?? o.createdAt

export type ReadFlag = "critical" | "compare" | "suspicious" | "normal"
export function readFlag(o: ImagingOrder): ReadFlag {
  if (criticals(o).length) return "critical"
  if (o.readFlag) return o.readFlag
  const abnormal = o.exams.some((e) => e.report?.sections.some((s) => s.flag === "abnormal" || s.flag === "critical"))
  return abnormal ? "suspicious" : "normal"
}

/** The 6 steps on the exam header: Ordered → Checked in → Scanned → Reported → Signed → Sent. */
export type StepKey = "ordered" | "checkedIn" | "scanned" | "reported" | "signed" | "sent"
export function stepper(o: ImagingOrder): { key: StepKey; at?: string; state: "done" | "now" | "todo" }[] {
  const ex = o.exams.filter(isActive)
  const first = (pick: (e: ImagingExam) => string | undefined) => ex.map(pick).filter(Boolean).sort()[0] as string | undefined
  const at: Record<StepKey, string | undefined> = {
    ordered: o.createdAt,
    checkedIn: first((e) => e.checkedInAt),
    scanned: first((e) => e.startedAt),
    reported: first((e) => e.reportedAt),
    signed: first((e) => e.signedAt),
    sent: o.sentAt,
  }
  const keys: StepKey[] = ["ordered", "checkedIn", "scanned", "reported", "signed", "sent"]
  let nowSet = false
  return keys.map((key) => {
    if (at[key]) return { key, at: at[key], state: "done" as const }
    if (!nowSet) {
      nowSet = true
      return { key, state: "now" as const }
    }
    return { key, state: "todo" as const }
  })
}

/** Contrast exam without a kidney test in the last 3 months (Check in warning). */
export function kidneyWarning(o: ImagingOrder, today = IMG_NOW.slice(0, 10)) {
  if (!o.exams.some((e) => isActive(e) && e.contrast && canStart(e))) return null
  const k = o.patient.kidney
  const days = k ? Math.round((Date.parse(today) - Date.parse(k.at)) / 86400000) : Infinity
  if (days <= KIDNEY_TEST_DAYS) return null
  return { months: k ? Math.round(days / 30) : null, egfr: k?.egfr ?? null }
}

/* ------------------------------------------------------------------ steps */

const mapExams = (o: ImagingOrder, ids: string[], f: (e: ImagingExam) => ImagingExam): ImagingOrder => ({
  ...o,
  exams: o.exams.map((e) => (ids.includes(e.id) ? f(e) : e)),
})
const withEvent = (o: ImagingOrder, e: ImgEvent): ImagingOrder => ({ ...o, events: [...o.events, e] })

export function checkIn(o: ImagingOrder, at: string, by: string, ticket: string, note?: Bi): Step {
  const ids = o.exams.filter((e) => e.status === "ordered").map((e) => e.id)
  if (!ids.length) return { ok: false, reason: "nothing" }
  const next = mapExams(o, ids, (e) => ({ ...e, status: "checked_in", checkedInAt: at }))
  return { ok: true, order: withEvent({ ...next, ticket, queuedAt: at }, { at, kind: "checkedIn", by, note }) }
}

/** Mock series a scan produces (the PACS adapter returns them; placeholders until PACS is connected). */
function seriesFor(e: ImagingExam): Series[] {
  const B = (en: string, ar: string) => ({ en, ar })
  switch (e.modality) {
    case "ct":
      return [
        { label: B("Axial", "محوري"), count: 180, thumb: "chest" },
        { label: B("Coronal", "تاجي"), count: 64, thumb: "coronal" },
      ]
    case "mr":
      return [
        { label: B("T1 sagittal", "T1 سهمي"), count: 24, thumb: "mri" },
        { label: B("T2 axial", "T2 محوري"), count: 30, thumb: "mri" },
      ]
    case "us":
      return [{ label: B("Grey scale", "رمادي"), count: 20, thumb: "us" }]
    case "mg":
      return [
        { label: B("CC · both", "CC · الجهتين"), count: 2, thumb: "mammo" },
        { label: B("MLO · both", "MLO · الجهتين"), count: 2, thumb: "mammo" },
      ]
    default:
      return [{ label: B("Frontal", "أمامي"), count: 2, thumb: "xray" }]
  }
}

export function startScan(o: ImagingOrder, ids: string[], tech: string, at: string, metalChecked: boolean): Step {
  const pick = o.exams.filter((e) => ids.includes(e.id) && canStart(e)).map((e) => e.id)
  if (!pick.length) return { ok: false, reason: "nothing" }
  let next = mapExams(o, pick, (e) => ({ ...e, status: "scanning", checkedInAt: e.checkedInAt ?? at, startedAt: at, technologist: tech, series: seriesFor(e), rescan: undefined }))
  // Off the scan queue once nothing is left to scan.
  if (!next.exams.some((e) => e.status === "checked_in" || e.status === "rescan")) next = { ...next, ticket: undefined, queuedAt: undefined }
  next = withEvent(next, { at, kind: "started", by: tech })
  if (metalChecked) next = withEvent(next, { at, kind: "metal", by: tech })
  return { ok: true, order: next }
}

export function requestRescan(o: ImagingOrder, examId: string, reason: RescanReason, at: string, by: string, ticket?: string): Step {
  const e = o.exams.find((x) => x.id === examId)
  if (!e) return { ok: false, reason: "empty" }
  const next = mapExams(o, [examId], (x) => ({ ...x, status: "rescan", rescan: { reason, at, by }, reportedAt: undefined, report: x.report ? { ...x.report, submittedAt: undefined } : x.report }))
  return { ok: true, order: withEvent(ticket ? { ...next, ticket, queuedAt: at } : next, { at, kind: "rescan", by, tone: "warning" }) }
}

export function saveDraft(o: ImagingOrder, examId: string, sections: ReportSection[], impression: Bi, by: string, templateId: string): Step {
  const e = o.exams.find((x) => x.id === examId)
  if (!e) return { ok: false, reason: "empty" }
  return { ok: true, order: mapExams(o, [examId], (x) => ({ ...x, report: { ...(x.report ?? { draftBy: by }), templateId, sections, impression, draftBy: x.report?.draftBy ?? by } })) }
}

/** Send to sign: the draft goes to the radiologist. A critical row starts the 30-minute call clock. */
export function submitReport(o: ImagingOrder, examId: string, at: string, by: string, criticalText?: Bi): Step {
  const e = o.exams.find((x) => x.id === examId)
  if (!e?.report) return { ok: false, reason: "empty" }
  if (!canWrite(e)) return { ok: false, reason: "notScanned" }
  const crit = e.report.sections.find((s) => s.flag === "critical")
  const critical: CriticalFinding | undefined = e.critical ?? (crit ? { text: criticalText ?? crit.name, foundAt: at } : undefined)
  let next = mapExams(o, [examId], (x) => ({ ...x, status: "to_sign", scannedAt: x.scannedAt ?? at, reportedAt: at, report: { ...x.report!, submittedAt: at }, critical }))
  next = withEvent(next, { at, kind: "submitted", by })
  if (critical && !e.critical) next = withEvent(next, { at, kind: "critical", by, tone: "destructive" })
  return { ok: true, order: next }
}

export function logCall(o: ImagingOrder, examId: string, call: Required<Pick<CriticalFinding, "calledTo" | "calledAt" | "how" | "readBack">> & { action?: string; loggedBy: string }): Step {
  const e = o.exams.find((x) => x.id === examId)
  if (!e?.critical) return { ok: false, reason: "empty" }
  const next = mapExams(o, [examId], (x) => ({ ...x, critical: { ...x.critical!, ...call } }))
  return { ok: true, order: withEvent(next, { at: call.calledAt, kind: "critical", by: call.loggedBy, tone: "destructive" }) }
}

/** Sign & send: every exam waiting for signature is signed. Refused while a critical finding isn't called in. */
/** The patient's part of a send (v15.4): the event to store and its history line. */
export type PatientSend = { event: PatientSendEvent; note: Bi }

const toPatient = (o: ImagingOrder, p: PatientSend, at: string, by: string, extra: ImgChannel[] = []): ImagingOrder =>
  withEvent(
    {
      ...o,
      sentAt: at,
      sentVia: [...new Set([...(o.sentVia ?? []), p.event.channel, ...(p.event.app ? (["app"] as ImgChannel[]) : []), ...extra])],
      patientSends: [...(o.patientSends ?? []), p.event],
    },
    { at, kind: "sent", by, note: p.note }
  )

export function sign(o: ImagingOrder, by: string, at: string, patient: PatientSend | null, note?: string): Step {
  const ids = o.exams.filter((e) => e.status === "to_sign").map((e) => e.id)
  if (!ids.length) return { ok: false, reason: "nothing" }
  if (uncalledCriticals(o).some((c) => ids.includes(c.exam.id))) return { ok: false, reason: "critical" }
  let next = mapExams(o, ids, (e) => ({ ...e, status: "reported", signedAt: at, report: e.report ? { ...e.report, signedBy: by } : e.report }))
  if (note) next = { ...next, signNote: note }
  next = withEvent(next, { at, kind: "signed", by })
  if (patient) next = toPatient(next, patient, at, by)
  return { ok: true, order: next }
}

export const signedCount = (o: ImagingOrder) => o.exams.filter((e) => e.status === "reported").length

/** Send report: the patient's channel (+ Nabdi app) and the doctor's inbox / PACS link (`via`). */
export function send(o: ImagingOrder, via: ImgChannel[], at: string, by: string, patient?: PatientSend): Step {
  if (!signedCount(o)) return { ok: false, reason: "nothing" }
  if (patient) return { ok: true, order: toPatient(o, patient, at, by, via) }
  return { ok: true, order: withEvent({ ...o, sentAt: at, sentVia: [...new Set([...(o.sentVia ?? []), ...via])] }, { at, kind: "sent", by }) }
}

export function copyToCd(o: ImagingOrder, at: string, by: string): Step {
  return { ok: true, order: withEvent(o, { at, kind: "cd", by }) }
}
