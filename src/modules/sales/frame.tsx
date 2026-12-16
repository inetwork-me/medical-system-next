"use client"

import * as React from "react"

import { can } from "@/lib/permissions"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { withDelta } from "@/modules/stock/rules"
import { useRequests } from "@/modules/treasury/checks-store"
import { ONLINE_TO_PACK, ORDERS, PAST_RECEIPTS, PHARMACY, PRESCRIPTIONS } from "./data"
import { isOpenOnline, isWaiting } from "./rules"
import { applyCancelledReceipt, useOrders, usePrescriptions } from "./store"

export { MobilePageBar } from "@/modules/stock/frame"

export const COUNTER_HREF = "/sales/counter"
export const PHARMACY_HREF = "/sales/pharmacy"
export const ORDERS_HREF = "/sales/orders"
export const SUBS_HREF = "/sales/subscriptions"
export const ACCOUNTS_HREF = "/sales/accounts"
export const OFFERS_HREF = "/sales/offers"
export const rxHref = (id: string) => `/sales/pharmacy/dispense?rx=${encodeURIComponent(id)}`
export const orderHref = (id: string) => `/sales/orders/order?id=${encodeURIComponent(id)}`
export const subHref = (id: string) => `/sales/subscriptions/subscription?id=${encodeURIComponent(id)}`
export const accountHref = (id: string) => `/sales/accounts/account?id=${encodeURIComponent(id)}`

/** Who may do what in Sales (Settings › Roles and access): Create (sales, dispensing, orders), Edit, Approve, Export. */
export const salesCan = (action: "create" | "edit" | "approve" | "export") => can("sales", action)

const SEED_WAITING = PRESCRIPTIONS.filter(isWaiting).length
const SEED_TO_PACK = ORDERS.filter(isOpenOnline).length

/** Prescriptions waiting (queue tile and tab count): the design's day figure, moved by this session's dispensing. */
export function usePharmacyFigures() {
  const rx = usePrescriptions()
  const waitingNow = rx.filter(isWaiting).length
  const readyNow = rx.filter((r) => r.status === "ready").length
  const handedNow = rx.filter((r) => r.status === "handedOver").length
  const seedReady = PRESCRIPTIONS.filter((r) => r.status === "ready").length
  const seedHanded = PRESCRIPTIONS.filter((r) => r.status === "handedOver").length
  const pendingNow = rx.filter((r) => r.approval && r.items.some((i) => i.needsApproval)).length
  const seedPending = PRESCRIPTIONS.filter((r) => r.approval && r.items.some((i) => i.needsApproval)).length
  return {
    waiting: withDelta(PHARMACY.waiting, waitingNow, SEED_WAITING),
    ready: withDelta(PHARMACY.ready, readyNow, seedReady),
    dispensed: withDelta(PHARMACY.dispensedToday, handedNow, seedHanded),
    approvals: withDelta(PHARMACY.approvals, pendingNow, seedPending),
  }
}
/** Online orders not packed (tab count "Orders 5"). */
export function useToPack() {
  const open = useOrders().filter(isOpenOnline).length
  return withDelta(ONLINE_TO_PACK, open, SEED_TO_PACK)
}

/**
 * Sales module frame (every tab): tabs Overview · Counter · Pharmacy 9 · Orders 5 · Subscriptions · Business accounts ·
 * Offers and loyalty, with the tab's actions at the end of the row (md–lg: under the tabs; mobile: the tabs scroll, then
 * the actions as full-width buttons).
 */
export function SalesFrame({ actions, children }: { actions?: React.ReactNode; children?: React.ReactNode }) {
  useApplyCancels()
  const ph = usePharmacyFigures()
  const toPack = useToPack()
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="sales" counts={{ pharmacy: ph.waiting || undefined, orders: toPack || undefined }} />} actions={actions} />
      {children}
    </PageContainer>
  )
}

/**
 * v12.1: a receipt cancellation approved in Treasury (or by the branch manager) brings its items back on the shelf once;
 * the receipt stays in the log, marked cancelled. Runs on every Sales tab.
 */
function useApplyCancels() {
  const requests = useRequests()
  const orders = useOrders()
  React.useEffect(() => {
    for (const r of requests) {
      if (r.type !== "cancelReceipt" || r.status !== "approved" || r.source !== "sales") continue
      const past = PAST_RECEIPTS.find((x) => x.id === r.target)
      const order = orders.find((o) => o.id === r.target)
      const items = past ? [{ productId: past.productId, qty: past.qty }] : (order?.lines ?? []).filter((l) => l.productId).map((l) => ({ productId: l.productId!, qty: l.qty }))
      applyCancelledReceipt(r.id, r.target, items)
    }
  }, [requests, orders])
}
