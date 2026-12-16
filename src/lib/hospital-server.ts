import { cache } from "react"
import { headers } from "next/headers"

import { isOwnerHost, tenantFromHost } from "@/lib/api/tenant"
import type { ApiPublicHospital, PublicHospitalAnswer } from "@/lib/api/hospital.ts"
import { authMode } from "@/lib/auth-mode"
import { brandingFromApi, NO_BRANDING } from "@/lib/hospital-branding"
import { STATIC_EXPORT } from "@/lib/static"
import { TENANT_DEFAULT, type Tenant } from "@/lib/tenant"

/**
 * The hospital for the page being rendered, on the server (D103): the sign-in pages and the page title. The hospital is the
 * web address the browser opened; the call goes to the API's public endpoint with that tenant. The answer is cached for a minute
 * (the API caches it as well), so a sign-in page view costs no extra wait. The sample build (HIS_AUTH_MODE=mock, the static
 * export) keeps the sample hospital. If the API does not answer, the page shows Nabdi and the sample tile, never a made-up name.
 */
async function load(): Promise<Tenant> {
  if (STATIC_EXPORT || authMode() === "mock") return TENANT_DEFAULT
  const none: Tenant = { ...TENANT_DEFAULT, nameEn: "", nameAr: "", shortName: NO_BRANDING.short, logoUrl: undefined }
  const base = process.env.HIS_API_URL
  const sub = tenantFromHost((await headers()).get("host"))
  // The owner address belongs to Nabdi, not to a hospital.
  if (!base || !sub || isOwnerHost((await headers()).get("host"))) return none
  try {
    const res = await fetch(new URL("/api/public/hospital", base), {
      headers: { "x-tenant-subdomain": sub, accept: "application/json" },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) return none
    const h: ApiPublicHospital = ((await res.json()) as PublicHospitalAnswer).data
    const b = brandingFromApi(h)
    return { ...TENANT_DEFAULT, nameEn: b.name.en, nameAr: b.name.ar, shortName: b.short, logoUrl: b.logo }
  } catch {
    return none
  }
}

export const getServerTenant = cache(load)
