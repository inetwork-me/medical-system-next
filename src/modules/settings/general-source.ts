"use client"

import * as React from "react"

import { ApiError, getOrganisation, putOrganisation, uploadOrganisationLogo, type ApiOrganisation, type OrganisationInput } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { setOrgBranding, type OrgIdentity } from "@/lib/org"
import type { Bi } from "@/lib/mock/bi"
import { saveOrg, useBranches, useOrg, writeAudit } from "./store"

/** A branch the Main branch select offers: the key is what the select holds. */
export type MainBranchOption = { key: string; name: Bi; city: Bi }

export type SaveResult = { ok: true } | { ok: false; kind: "invalid" | "logo_type" | "logo_small" | "logo_failed" | "failed" }

export type GeneralSource = {
  /** The centre as saved. */
  saved: OrgIdentity
  /** The branches that are Open. */
  branches: MainBranchOption[]
  state: "loading" | "error" | "ready"
  reload: () => void
  live: boolean
  /** Save the fields, and the new logo when one was chosen (it waits for this call, like every other field). */
  save: (next: OrgIdentity, logo: File | null) => Promise<SaveResult>
}

const LABELS: Record<string, string> = {
  name: "name", short: "short name", cr: "commercial registration", vat: "VAT number", moh: "MOH licence", mohExpires: "licence expiry",
  cchi: "CCHI accreditation", nphies: "NPHIES provider ID", phone: "phone", email: "email", website: "website", mainBranch: "main branch",
}

const EMPTY: OrgIdentity = {
  name: { en: "", ar: "" }, short: { en: "", ar: "" }, cr: "", vat: "", moh: "", mohExpires: "", cchi: "", nphies: "", phone: "", email: "", website: "", mainBranch: "",
}

function toIdentity(o: ApiOrganisation): OrgIdentity {
  const main = o.branches.find((b) => b.id === o.main_branch_id)
  return {
    name: { en: o.name_en, ar: o.name_ar },
    short: { en: o.short_en, ar: o.short_ar },
    cr: o.cr,
    vat: o.vat,
    moh: o.moh,
    mohExpires: o.moh_expires,
    cchi: o.cchi,
    nphies: o.nphies,
    phone: o.phone,
    email: o.email,
    website: o.website,
    mainBranch: main?.key ?? "",
    logo: o.logo_url ?? undefined,
  }
}

function toInput(f: OrgIdentity, branches: ApiOrganisation["branches"]): OrganisationInput {
  return {
    name_en: f.name.en,
    name_ar: f.name.ar,
    short_en: f.short.en,
    short_ar: f.short.ar,
    cr: f.cr,
    vat: f.vat,
    moh: f.moh,
    moh_expires: f.mohExpires,
    cchi: f.cchi,
    nphies: f.nphies,
    phone: f.phone,
    email: f.email,
    website: f.website,
    main_branch_id: branches.find((b) => b.key === f.mainBranch)?.id ?? null,
  }
}

/**
 * The General page's data. On the real session (`api`) one GET fills the page; a save answers with the whole page, so
 * nothing is reloaded. In the sample build (`mock`) the centre and the branches come from the Settings store.
 */
export function useGeneralSource(): GeneralSource {
  const mode = useAuthMode()
  const mockSaved = useOrg()
  const mockBranches = useBranches()

  const [page, setPage] = React.useState<ApiOrganisation | null>(null)
  const [state, setState] = React.useState<"loading" | "error" | "ready">(mode === "api" ? "loading" : "ready")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (mode !== "api") return
    const ctl = new AbortController()
    getOrganisation(ctl.signal).then(
      (res) => {
        setPage(res.data)
        setState("ready")
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setState("error")
      }
    )
    return () => ctl.abort()
  }, [mode, attempt])

  const reload = React.useCallback(() => {
    setState("loading")
    setAttempt((n) => n + 1)
  }, [])

  const live = mode === "api"
  const saved = React.useMemo(() => (live ? (page ? toIdentity(page) : EMPTY) : mockSaved), [live, page, mockSaved])
  const branches = React.useMemo<MainBranchOption[]>(
    () =>
      live
        ? (page?.branches ?? []).map((b) => ({ key: b.key, name: { en: b.name_en, ar: b.name_ar }, city: { en: b.city ?? "", ar: b.city ?? "" } }))
        : mockBranches.filter((b) => b.status === "open").map((b) => ({ key: b.key, name: b.name, city: b.city })),
    [live, page, mockBranches]
  )

  const save = React.useCallback(
    async (next: OrgIdentity, logo: File | null): Promise<SaveResult> => {
      if (!live) {
        const changed = (Object.keys(next) as (keyof OrgIdentity)[]).filter((k) => k !== "logo" && JSON.stringify(next[k]) !== JSON.stringify(mockSaved[k]))
        saveOrg(next)
        if (changed.length) writeAudit({ what: { en: `Changed the ${changed.map((k) => LABELS[k]).join(", ")}`, ar: `غيّر بيانات المنشأة (${changed.length})` }, where: "general" })
        if (logo) writeAudit({ what: { en: "Uploaded a new logo", ar: "رفع شعار جديد" }, where: "general" })
        return { ok: true }
      }
      let current = page
      try {
        if (logo) current = (await uploadOrganisationLogo(logo)).data
      } catch (e) {
        const codes = e instanceof ApiError ? (e.fieldErrors?.logo ?? []) : []
        if (codes.includes("logo_type")) return { ok: false, kind: "logo_type" }
        if (codes.includes("logo_too_small")) return { ok: false, kind: "logo_small" }
        return { ok: false, kind: "logo_failed" }
      }
      try {
        const res = await putOrganisation(toInput(next, current?.branches ?? []))
        setPage(res.data)
        saveOrg({ ...toIdentity(res.data), logo: undefined })
        // The sidebar and rail show the saved name and logo straight away (D103).
        setOrgBranding({ name: { en: res.data.name_en, ar: res.data.name_ar || res.data.name_en }, short: { en: res.data.short_en || res.data.name_en, ar: res.data.short_ar || res.data.name_ar || res.data.name_en }, logo: res.data.logo_url ?? undefined })
        return { ok: true }
      } catch (e) {
        if (current && current !== page) setPage(current)
        return { ok: false, kind: e instanceof ApiError && e.status === 422 ? "invalid" : "failed" }
      }
    },
    [live, page, mockSaved]
  )

  return { saved, branches, state, reload, live, save }
}
