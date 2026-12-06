import { can, type PermAction } from "@/lib/permissions"

/**
 * Imaging permissions (Settings › Roles, module "imaging"): doctors order (Create); technologists check in, scan,
 * ask for rescans and write drafts (Edit); radiologists sign and send reports (Approve = `imaging.sign`); Export for
 * lists and PDFs. Logging a critical call is open to whoever writes the report (Edit), like Lab's rule.
 */
export type ImgAction = "view" | "order" | "scan" | "write" | "logCall" | "sign" | "send" | "catalog" | "export"

const MAP: Record<ImgAction, PermAction> = {
  view: "view",
  order: "create",
  scan: "edit",
  write: "edit",
  logCall: "edit",
  sign: "approve",
  send: "approve",
  catalog: "edit",
  export: "export",
}

export const imgCan = (a: ImgAction) => can("imaging", MAP[a])
