import type { Bi } from "@/lib/mock/bi"
import { org, ORG_DEFAULT, type OrgIdentity } from "@/lib/org"

/**
 * v15.3 · The tenant: the hospital that licenses Nabdi. Nabdi owns and runs the system (product name, version, licence,
 * support, copyright); the tenant's logo and name show next to Nabdi in the sidebar, rail, More sheet and auth pages, and
 * everything the hospital prints or sends to patients keeps the hospital's identity.
 *
 * One record for the whole app. Name, short name and logo are the ones Settings › General › Identity edits (lib/org), so a
 * save there reaches the sidebar, rail and More sheet straight away; the licence id and branch count belong to Nabdi's
 * licence and aren't editable by the hospital.
 */
export type Tenant = {
  nameEn: string
  nameAr: string
  /** "Al Noor" / «النور»: the SMS sender and the browser title. */
  shortName: Bi
  /** Uploaded SVG/PNG (data URL); the teal fallback tile shows when there's none. */
  logoUrl?: string
  licenceId: string
  branches: number
}

const LICENCE = { licenceId: "NB-LIC-2026-0142", branches: 3 }

const fromOrg = (o: OrgIdentity): Tenant => ({
  nameEn: o.name.en,
  nameAr: o.name.ar,
  shortName: o.short,
  logoUrl: o.logo,
  ...LICENCE,
})

/** The tenant as saved (defaults on the server and before any change). */
export const tenant = (): Tenant => fromOrg(org())
/** Server-side default (metadata, auth pages): no saved settings there. */
export const TENANT_DEFAULT: Tenant = fromOrg(ORG_DEFAULT)

export const tenantName = (t: Tenant, locale: string) => (locale === "ar" ? t.nameAr : t.nameEn)
export const tenantShort = (t: Tenant, locale: string) => (locale === "ar" ? t.shortName.ar : t.shortName.en)
