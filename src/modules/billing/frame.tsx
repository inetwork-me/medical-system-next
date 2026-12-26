"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { EmptyState } from "@/components/ds/states"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useSampleData } from "@/components/shell/session"
import { holdsPermission } from "@/lib/permissions"
import { invoiceCounts, claimCounts, contractCounts } from "./counts"
import { billingTabs } from "./insurers-rules"
import { roleTabs } from "./roles"
import { useBatchSent, useBillRole, useClaims, useContracts, useInvoices } from "./store"

/** Tab counts (brief §2): unpaid invoices · claims to fix · contracts to sign. */
export function useTabCounts() {
  const inv = invoiceCounts(useInvoices())
  const cl = claimCounts(useClaims(), useBatchSent())
  const ct = contractCounts(useContracts())
  return { invoices: inv.unpaid, claims: cl.toFix, contracts: ct.toSign }
}

/** The tabs the signed-in session may open, from the permissions it holds. */
const sessionTabs = () => billingTabs(holdsPermission)

/**
 * Billing module frame (every module tab): tabs Overview · Invoices 9 · Claims 8 · Insurers · Contracts 4 with the
 * tab's actions at the end of the row (md–lg: under the tabs). Mobile: the tabs (scrolling, no counts), then the
 * actions as equal full-width buttons. Tabs the signed-in role can't open are hidden and show a "no access" state.
 * The tab counts are sample numbers: shown in `mock` mode only, none in `api` mode until those tabs run on the API (D49).
 * In `api` mode the tabs follow the session's permissions, not the demo role.
 */
export function BillingFrame({
  tab,
  actions,
  children,
  invoicesCount,
  claimsCount,
  contractsCount,
  denied,
}: {
  tab: string
  actions?: React.ReactNode
  children?: React.ReactNode
  /** The real unpaid-invoice count from the API: on an API session only real counts are shown; replaces the sample count in the sample build. */
  invoicesCount?: number
  /** The real count of claims to fix, from the Claims tab. */
  claimsCount?: number
  /** The real count of contracts that wait for a signature, from the Contracts tab. */
  contractsCount?: number
  /** The session lacks the permission for this tab (API sessions): show the "no access" state. */
  denied?: boolean
}) {
  const t = useTranslations("billing.frame")
  const sampleMode = useSampleData()
  const sample = useTabCounts()
  const real = { ...(invoicesCount === undefined ? {} : { invoices: invoicesCount }), ...(claimsCount === undefined ? {} : { claims: claimsCount }), ...(contractsCount === undefined ? {} : { contracts: contractsCount }) }
  const counts = sampleMode ? { ...sample, ...real } : Object.keys(real).length > 0 ? real : undefined
  const role = useBillRole()
  const allowed = sampleMode ? roleTabs(role) : sessionTabs()
  const ok = allowed.includes(tab) && !denied
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="billing" only={allowed} counts={counts} />} actions={ok ? actions : undefined} />
      {ok ? (
        children
      ) : (
        <div className="rounded-xl border bg-card">
          <EmptyState icon="lock" title={t("noAccess")} description={t("noAccessText")} className="py-16" />
        </div>
      )}
    </PageContainer>
  )
}
