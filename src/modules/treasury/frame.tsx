"use client"

import * as React from "react"

import { can } from "@/lib/permissions"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useShifts } from "./store"
import { useVoucherFigures } from "./cash-store"
import { useRequestFigures } from "./checks-store"
import { useQueue } from "./ledger/store"

export { MobilePageBar } from "@/modules/stock/frame"

export const TREASURY_HREF = "/treasury"
export const SHIFTS_HREF = "/treasury/shifts"
export const VOUCHERS_HREF = "/treasury/vouchers"
export const DEPOSITS_HREF = "/treasury/deposits"
export const CUSTODY_HREF = "/treasury/custody"
export const RECON_HREF = "/treasury/reconciliation"
export const REQUESTS_HREF = "/treasury/requests"
export const LEDGER_HREF = "/treasury/ledger"
export const REPORTS_HREF = "/treasury/reports"
export const ledgerHref = (account: string, period: string) => `${LEDGER_HREF}?account=${account}&period=${period}`
export const shiftHref = (id: string) => `/treasury/shifts/shift?id=${encodeURIComponent(id)}`

/** Who may do what in Treasury (Settings › Roles and access): Create (shifts, vouchers, deposits), Edit, Approve, Export. */
export const treasuryCan = (action: "create" | "edit" | "approve" | "export") => can("treasury", action)

/** Tab counts: shifts to review (handed over, not yet accepted), vouchers to approve, requests waiting, entries that need posting. */
export function useTabCounts() {
  const shifts = useShifts()
  return {
    shifts: shifts.filter((s) => s.status === "handedOver").length,
    vouchers: useVoucherFigures().toApprove,
    requests: useRequestFigures().waiting,
    ledger: useQueue().length,
  }
}

/**
 * Treasury module frame (every tab): tabs Overview · Shifts 2 · Vouchers 3 · Deposits · Custody · Reconciliation ·
 * Requests 5 · Ledger · Reports, with the tab's actions at the end of the row (md–lg: under the tabs; mobile: the tabs scroll,
 * then the actions as full-width buttons).
 */
export function TreasuryFrame({ actions, children }: { actions?: React.ReactNode; children?: React.ReactNode }) {
  const c = useTabCounts()
  return (
    <PageContainer>
      <PageHeader
        mobileTabsFirst
        tabs={<ModuleTabsNav module="treasury" counts={{ shifts: c.shifts || undefined, vouchers: c.vouchers || undefined, requests: c.requests || undefined, ledger: c.ledger || undefined }} />}
        actions={actions}
      />
      {children}
    </PageContainer>
  )
}
