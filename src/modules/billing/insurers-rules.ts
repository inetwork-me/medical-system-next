import type { ApiInsurerCard, ApiInsurerStatus } from "../../lib/api/billing-insurers.ts"
import { mayReadContracts } from "./contracts-rules.ts"
import type { InsurerStatus } from "./data.ts"

/** The badge of each status the API gives. */
export const INSURER_BADGE: Record<ApiInsurerStatus, InsurerStatus> = { active: "active", ending: "ending", unsigned: "awaitingSignature", ended: "ended" }

/** Cards in name order, in the language on the screen. */
export function sortInsurers(rows: ApiInsurerCard[], locale: string): ApiInsurerCard[] {
  const name = (i: ApiInsurerCard) => (locale === "ar" ? i.name.ar : i.name.en)
  return [...rows].sort((a, b) => name(a).localeCompare(name(b), locale))
}

/**
 * The Billing tabs a session on the API may open: Invoices needs the invoice permission, Overview that one and its own (HR and doctors hold
 * only the second and see just Contracts), Claims, Insurers and Contracts their own (a doctor reads only the contract with them).
 */
export function billingTabs(holds: (permission: string) => boolean): string[] {
  const tabs: string[] = []
  if (holds("billing.overview.view") && holds("billing.invoices.view")) tabs.push("overview")
  if (holds("billing.invoices.view")) tabs.push("invoices")
  if (holds("billing.claims.view")) tabs.push("claims")
  if (holds("billing.insurers.view")) tabs.push("insurers")
  if (mayReadContracts(holds)) tabs.push("contracts")
  return tabs
}
