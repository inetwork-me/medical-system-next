import { SESSION_USER } from "@/lib/mock/shell"
import { CENTER, BILL_USERS, type BillUser, type BillUserKey } from "./data"

/*
 * Who is signed in, as Billing sees it. Every "you" in the module — "Waiting for you", "CEO · you", "Your turn",
 * whose national ID goes to Nafath, who recorded a payment or uploaded a paper — comes from here, matched by the
 * session's e-mail against the center's users. When the auth API lands, replace `sessionEmail()` with the signed-in
 * user from the session (and BILL_USERS with the users table); nothing else changes.
 */

const sessionEmail = () => SESSION_USER.email

/** The signed-in user's record, or undefined when the session isn't one of the center's users. */
export function currentUser(): (BillUser & { key: BillUserKey }) | undefined {
  const email = sessionEmail().toLowerCase()
  const key = (Object.keys(BILL_USERS) as BillUserKey[]).find((k) => BILL_USERS[k].email?.toLowerCase() === email)
  return key ? { ...BILL_USERS[key], key } : undefined
}

export const currentUserId = () => currentUser()?.id

/** Hook form (components); same source as currentUser(). */
export function useBillUser() {
  return currentUser()
}

/** The signatory a new contract routes to: the signed-in user when they're an authorized signatory, else the center's. */
export function signatoryFor(): BillUserKey {
  const me = currentUser()
  return me?.signatory ? me.key : CENTER.signatory
}
