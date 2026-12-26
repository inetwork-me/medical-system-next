"use client"

import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { PRODUCTS_HREF } from "./frame"
import { ProductPage, ProductsTab } from "./products"
import { ProductsTabLive } from "./products-live"

/** Stock · Products: the group's real products on the API session, the design's sample products in the sample build. */
export function ProductsRoute() {
  return useAuthMode() === "api" ? <ProductsTabLive /> : <ProductsTab />
}

/** The product page is not on the API yet: a real session is told so and sent back to the list, never shown a sample product. */
function ProductPageLater() {
  const t = useTranslations("stock.products")
  const tc = useTranslations("common.availability")
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="box"
          title={tc("notAvailable")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={PRODUCTS_HREF}>{t("title")}</Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}

export function ProductPageRoute() {
  return useAuthMode() === "api" ? <ProductPageLater /> : <ProductPage />
}
