"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { isTabEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { useOpenOrders } from "./open-orders"
import { isPoOpen } from "./rules"
import { usePurchaseOrders } from "./store"

export const PRODUCTS_HREF = "/stock/products"
export const PURCHASING_HREF = "/stock/purchasing"
export const productHref = (id: string) => `/stock/products/product?id=${encodeURIComponent(id)}`
export const poHref = (id: string) => `/stock/purchasing/order?id=${encodeURIComponent(id)}`

/** Who may do what in Stock (Settings › Roles and access): Create (orders, transfers, counts, products), Edit, Approve, Export. */
export const stockCan = (action: "create" | "edit" | "approve" | "export") => can("stock", action)

/** Tab counts (design): Purchasing = open purchase orders. On the API session the page gives the number, or it is asked for (kept for a minute). */
function useTabCounts(known: number | null | undefined) {
  const sample = usePurchaseOrders().filter(isPoOpen).length
  const live = useAuthMode() === "api"
  const asked = useOpenOrders(live && known === undefined && isTabEnabled("stock", "purchasing"))
  return { purchasing: (live ? (known ?? asked) : sample) || undefined }
}

/**
 * Stock module frame (every tab): tabs Overview · Products · Batches and expiry · Transfers · Counts · Purchasing 4 ·
 * Suppliers, with the tab's actions at the end of the row (md–lg: under the tabs; mobile: the tabs scroll, then the
 * actions as equal full-width buttons). `openOrders` is the tab's number where the page knows it, null while it loads.
 */
export function StockFrame({ actions, openOrders, children }: { actions?: React.ReactNode; openOrders?: number | null; children?: React.ReactNode }) {
  const counts = useTabCounts(openOrders)
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="stock" counts={counts} />} actions={actions} />
      {children}
    </PageContainer>
  )
}

/** Mobile app bar of an inner page: back · title · ⋯ (the page's actions as a sheet). Replaces the app bar below md. */
export function MobilePageBar({ back, title, menuTitle, items }: { back: string; title: React.ReactNode; menuTitle?: React.ReactNode; items?: ActionItem[] }) {
  const t = useTranslations("stock.actions")
  const th = useTranslations("shell.header")
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={back} aria-label={th("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
      {!!items?.length && (
        <ActionMenu
          title={menuTitle ?? title}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[items]}
        />
      )}
    </div>
  )
}
