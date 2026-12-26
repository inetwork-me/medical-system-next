"use client"

import * as React from "react"

import { ApiError, getApprovalLimits, saveApprovalLimit, type ApiApprovalLimits, type ApiLimitCell, type ApiLimitCells, type ApiLimitKind, type ApiLimitRequest, type ApiLimitRole } from "@/lib/api"
import { LIMIT_REQUESTS, LIMIT_ROLES, type Limit, type LimitRequest, type LimitRole, type Limits } from "@/lib/approval-limits"
import type { Bi } from "@/lib/mock/bi"
import { useAuthMode } from "@/components/shell/session"

const ROLE_KEY: Record<LimitRole, ApiLimitRole> = { cashier: "cashier", treasurer: "treasurer", branchManager: "branch_manager", financeManager: "finance" }
const REQUEST_KEY: Record<LimitRequest, ApiLimitRequest> = { discount: "discount", voucher: "voucher", refund: "refund", cancelReceipt: "cancel_receipt", reprint: "reprint", handover: "handover" }
const KIND_KEY: Record<Limit["kind"], ApiLimitKind> = {
  none: "none",
  any: "any",
  yes: "yes",
  asks: "asks",
  pct: "pct",
  sar: "sar",
  copies: "copies",
  fromCopy: "from_copy",
  noteOver: "note_over",
  acceptReturn: "accept_return",
  writeOffUpTo: "write_off_up_to",
}

export type RequestLimits = Record<LimitRole, Limit>

function toLimit(c: ApiLimitCell): Limit {
  const value = c.value ?? 0
  switch (c.kind) {
    case "pct":
    case "sar":
    case "copies":
      return { kind: c.kind, value }
    case "from_copy":
      return { kind: "fromCopy", value }
    case "note_over":
      return { kind: "noteOver", value }
    case "write_off_up_to":
      return { kind: "writeOffUpTo", value }
    case "accept_return":
      return { kind: "acceptReturn" }
    default:
      return { kind: c.kind }
  }
}
const toRequest = (cells: ApiLimitCells) => Object.fromEntries(LIMIT_ROLES.map((r) => [r, toLimit(cells[ROLE_KEY[r]])])) as RequestLimits
const toCells = (l: RequestLimits) => {
  const cell = (x: Limit): ApiLimitCell => ({ kind: KIND_KEY[x.kind], value: "value" in x ? x.value : null })
  return Object.fromEntries(LIMIT_ROLES.map((r) => [ROLE_KEY[r], cell(l[r])])) as ApiLimitCells
}
function toLimits(data: ApiApprovalLimits): Limits | null {
  const by = new Map(data.requests.map((r) => [r.request, r.limits]))
  const out: Partial<Limits> = {}
  for (const q of LIMIT_REQUESTS) {
    const cells = by.get(REQUEST_KEY[q])
    if (!cells) return null
    out[q] = toRequest(cells)
  }
  return out as Limits
}

export type LimitFieldError = "errValue" | "errPct" | "errOrder"
const FIELD_ERROR: Record<string, LimitFieldError> = { value_required: "errValue", pct_over_100: "errPct", below_previous: "errOrder" }
export type LimitSaveResult = { ok: true } | { ok: false; errors: Partial<Record<LimitRole, LimitFieldError>> }

export type LimitSource = {
  branches: { key: string; name: Bi }[]
  /** The branch shown; empty until the first answer. */
  branch: string
  pick: (branch: string) => void
  state: "loading" | "error" | "ready"
  limits: Limits | null
  reload: () => void
  save: (request: LimitRequest, next: RequestLimits) => Promise<LimitSaveResult>
}

/**
 * The Approval limits card on the real session: one GET for the first branch when the page opens, one more for each branch the first time
 * it is picked. A save answers with the request's limits, so nothing is loaded again. Null in the sample build.
 */
export function useLimitSource(): LimitSource | null {
  const live = useAuthMode() === "api"
  const [branches, setBranches] = React.useState<LimitSource["branches"]>([])
  const [branch, setBranch] = React.useState("")
  const [byBranch, setByBranch] = React.useState<Record<string, Limits>>({})
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const limits = byBranch[branch] ?? null
  const needed = live && limits === null

  React.useEffect(() => {
    if (!needed) return
    const ctl = new AbortController()
    getApprovalLimits(branch ? Number(branch) : undefined, ctl.signal).then(
      ({ data }) => {
        if (ctl.signal.aborted) return
        const got = toLimits(data)
        if (!got) {
          setFailed(true)
          return
        }
        const key = String(data.branch_id)
        setBranches(data.branches.map((x) => ({ key: String(x.id), name: { en: x.name_en, ar: x.name_ar } })))
        setByBranch((all) => ({ ...all, [key]: got }))
        setBranch(key)
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [needed, branch, attempt])

  const pick = React.useCallback((key: string) => {
    setFailed(false)
    setBranch(key)
  }, [])
  const reload = React.useCallback(() => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }, [])

  const save = React.useCallback(
    async (request: LimitRequest, next: RequestLimits): Promise<LimitSaveResult> => {
      try {
        const { data } = await saveApprovalLimit(Number(branch), REQUEST_KEY[request], toCells(next))
        setByBranch((all) => (all[branch] ? { ...all, [branch]: { ...all[branch], [request]: toRequest(data.limits) } } : all))
        return { ok: true }
      } catch (e) {
        const errors: Partial<Record<LimitRole, LimitFieldError>> = {}
        if (e instanceof ApiError && e.fieldErrors) {
          for (const r of LIMIT_ROLES) {
            const code = e.fieldErrors[`limits.${ROLE_KEY[r]}`]?.[0]
            const known = code ? FIELD_ERROR[code] : undefined
            if (known) errors[r] = known
          }
        }
        return { ok: false, errors }
      }
    },
    [branch]
  )

  if (!live) return null
  return { branches, branch, pick, state: limits ? "ready" : failed ? "error" : "loading", limits, reload, save }
}
