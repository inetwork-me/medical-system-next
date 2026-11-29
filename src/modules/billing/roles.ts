import type { ContractKind } from "./data"
import { can, type PermAction } from "@/lib/permissions"

/**
 * Billing permissions (brief §4):
 * - reception records payments and sends invoices;
 * - the billing team manages claims (submit, fix, ask for pre-auth);
 * - the finance manager manages insurers and their agreements (papers, partner and insurer contracts);
 * - only the authorized signatory (CEO / medical director) signs for the center;
 * Contracts are with partners and insurers only; contracts with the people the center hires live in the HR module.
 * "lead" is the demo role: every permission. Signing also needs the signed-in user to be an authorized signatory and
 * the next signer (session.ts) — the role alone never signs for someone else.
 */
export type BillRole = "reception" | "billing" | "finance" | "signatory" | "lead"

export const BILL_ROLES: BillRole[] = ["lead", "reception", "billing", "finance", "signatory"]

export type BillAction =
  | "viewMoney"
  | "collect"
  | "sendInvoice"
  | "claims"
  | "insurers"
  | "upload"
  | "draftPartner"
  | "draftInsurer"
  | "sign"
  | "allContracts"
  | "export"
  /** Issue a credit note (refunds up to the approval limit). */
  | "creditNote"
  /** Approve refunds over the limit (finance manager). */
  | "approveRefund"
  /** New invoice by hand (the billing team and the finance manager). */
  | "newInvoice"

const MATRIX: Record<Exclude<BillRole, "lead">, BillAction[]> = {
  reception: ["viewMoney", "collect", "sendInvoice", "creditNote"],
  billing: ["viewMoney", "sendInvoice", "claims", "export", "newInvoice"],
  finance: ["viewMoney", "insurers", "upload", "draftPartner", "draftInsurer", "allContracts", "export", "creditNote", "approveRefund", "newInvoice"],
  signatory: ["viewMoney", "sign", "allContracts", "export"],
}

/** The permission-matrix action each billing action needs (Settings › Roles and access); the module role narrows it further. */
const PERM: Record<BillAction, PermAction> = {
  viewMoney: "view",
  allContracts: "view",
  collect: "create",
  sendInvoice: "create",
  upload: "create",
  draftPartner: "create",
  draftInsurer: "create",
  creditNote: "create",
  newInvoice: "create",
  claims: "edit",
  insurers: "edit",
  sign: "approve",
  approveRefund: "approve",
  export: "export",
}

export function billCan(role: BillRole, action: BillAction): boolean {
  if (!can("billing", PERM[action])) return false
  if (role === "lead") return true
  return MATRIX[role].includes(action)
}

const BILL_TABS = ["overview", "invoices", "claims", "insurers", "contracts"]

/** Which module tabs a role sees: every Billing role sees all five (the actions inside narrow by role); others none. */
export const roleTabs = (role: BillRole): string[] => (BILL_ROLES.includes(role) ? BILL_TABS : [])

/** Can this role draft a contract of that kind? (the finance manager: partners and insurers) */
export const canDraft = (role: BillRole, kind: ContractKind) => billCan(role, kind === "partner" ? "draftPartner" : "draftInsurer")
