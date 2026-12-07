import { api } from "./client.ts"

/** Patients > Reports (PAT-14): the index of the patient reports (docs/api/patients-reports.md in the API repo). */

export type ApiPatientReportKey = "activity" | "registrations" | "stay" | "visits" | "duplicates" | "incomplete"

export type ApiPatientReport = { key: ApiPatientReportKey }

export const listPatientReports = (signal?: AbortSignal) => api.get<{ data: ApiPatientReport[] }>("/api/patients/reports", { signal })
