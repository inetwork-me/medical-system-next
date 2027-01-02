/**
 * The Patients tabs a session on the API may open: Reports needs the view permission of Reports (all branches or own), Payments is
 * Billing's data and needs the invoice permission.
 */
export function patientsTabsFor(holds: (permission: string) => boolean): string[] {
  const tabs = ["list"]
  if (holds("reports.view") || holds("reports.view.own")) tabs.push("reports")
  if (holds("billing.invoices.view")) tabs.push("payments")
  return tabs
}
