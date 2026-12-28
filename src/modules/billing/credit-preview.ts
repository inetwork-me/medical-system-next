import type { ApiInvoice, ApiRefundMethod } from "@/lib/api"

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/**
 * What crediting some lines of an invoice does, drawn live in the dialog from the invoice the server sent. It mirrors the server's rule
 * (App\Services\BillingCreditNotes::preview): the credit is the lines' amounts with VAT; the co-pay rule runs again on what is left, so the
 * patient's part is the old share minus the new share and the insurer's part is the rest; the refund is what the patient paid, less
 * refunds and refunds waiting for approval, above the new share, never below zero. The server decides the real numbers when it issues.
 */
export type CreditPreview = {
  total: number
  insurer: number
  patient: number
  before: { total: number; insurer: number; patient: number }
  after: { total: number; insurer: number; patient: number }
  paid: number
  refund: number
  owes: number
  /** The percentages only hold when no cap is involved before or after. */
  pctSplit: boolean
}

const CARD = ["mada", "card", "applepay"]

function shareOf(inv: ApiInvoice, total: number): number {
  // A business account pays all of it (SAL-07).
  if (inv.payer.account) return round2(total)
  if (inv.payer.key === "cash") return inv.payer.company ? 0 : round2(total)
  return round2(Math.min((total * inv.copay.pct) / 100, inv.copay.cap ?? Number.POSITIVE_INFINITY))
}

/** Positions of the lines an earlier credit note already reversed. */
export const creditedPositions = (inv: ApiInvoice): Set<number> => new Set(inv.credits.flatMap((c) => c.lines ?? []))

export function previewCredit(inv: ApiInvoice, positions: number[]): CreditPreview {
  const picked = inv.lines.filter((l) => positions.includes(l.position))
  const lines = round2(picked.reduce((s, l) => s + l.total, 0))
  // The paper of a business account names the company as the insurer, but the company owes the whole.
  const before = inv.payer.account ? { ...inv.totals.net, insurer: 0, patient: inv.totals.net.total } : inv.totals.net
  // A discount given before comes off the patient's share alone, as far as that share goes.
  const given = round2(inv.credits.reduce((s, c) => s + c.discount, 0))
  const linesLeft = round2(before.total + given - lines)
  const share = shareOf(inv, linesLeft)
  const kept = Math.min(given, share)
  const after = { total: round2(linesLeft - kept), insurer: round2(linesLeft - share), patient: round2(share - kept) }
  const total = kept < given ? round2(before.total - after.total) : lines
  const patient = round2(before.patient - after.patient)
  const pending = round2(inv.credits.reduce((s, c) => s + (c.pending ?? 0), 0))
  const paid = round2(inv.totals.paid - inv.totals.refunded - pending)
  const uncapped = (x: { total: number; patient: number }) => inv.payer.key !== "cash" && Math.abs(x.patient - (x.total * inv.copay.pct) / 100) < 0.01
  return {
    total,
    insurer: round2(total - patient),
    patient,
    before,
    after,
    paid,
    refund: round2(Math.max(0, paid - after.patient)),
    owes: round2(Math.max(0, after.patient - paid)),
    pctSplit: uncapped(before) && uncapped(after),
  }
}

/** Refund by: card only when a card payment exists (it goes back to the same card), then cash, bank transfer, or credit for the next visit. */
export function refundMethodsFor(inv: ApiInvoice): ApiRefundMethod[] {
  const card = inv.payments.some((p) => !p.cancelled && CARD.includes(p.method))
  const other = inv.payments.some((p) => !p.cancelled && !CARD.includes(p.method))
  return [...(card ? (["card"] as const) : []), ...(other || !card ? (["cash"] as const) : []), "transfer", "visitCredit"]
}

/** The scheme of the last card payment ("mada", "card", "applepay"), never digits. */
export const cardBrandOf = (inv: ApiInvoice): "mada" | "card" | "applepay" | null => {
  const p = [...inv.payments].reverse().find((x) => !x.cancelled && CARD.includes(x.method))
  return p ? (p.method as "mada" | "card" | "applepay") : null
}
