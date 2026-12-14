"use client"

import * as React from "react"

import {
  changesFrom,
  clausesOfVersion,
  draftVersion,
  publishedVersion,
  versionClauses as engineVersionClauses,
  withNewDraft,
  withPublished,
  withSavedDraft,
  type TemplateChange,
} from "@/lib/contract-templates/engine"
import { BILL_TODAY, TEMPLATE_LIBRARY, TEMPLATE_TEXTS, type ContractKind, type ContractTemplate, type BillUserKey, type TemplateClause } from "./data"
import { STAFF_TEMPLATE_TEXTS } from "./staff-data"

/** The library wording a template's clauses start from: staff templates keep their own (Labor Law) text. */
const textsFor = (t: Pick<ContractTemplate, "kind">) => (t.kind === "staff" ? STAFF_TEMPLATE_TEXTS : TEMPLATE_TEXTS)

/*
 * Billing's templates library, with this session's changes (new versions, duplicates, new templates). The rules are the
 * shared template engine's (lib/contract-templates/engine), which the HR module reuses for its own contracts:
 * - only one published version per template — new contracts use it;
 * - a contract stores the template id + version it was made from, so signed contracts never change;
 * - editing a published template creates a new draft version (New version); publishing it archives the old one
 *   (Publish in the template editor; signed contracts stay on the version they were signed on);
 * - clauses are stored in Arabic and English.
 */

type State = { edits: Record<string, ContractTemplate>; added: ContractTemplate[] }

const KEY = "ms.billing.templates"
const EMPTY: State = { edits: {}, added: [] }
let state: State = EMPTY
let loaded = false
const listeners = new Set<() => void>()

function load() {
  if (loaded || typeof window === "undefined") return
  loaded = true
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) state = { ...state, ...(JSON.parse(raw) as Partial<State>) }
  } catch {}
  // Templates saved before v9.3 can be of a type Billing no longer has.
}
function commit(next: State) {
  state = next
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {}
  for (const l of listeners) l()
}
function subscribe(l: () => void) {
  load()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

let cache: { s: State; list: ContractTemplate[] } | null = null
function listOf(s: State) {
  if (cache?.s === s) return cache.list
  const list = [...TEMPLATE_LIBRARY.map((t) => s.edits[t.id] ?? t), ...s.added.map((t) => s.edits[t.id] ?? t)]
  cache = { s, list }
  return list
}
const read = () => {
  load()
  return listOf(state)
}
const serverRead = () => TEMPLATE_LIBRARY

export const useTemplates = () => React.useSyncExternalStore(subscribe, read, serverRead)
export const templateById = (id: string) => read().find((t) => t.id === id)

export { publishedVersion, draftVersion }

/** Templates New contract can start from: the ones with a published version, of that type. */
export const publishedTemplates = (kind: ContractKind) => read().filter((t) => t.kind === kind && publishedVersion(t))

function save(t: ContractTemplate) {
  load()
  const base = TEMPLATE_LIBRARY.some((x) => x.id === t.id)
  commit(base ? { ...state, edits: { ...state.edits, [t.id]: t } } : { ...state, added: state.added.map((x) => (x.id === t.id ? t : x)) })
}

/** New version: a draft copy of the published version (one draft at a time — an existing draft is returned). */
export function newVersion(id: string, by: BillUserKey): { template: ContractTemplate; version: number; created: boolean } | null {
  const t = templateById(id)
  if (!t) return null
  const draft = draftVersion(t)
  if (draft) return { template: t, version: draft.version, created: false }
  const next = withNewDraft(t, by, BILL_TODAY, textsFor(t))!
  save(next.template)
  return { template: next.template, version: next.version, created: true }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "template"

function uniqueId(base: string) {
  const ids = new Set(read().map((t) => t.id))
  let id = base
  for (let i = 2; ids.has(id); i++) id = `${base}-${i}`
  return id
}

/** Duplicate: a new template (draft v1) with the same clauses and placeholders. */
export function duplicateTemplate(id: string, by: BillUserKey, copy: { en: string; ar: string }): ContractTemplate | null {
  const t = templateById(id)
  if (!t) return null
  const dup: ContractTemplate = {
    ...t,
    id: uniqueId(`${t.id}-copy`),
    name: { en: `${t.name.en} ${copy.en}`, ar: `${t.name.ar} ${copy.ar}` },
    usedIn: 0,
    copyOf: t.id,
    versions: [{ version: 1, status: "draft", at: BILL_TODAY, by }],
  }
  load()
  commit({ ...state, added: [...state.added, dup] })
  return dup
}

/** New template dialog: a draft v1, blank or copied from another template's clauses. */
export function createTemplate(input: { name: string; kind: ContractKind; from?: string; bilingual: boolean }, by: BillUserKey): ContractTemplate {
  const src = input.from ? templateById(input.from) : undefined
  const t: ContractTemplate = {
    id: uniqueId(`${input.kind}-${slug(input.name)}`),
    kind: input.kind,
    name: { en: input.name.trim(), ar: input.name.trim() },
    basis: src?.basis,
    clauses: src?.clauses ?? [],
    placeholders: src?.placeholders ?? [],
    languages: input.bilingual ? "both" : "ar",
    firstSigner: src?.firstSigner ?? "party",
    usedIn: 0,
    copyOf: src?.id,
    versions: [{ version: 1, status: "draft", at: BILL_TODAY, by }],
  }
  load()
  commit({ ...state, added: [...state.added, t] })
  return t
}

export { clausesOfVersion }

/** A version's clauses with their text (the library's published wording for versions never opened in the editor). */
export const versionClauses = (t: ContractTemplate, version: number) => engineVersionClauses(t, version, textsFor(t))

/** Save draft (template editor): the draft's clauses, stamped with the save time. */
export function saveTemplateDraft(id: string, version: number, clauses: TemplateClause[], at: string) {
  const t = templateById(id)
  if (t) save(withSavedDraft(t, version, clauses, at))
}

/** Publish: the draft becomes the one published version; the old one is archived with the contracts signed on it. */
export function publishTemplate(id: string, version: number, clauses: TemplateClause[], at: string) {
  const t = templateById(id)
  if (t) save(withPublished(t, version, clauses, at))
}

export { changesFrom, type TemplateChange }
