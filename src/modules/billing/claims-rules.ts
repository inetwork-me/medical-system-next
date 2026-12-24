import { CLAIM_FILTERS, type ApiClaimFilter, type ApiClaimRow } from "../../lib/api/billing-claims.ts"

/** The `?filter=` of a link; anything unknown shows all. */
export const claimFilterOf = (value: string | null): ApiClaimFilter => CLAIM_FILTERS.find((f) => f === value) ?? "all"

export type ClaimDetail = { kind: "reason" | "part" | "needsPreauth" } | { kind: "review" | "approved" | "paid" | "asked"; at: string }

/** What stands under the status: the reason, the sent, answered or paid day, the approved part, or who must be asked. Null when there is nothing to say. */
export function claimDetail(c: ApiClaimRow): ClaimDetail | null {
  switch (c.status) {
    case "rejected":
      return c.reason ? { kind: "reason" } : null
    case "review":
      return c.submitted_at ? { kind: "review", at: c.submitted_at } : null
    case "approved":
      return c.paid_at ? { kind: "paid", at: c.paid_at } : c.answered_at ? { kind: "approved", at: c.answered_at } : null
    case "part":
      return { kind: "part" }
    case "needsPreauth":
      return c.preauth_requested_at ? { kind: "asked", at: c.preauth_requested_at } : { kind: "needsPreauth" }
    default:
      return null
  }
}

/** The invoice page opens for who reads invoices, and for the Claims role, which opens an invoice from its claim only (D247). */
export const mayReadInvoice = (holds: (permission: string) => boolean) => holds("billing.invoices.view") || holds("billing.invoices.view_from_claim")

/** The one action of a row. Cards on a phone (`compact`) hold Fix & resend only, as in the design. */
export function claimAction(c: ApiClaimRow, may: { edit: boolean; openInvoice: boolean; compact: boolean }): "fix" | "ask" | "view" | null {
  if (c.status === "rejected" && may.edit) return "fix"
  if (may.compact) return null
  if (c.status === "needsPreauth" && may.edit && !c.preauth_requested_at) return "ask"
  return may.openInvoice ? "view" : null
}
