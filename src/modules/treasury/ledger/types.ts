import type { Bi } from "@/lib/mock/bi"
import type { CostCentre } from "./accounts"

/* v15.1 · General ledger data (brief §2). Amounts are SAR with 2 decimals; dates are ISO Gregorian. */

export type SourceType = "shift" | "invoice" | "payment" | "voucher" | "receipt" | "deposit" | "custody" | "sale" | "stock" | "manual" | "opening" | "reversal" | "discount"
export type EntryStatus = "draft" | "pending" | "posted" | "reversed" | "rejected"
export type ManualType = "adjustment" | "opening" | "accrual" | "correction"

export type JournalLine = { accountCode: string; costCentre?: CostCentre; debit: number; credit: number; memo?: Bi }

export type JournalEntry = {
  /** JE-YYMM-NNNN */
  id: string
  date: string
  /** Accounting period: the Gregorian month "2026-11" (the official fiscal and ZATCA period). */
  period: string
  source: { type: SourceType; id?: string }
  description: Bi
  lines: JournalLine[]
  status: EntryStatus
  createdBy: string
  approvedBy?: string
  /** "2026-11-01 10:42" */
  postedAt?: string
  reversalOf?: string
  reversedBy?: string
  /** The printed description when it says more than the screen ("Paid out · lab reagents, Gulf Diagnostics"). */
  printDescription?: Bi
  /** Source caption on the ledger ("Confirmed · bank ref 88214"); otherwise built from the source and who posted it. */
  caption?: Bi
  manualType?: ManualType
  /** Why it was reversed, or why it was rejected. */
  reason?: string
  /** A late document posted to the next open period. */
  lateNote?: Bi
}

export type Period = { month: string; status: "open" | "closed"; closedBy?: string; closedAt?: string }

export type ExportFormat = "pdf" | "xlsx" | "csv"
export type LedgerExport = {
  code: string
  accounts: string[]
  period: string
  format: ExportFormat
  language: "ar" | "en" | "both"
  hash: string
  by: string
  at: string
  pages?: number
}
