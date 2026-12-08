import type { FlowDef } from "./logic"
import { PATIENTS_FLOWS } from "@/modules/patients/flows"
import { APPOINTMENTS_FLOWS } from "@/modules/appointments/flows"
import { DOCTORS_FLOWS } from "@/modules/doctors/flows"
import { CLINICS_FLOWS } from "@/modules/clinics/flows"
import { RECORDS_FLOWS } from "@/modules/records/flows"
import { LABS_FLOWS } from "@/modules/labs/flows"
import { IMAGING_FLOWS } from "@/modules/imaging/flows"
import { PHYSIO_FLOWS } from "@/modules/physiotherapy/flows"
import { HOME_CARE_FLOWS } from "@/modules/home-care/flows"
import { BILLING_FLOWS } from "@/modules/billing/flows"
import { SALES_FLOWS } from "@/modules/sales/flows"
import { PHARMACY_FLOWS } from "@/modules/pharmacy/flows"
import { TREASURY_FLOWS } from "@/modules/treasury/flows"
import { STOCK_FLOWS } from "@/modules/stock/flows"
import { REPORTS_FLOWS } from "@/modules/reports/flows"
import { MESSAGES_FLOWS } from "@/modules/messages/flows"
import { SETTINGS_FLOWS } from "@/modules/settings/flows"

/*
 * Every guided workflow, in nav order. Each module owns its list in `src/modules/<module>/flows.ts`; add one import and one
 * spread here per module (one line each, so modules can be added in parallel). See docs/flows.md.
 */
export const FLOWS: FlowDef[] = [
  ...PATIENTS_FLOWS,
  ...APPOINTMENTS_FLOWS,
  ...DOCTORS_FLOWS,
  ...CLINICS_FLOWS,
  ...RECORDS_FLOWS,
  ...LABS_FLOWS,
  ...IMAGING_FLOWS,
  ...PHYSIO_FLOWS,
  ...HOME_CARE_FLOWS,
  ...BILLING_FLOWS,
  ...SALES_FLOWS,
  ...PHARMACY_FLOWS,
  ...TREASURY_FLOWS,
  ...STOCK_FLOWS,
  ...REPORTS_FLOWS,
  ...MESSAGES_FLOWS,
  ...SETTINGS_FLOWS,
]

export const flowById = (id: string) => FLOWS.find((f) => f.id === id)
