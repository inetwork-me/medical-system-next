import type { PatientSendEvent, SendChannel } from "@/lib/patient-send"
import type { Bi } from "@/lib/mock/bi"

/* Imaging (v14.0): scan centres / radiology. Separate from Lab; only the critical-call shape matches Lab's rule. */

export type Modality = "xr" | "ct" | "mr" | "us" | "mg" | "dx" | "fl" | "nm"
export const MODALITIES: Modality[] = ["ct", "mr", "xr", "us", "mg", "dx", "fl", "nm"]

export type ExamStatus = "ordered" | "checked_in" | "scanning" | "to_report" | "to_sign" | "reported" | "rescan" | "cancelled"
export type Priority = "stat" | "routine"
export type Sex = "male" | "female"

/** Worklist status of a whole order (the most urgent step any of its exams is at). */
export type OrderStatus = "to_scan" | "to_report" | "to_sign" | "reported" | "rescan" | "cancelled"

/** Finding flag: Normal (muted) · Mild (info) · Abnormal (warning) · Critical (destructive). */
export type FindingFlag = "normal" | "mild" | "abnormal" | "critical"

export type RescanReason = "moved" | "position" | "prep" | "metal" | "side"
export const RESCAN_REASONS: RescanReason[] = ["moved", "position", "prep", "metal", "side"]

export type Series = { label: Bi; count: number; thumb: string }

/** One row of a structured report: a template section (Lungs, Pleura …) or a finding line (Midline shift 3 mm). */
export type ReportSection = {
  key: string
  /** Sub-heading the rows are grouped under ("CT brain · bone and bleed"); one group when absent. */
  group?: Bi
  name: Bi
  /** What the radiologist wrote (empty = still to write). */
  text: Bi
  flag?: FindingFlag
  /** Derived from the flag, kept for the brief's shape. */
  abnormal?: boolean
  unit?: string
  /** Where (side, level, lobe). */
  where?: Bi
  /** What normal looks like ("None", "0", "Clear"). */
  normal?: Bi
  /** The same finding on the last scan ("First scan", "0"). */
  previous?: Bi
}

export type StructuredReport = {
  templateId: string
  sections: ReportSection[]
  impression: Bi
  /** Staff key of who drafted it. */
  draftBy: string
  signedBy?: string
  submittedAt?: string
}

/** Same shape as Lab's critical call: who was told, when, read back, the doctor's instruction. */
export type CriticalFinding = {
  text: Bi
  /** When the radiologist found it (the call-by clock starts here: +30 min). */
  foundAt: string
  calledTo?: string
  calledAt?: string
  how?: "phone" | "inPerson" | "secureMessage"
  readBack?: boolean
  action?: string
  loggedBy?: string
}

export type ImagingExam = {
  /** "IMG-0142-01" (order no + exam no). */
  id: string
  catalogId: string
  modality: Modality
  bodyPart: Bi
  side?: "left" | "right" | "both"
  contrast: boolean
  scannerId: string
  status: ExamStatus
  checkedInAt?: string
  startedAt?: string
  /** Scan finished (images in PACS). */
  scannedAt?: string
  reportedAt?: string
  signedAt?: string
  /** Report due (STAT / routine report time from the catalog). */
  dueAt?: string
  series: Series[]
  doseMSv?: number
  technologist?: string
  report?: StructuredReport
  critical?: CriticalFinding
  rescan?: { reason: RescanReason; at: string; by: string; note?: Bi }
  /** Partner centre exams come back as a PDF attachment. */
  partnerPdf?: string
}

export type ImgPatient = {
  /** Core Patients id, when the patient has a file there. */
  patientId?: string
  initials: string
  name: Bi
  mrn: string
  sex: Sex
  ageMonths: number
  payer?: Bi
  medicines?: Bi
  allergies?: Bi
  conditions?: Bi
  contact?: { phone: string; relation: Bi }
  email?: string
  /** Last kidney test (eGFR) on file: contrast needs one from the last 3 months. */
  kidney?: { at: string; egfr: number }
}

/** Report destinations (v15.4): one patient channel (SMS · WhatsApp · Email · Printed) + the Nabdi app, the ordering doctor's inbox, the PACS link. */
export type ImgChannel = SendChannel | "app" | "doctor" | "pacs"

export type ImgEventKind = "ordered" | "checkedIn" | "metal" | "dose" | "pregnancy" | "contrast" | "allergy" | "started" | "scanned" | "reported" | "submitted" | "critical" | "signed" | "sent" | "rescan" | "cd"

export type ImgEvent = { at: string; kind: ImgEventKind; by?: string; note?: Bi; tone?: "info" | "warning" | "destructive" }

export type ImagingOrder = {
  /** "IMG-0142" */
  id: string
  patient: ImgPatient
  /** Core patient id (same as patient.patientId; kept for the brief's shape). */
  patientId?: string
  /** Doctors key. */
  orderedBy: string
  clinicId: string
  priority: Priority
  exams: ImagingExam[]
  createdAt: string
  diagnosisIcd10?: string
  diagnosis?: Bi
  note?: Bi
  /** Scan-queue ticket while waiting (C-07…). */
  ticket?: string
  queuedAt?: string
  /** Prep tags on the scan queue card ("Fasted 6 h"). */
  prep?: Bi[]
  events: ImgEvent[]
  verifyCode: string
  sentAt?: string
  /** Reading-queue flag the radiologist set when the exam came in (critical overrides). */
  readFlag?: "compare" | "suspicious" | "normal"
  /** Note typed when signing (printed on the report). */
  signNote?: string
  /** Where the report went (Sign & send, Send report): the patient's channel, the Nabdi app, the doctor's inbox, PACS. */
  sentVia?: ImgChannel[]
  /** Every send to the patient (v15.4): channel, destination, link expiry, Nabdi app, when, who. */
  patientSends?: PatientSendEvent[]
}

export type ScannerStatus = "ready" | "busy" | "down" | "maintenance" | "cleaning"

export type Scanner = {
  /** "CT-1" */
  id: string
  modality: Modality
  model: string
  room: Bi
  status: ScannerStatus
  /** Partner centre: the exam is sent out, the report comes back as a PDF. */
  partner?: boolean
  /** "1.5T", "3T" (rooms list in Add exam). */
  strength?: string
}

export type CatalogExam = {
  /** "MR-345" */
  code: string
  nameEn: string
  nameAr: string
  modality: Modality
  bodyPart: Bi
  contrast: boolean
  slotMin: number
  position: Bi
  needsSafetyForm: boolean
  routineReportH: number
  statReportH: number
  /** SAR before VAT. */
  price: number
  sbsCode: string
  template: string
  sedationUnderAge?: number
  maxWeightKg?: number
  repeatWithinDays?: number
  /** Prep shown in the catalog and on New scan order ("Fast 4 h · kidney test"). */
  prep?: Bi
  /** Prep dot tone in the catalog: none (muted), prep (warning), safety (info). */
  prepTone?: "none" | "prep" | "safety"
  active: boolean
  /** Who can have it (Add exam · step 2). */
  groups?: { group: "adults" | "children"; sex: "both" | "female" | "male"; from: number; to?: number }[]
  /** Scanner rooms it can run in ("any" = any free scanner of the type). */
  rooms?: string[]
  /** Added in this session. */
  custom?: boolean
}
