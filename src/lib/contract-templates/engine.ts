import type { Bi } from "@/lib/mock/bi"

/*
 * The contract template engine, shared by every module that drafts contracts from templates (Billing partner and
 * insurer contracts today, HR employee contracts later). A module owns its library, its storage and its blanks; the
 * rules live here:
 * - a template has versions; only one is published at a time and new contracts use it;
 * - a contract stores the template id + the version it was made from, so signed contracts never change;
 * - editing a published template makes a new draft version (New version); publishing it archives the old one, which
 *   keeps the contracts signed on it;
 * - clauses are stored in Arabic and English.
 */

/** A clause in a template version. Placeholders like {price_list} are filled from the module's New contract form. */
export type TemplateClause = {
  key: string
  title: Bi
  text: Bi
  /** Locked in every contract: people drafting a contract can't remove or edit it. */
  locked: boolean
  /** Added in this version ("New" chip). */
  isNew?: boolean
  /** Highlight what changed since the previous version when the other side opens it. */
  showChanges?: boolean
}

export type TemplateVersion<User extends string = string> = {
  version: number
  status: "published" | "draft" | "archived"
  at: string
  by: User
  /** Signed contracts that stay on this (archived) version. */
  signedOn?: number
  /** Clauses added in this version (a draft can add to the published list). */
  extraClauses?: Bi[]
  /**
   * The version's clauses as the template editor keeps them (title + text in Arabic and English, lock, flags). Missing
   * on versions never opened in the editor: they're built from the template's clause titles.
   */
  clauses?: TemplateClause[]
  /** Drafts: the version it started from, and when it was last saved (ISO). */
  basedOn?: number
  savedAt?: string
}

export type ContractTemplate<Kind extends string = string, User extends string = string> = {
  id: string
  kind: Kind
  name: Bi
  /** The Terms card's subtitle in New contract ("CCHI provider template · you can edit"). */
  basis?: Bi
  clauses: Bi[]
  placeholders: string[]
  languages: "both" | "ar" | "en"
  firstSigner: "party" | "center"
  /** Contracts made from the published version. */
  usedIn: number
  versions: TemplateVersion<User>[]
  /** Copied from another template (Duplicate / New template "start from"). */
  copyOf?: string
}

type AnyTemplate = ContractTemplate<string, string>

export const publishedVersion = <T extends AnyTemplate>(t: T): T["versions"][number] | undefined => t.versions.find((v) => v.status === "published")
export const draftVersion = <T extends AnyTemplate>(t: T): T["versions"][number] | undefined => t.versions.find((v) => v.status === "draft")

/** The clause titles of a version: its own clauses when the editor has them, else the template's titles + additions. */
export function clausesOfVersion(t: AnyTemplate, version: number): Bi[] {
  const v = t.versions.find((x) => x.version === version)
  if (v?.clauses) return v.clauses.map((c) => c.title)
  return [...t.clauses, ...(v?.extraClauses ?? [])]
}

const keyOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "clause"

/** A version's clauses with their text; versions never opened in the editor take `texts` (by English title), locked. */
export function versionClauses(t: AnyTemplate, version: number, texts: Record<string, Bi> = {}): TemplateClause[] {
  const v = t.versions.find((x) => x.version === version)
  if (v?.clauses) return v.clauses
  return clausesOfVersion(t, version).map((title) => ({ key: keyOf(title.en), title, text: texts[title.en] ?? { en: "", ar: "" }, locked: true }))
}

/** New version: a draft copy of the published version, on top of the list (`null` when a draft already exists). */
export function withNewDraft<T extends AnyTemplate>(t: T, by: T["versions"][number]["by"], today: string, texts: Record<string, Bi> = {}): { template: T; version: number } | null {
  if (draftVersion(t)) return null
  const top = Math.max(...t.versions.map((v) => v.version))
  const base = publishedVersion(t)
  const clauses = base ? versionClauses(t, base.version, texts).map((c) => ({ ...c, isNew: false })) : []
  return { template: { ...t, versions: [{ version: top + 1, status: "draft", at: today, by, basedOn: base?.version, clauses }, ...t.versions] }, version: top + 1 }
}

/** Save draft: the draft's clauses, stamped with the save time. */
export const withSavedDraft = <T extends AnyTemplate>(t: T, version: number, clauses: TemplateClause[], at: string): T => ({
  ...t,
  versions: t.versions.map((v) => (v.version === version && v.status === "draft" ? { ...v, clauses, savedAt: at } : v)),
})

/**
 * Publish: the draft becomes the one published version (new contracts use it from now); the old published version is
 * archived but kept, with the contracts signed on it. The template's clause titles follow the new version.
 */
export const withPublished = <T extends AnyTemplate>(t: T, version: number, clauses: TemplateClause[], at: string): T => ({
  ...t,
  clauses: clauses.map((c) => c.title),
  usedIn: 0,
  versions: t.versions.map((v) =>
    v.version === version ? { ...v, status: "published", at: at.slice(0, 10), clauses, savedAt: at } : v.status === "published" ? { ...v, status: "archived", signedOn: t.usedIn } : v
  ),
})

export type TemplateChange = { kind: "edited" | "added" | "removed"; n: number; title: TemplateClause["title"] }

/** "Changes from v3": clauses added, edited (title, text or lock) and removed since the version it was based on. */
export function changesFrom(base: TemplateClause[], draft: TemplateClause[]): TemplateChange[] {
  const out: TemplateChange[] = []
  draft.forEach((c, i) => {
    const old = base.find((b) => b.key === c.key)
    if (!old || c.isNew) out.push({ kind: "added", n: i + 1, title: c.title })
    else if (old.title.en !== c.title.en || old.title.ar !== c.title.ar || old.text.en !== c.text.en || old.text.ar !== c.text.ar || old.locked !== c.locked)
      out.push({ kind: "edited", n: i + 1, title: c.title })
  })
  base.forEach((b, i) => {
    if (!draft.some((c) => c.key === b.key)) out.push({ kind: "removed", n: i + 1, title: b.title })
  })
  return out.sort((a, z) => (a.kind === "removed" ? 1 : 0) - (z.kind === "removed" ? 1 : 0) || a.n - z.n)
}
