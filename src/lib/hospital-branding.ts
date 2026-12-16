import type { Bi } from "@/lib/mock/bi"
import type { ApiPublicHospital } from "@/lib/api/hospital.ts"
import type { OrgBranding } from "@/lib/org"

/** The names fall back to English when the Arabic one is empty (a hospital that filled one language only). */
const bi = (en: string, ar: string): Bi => ({ en, ar: ar || en })

/** The server's answer as the identity the shell reads (lib/org). The short name falls back to the name. */
export function brandingFromApi(h: ApiPublicHospital): OrgBranding {
  const name = bi(h.name_en, h.name_ar)
  return {
    name,
    short: bi(h.short_en || h.name_en, h.short_ar || h.name_ar || h.short_en || h.name_en),
    logo: h.logo_url ?? undefined,
  }
}

/** No name and no logo: what a real session shows when the server could not answer, never the sample hospital. */
export const NO_BRANDING: OrgBranding = { name: { en: "", ar: "" }, short: { en: "", ar: "" } }
