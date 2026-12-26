import type { ApiContractRow } from "../../lib/api/billing-contracts.ts"
import { draftableKinds } from "./templates-rules.ts"

/** The row's action: Sign (your turn, and you may sign), Renew (ending, and you draft that type), else Open. */
export function contractAction(c: Pick<ApiContractRow, "status" | "kind">, holds: (permission: string) => boolean): "sign" | "renew" | "open" {
  if (c.status === "awaitingYou" && holds("billing.contracts.sign")) return "sign"
  if (c.status === "ending" && draftableKinds(holds).includes(c.kind)) return "renew"
  return "open"
}

/** Every contract, or (a doctor) only the one with the signed-in user. */
export const mayReadContracts = (holds: (permission: string) => boolean) => holds("billing.contracts.view") || holds("billing.contracts.view.own")

/** The next page under the rows already shown; a contract that moved between the two reads is not shown twice. */
export function appendContractRows(shown: ApiContractRow[], next: ApiContractRow[]): ApiContractRow[] {
  const have = new Set(shown.map((r) => r.no))
  return [...shown, ...next.filter((r) => !have.has(r.no))]
}
