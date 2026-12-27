"use client"

import { useAuthMode } from "@/components/shell/session"
import { ProductPageLive } from "./product-live"
import { ProductPage, ProductsTab } from "./products"
import { ProductsTabLive } from "./products-live"

/** Stock · Products: the group's real products on the API session, the design's sample products in the sample build. */
export function ProductsRoute() {
  return useAuthMode() === "api" ? <ProductsTabLive /> : <ProductsTab />
}

/** Stock · Product page: a real product on the API session, the design's sample product in the sample build. */
export function ProductPageRoute() {
  return useAuthMode() === "api" ? <ProductPageLive /> : <ProductPage />
}
