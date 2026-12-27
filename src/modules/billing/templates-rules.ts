import type { ApiContractTemplateKind, ApiContractTemplateRow } from "../../lib/api/billing-templates.ts"

const KINDS: ApiContractTemplateKind[] = ["staff", "partner", "insurer"]

/** The row key in the address: `?id=12@3` is version 3 of template 12. */
export const templateKey = (id: number, version: number) => `${id}@${version}`

/** Null for anything that is not such a key (an old bookmark of the sample library, a typed address). */
export function parseTemplateKey(key: string | null | undefined): { id: number; version: number } | null {
  const m = /^([1-9]\d{0,14})@([1-9]\d{0,3})$/.exec(key ?? "")
  return m ? { id: Number(m[1]), version: Number(m[2]) } : null
}

/** The types this session may add to: HR the staff ones, finance the partner and insurer ones. */
export const draftableKinds = (holds: (permission: string) => boolean): ApiContractTemplateKind[] =>
  holds("billing.templates.create") ? KINDS.filter((k) => holds(`billing.templates.draft_${k}`)) : []

/** The types this session may draft and send a contract of. */
export const contractKinds = (holds: (permission: string) => boolean): ApiContractTemplateKind[] =>
  holds("billing.contracts.create") ? KINDS.filter((k) => holds(`billing.templates.draft_${k}`)) : []

/** The next page under the rows already shown; a row that moved between the two reads is not shown twice. */
export function appendTemplateRows(shown: ApiContractTemplateRow[], next: ApiContractTemplateRow[]): ApiContractTemplateRow[] {
  const have = new Set(shown.map((r) => templateKey(r.id, r.version)))
  return [...shown, ...next.filter((r) => !have.has(templateKey(r.id, r.version)))]
}

/** One line per template to copy from: its published version, else its draft. */
export function templateSources(rows: ApiContractTemplateRow[]): ApiContractTemplateRow[] {
  const byId = new Map<number, ApiContractTemplateRow>()
  for (const r of rows) if (!byId.has(r.id) || r.status === "published") byId.set(r.id, r)
  return [...byId.values()]
}
