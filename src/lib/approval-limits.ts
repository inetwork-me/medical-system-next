"use client"

import * as React from "react"

/**
 * Approval limits (Settings › Roles and access › Approval limits, v12.1). Per branch, editable, every change audited
 * by the Settings screen. Requests raised in Billing and Sales route to the lowest role whose limit covers them.
 */

export type LimitRole = "cashier" | "treasurer" | "branchManager" | "financeManager"
export const LIMIT_ROLES: LimitRole[] = ["cashier", "treasurer", "branchManager", "financeManager"]
export type LimitRequest = "discount" | "voucher" | "refund" | "cancelReceipt" | "reprint" | "handover"
export const LIMIT_REQUESTS: LimitRequest[] = ["discount", "voucher", "refund", "cancelReceipt", "reprint", "handover"]

/**
 * One cell: `none` (—), `any`, `yes`, `asks` (can only ask), a percentage cap, an SAR cap, a copy count
 * (reprints: "2 copies" for the cashier, "3rd copy on" for the treasurer), or the handover forms.
 */
export type Limit =
  | { kind: "none" }
  | { kind: "any" }
  | { kind: "yes" }
  | { kind: "asks" }
  | { kind: "pct"; value: number }
  | { kind: "sar"; value: number }
  | { kind: "copies"; value: number }
  | { kind: "fromCopy"; value: number }
  | { kind: "noteOver"; value: number }
  | { kind: "acceptReturn" }
  | { kind: "writeOffUpTo"; value: number }

export type Limits = Record<LimitRequest, Record<LimitRole, Limit>>

export const DEFAULT_LIMITS: Limits = {
  discount: { cashier: { kind: "pct", value: 5 }, treasurer: { kind: "pct", value: 15 }, branchManager: { kind: "pct", value: 20 }, financeManager: { kind: "any" } },
  voucher: { cashier: { kind: "none" }, treasurer: { kind: "none" }, branchManager: { kind: "sar", value: 1000 }, financeManager: { kind: "any" } },
  refund: { cashier: { kind: "none" }, treasurer: { kind: "sar", value: 500 }, branchManager: { kind: "sar", value: 500 }, financeManager: { kind: "any" } },
  cancelReceipt: { cashier: { kind: "asks" }, treasurer: { kind: "yes" }, branchManager: { kind: "yes" }, financeManager: { kind: "yes" } },
  reprint: { cashier: { kind: "copies", value: 2 }, treasurer: { kind: "fromCopy", value: 3 }, branchManager: { kind: "yes" }, financeManager: { kind: "yes" } },
  handover: { cashier: { kind: "noteOver", value: 100 }, treasurer: { kind: "acceptReturn" }, branchManager: { kind: "writeOffUpTo", value: 200 }, financeManager: { kind: "any" } },
}

/* ------------------------------------------------------------------ per-branch store (session) */

type State = Record<string, Limits>
const KEY = "ms.approvalLimits"
let state: State = {}
let loaded = false
const listeners = new Set<() => void>()
function load() {
  if (loaded || typeof window === "undefined") return
  loaded = true
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) state = JSON.parse(raw) as State
  } catch {}
}
function subscribe(l: () => void) {
  load()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const read = () => {
  load()
  return state
}
const EMPTY: State = {}

/** The working branch's limits (Olaya unless Settings picks another). */
export const limitsFor = (branch = "olaya"): Limits => read()[branch] ?? DEFAULT_LIMITS
export function useLimits(branch = "olaya"): Limits {
  const s = React.useSyncExternalStore(subscribe, read, () => EMPTY)
  return s[branch] ?? DEFAULT_LIMITS
}
export function setLimit(branch: string, req: LimitRequest, role: LimitRole, limit: Limit) {
  const cur = limitsFor(branch)
  state = { ...read(), [branch]: { ...cur, [req]: { ...cur[req], [role]: limit } } }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {}
  for (const l of listeners) l()
}

/* ------------------------------------------------------------------ routing */

const covers = (l: Limit, value: number) =>
  l.kind === "any" || l.kind === "yes" || (l.kind === "pct" && value <= l.value) || (l.kind === "sar" && value <= l.value) || (l.kind === "copies" && value <= l.value) || (l.kind === "fromCopy" && value >= l.value)

/**
 * Who decides a request: the lowest role whose limit covers `value` (discount %, SAR, or the copy number for reprints).
 * `cashier` means it needs no approval (a discount within 5%, a 1st or 2nd copy). When Treasury is hidden for the
 * branch, what the treasurer would decide goes to the branch manager.
 */
export function routeRequest(req: LimitRequest, value: number, opts: { treasury: boolean; branch?: string }): LimitRole {
  const l = limitsFor(opts.branch)[req]
  for (const role of LIMIT_ROLES) {
    if (role === "treasurer" && !opts.treasury) continue
    if (covers(l[role], value)) return role
  }
  return "financeManager"
}
