/**
 * Treasury rules (brief v12.0 · Rules). Pure functions: the store and the screens use the same ones, so the numbers agree
 * on every screen (the Counter 2 shortfall is SAR 180 on Overview, Shifts, Handover and the Accept dialog).
 */

export type Method = "cash" | "mada" | "card" | "applePay" | "transfer"
export type MovementType = "sale" | "invoicePayment" | "voucher" | "transfer" | "deposit" | "custody" | "refund" | "float"

/** The cash count's rows, as the design counts them (SAR 1 covers riyal coins and halalas). */
export const NOTES = [500, 100, 50, 10, 5, 1] as const
export type NoteCount = { note: number; count: number }

export const round2 = (n: number) => Math.round(n * 100) / 100

/** Cash counted from the note breakdown. */
export const countedFrom = (byNote: NoteCount[]) => round2(byNote.reduce((n, x) => n + x.note * x.count, 0))

/**
 * Expected cash = float + cash sales + cash on invoices + cash receipts − cash paid out.
 * Every part is passed in, so the Handover page can show each line of the sum.
 */
export type ExpectedParts = { float: number; cashSales: number; cashInvoices: number; cashReceipts: number; paidOut: number }
export const expectedCash = (p: ExpectedParts) => round2(p.float + p.cashSales + p.cashInvoices + p.cashReceipts - p.paidOut)

/** Counted − expected: negative is a shortfall, positive an overage. */
export const difference = (counted: number, expected: number) => round2(counted - expected)

/** Over this (SAR, either way), the cashier must leave a note and the treasurer decides what happens to it. */
export const NOTE_OVER = 100
export const needsNote = (diff: number) => Math.abs(diff) > NOTE_OVER

/** What the treasurer does with a shortfall. */
export type ShortfallDecision = "charge" | "writeOff" | "lookInto"

/** Vouchers: up to SAR 1,000 the branch manager approves; over it, the finance manager. */
export const VOUCHER_LIMIT = 1000
export type Approver = "branchManager" | "financeManager"
export const voucherApprover = (amount: number): Approver => (amount > VOUCHER_LIMIT ? "financeManager" : "branchManager")

/** Discounts: the treasurer approves up to 15%; over that, the finance manager. */
export const DISCOUNT_LIMIT_PCT = 15
export const discountPct = (amount: number, total: number) => (total > 0 ? Math.round((amount / total) * 1000) / 10 : 0)
export const discountApprover = (pct: number): "treasurer" | "financeManager" => (pct > DISCOUNT_LIMIT_PCT ? "financeManager" : "treasurer")

/** Reprints: below this many copies they're only logged; above, someone approves. */
export const REPRINT_LIMIT = 2

/** mada settles the next working day; other schemes the same day. */
export const settlesNextDay = (provider: string) => /mada/i.test(provider)

/** Custody: what's left to return or account for. */
export const custodyLeft = (amount: number, spent: number) => round2(amount - spent)
