import { can, type PermAction } from "@/lib/permissions"

/**
 * Physiotherapy permissions (Settings › Roles, module "physiotherapy"): doctors refer and create plans (Create);
 * reception checks in; therapists run sessions, write notes, prescribe and log red flags (Edit); senior therapists
 * sign notes and progress reports and send them, the dietitian signs food plans (Approve); Export for lists and PDFs.
 */
export type PtAction = "view" | "create" | "checkIn" | "session" | "write" | "redFlag" | "prescribe" | "sign" | "send" | "foodSign" | "library" | "export"

const MAP: Record<PtAction, PermAction> = {
  view: "view",
  create: "create",
  checkIn: "edit",
  session: "edit",
  write: "edit",
  redFlag: "edit",
  prescribe: "edit",
  sign: "approve",
  send: "approve",
  foodSign: "approve",
  library: "edit",
  export: "export",
}

export const ptCan = (a: PtAction) => can("physiotherapy", MAP[a])
