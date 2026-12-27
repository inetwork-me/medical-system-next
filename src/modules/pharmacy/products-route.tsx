"use client"

import { useAuthMode } from "@/components/shell/session"
import { ProductPage } from "./product-page"
import { PharmacyProductPageLive } from "./product-page-live"
import { PharmacyProducts } from "./products"
import { PharmacyProductsLive } from "./products-live"

/** Pharmacy · Products: the group's real products on the API session, the design's sample products in the sample build. */
export function PharmacyProductsRoute() {
  return useAuthMode() === "api" ? <PharmacyProductsLive /> : <PharmacyProducts />
}

/** Pharmacy · one product: the real one on the API session, the sample one in the sample build. */
export function PharmacyProductPageRoute() {
  return useAuthMode() === "api" ? <PharmacyProductPageLive /> : <ProductPage />
}
