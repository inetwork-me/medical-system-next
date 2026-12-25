import type { ApiInsurerCard } from "../../lib/api/billing-insurers.ts"
import { mayReadContracts } from "./contracts-rules.ts"

/** Cards in name order, in the language on the screen. */
export function sortInsurers(rows: ApiInsurerCard[], locale: string): ApiInsurerCard[] {
  const name = (i: ApiInsurerCard) => (locale === "ar" ? i.name.ar : i.name.en)
  return [...rows].sort((a, b) => name(a).localeCompare(name(b), locale))
}

/**
 * The Billing tabs a session on the API may open: Overview and Invoices need the invoice permission, Claims, Insurers and Contracts
 * their own (a doctor reads only the contract with them).
 */
export function billingTabs(holds: (permission: string) => boolean): string[] {
  const tabs: string[] = []
  if (holds("billing.invoices.view")) tabs.push("overview", "invoices")
  if (holds("billing.claims.view")) tabs.push("claims")
  if (holds("billing.insurers.view")) tabs.push("insurers")
  if (mayReadContracts(holds)) tabs.push("contracts")
  return tabs
}
