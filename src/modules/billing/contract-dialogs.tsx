"use client"

import * as React from "react"

import { AddClausesView } from "./add-clauses-view"
import { AddSignerView, ChoosePartyView } from "./contract-dialogs-view"
import { CENTER, CLAUSE_LIBRARY, type ContractKind, type PartyCandidate } from "./data"
import { partyCandidates } from "./staff-roster"
import { useBillText } from "./text"

/* The New contract dialogs with the sample registers. */

export type { ExtraSigner } from "./contract-dialogs-view"
export type { AddedClause } from "./add-clauses-view"

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim()

/** Which candidates match: name (both languages), role, CR, CCHI licence, national ID or SCFHS number. */
export function matchParties(kind: ContractKind, query: string) {
  const q = norm(query)
  const all = partyCandidates(kind)
  if (!q) return all
  return all.filter((c) => [c.name.en, c.name.ar, c.role.en, c.role.ar, c.cr, c.cchiLicence, c.nationalId, c.licence?.no].some((v) => v && norm(v).includes(q)))
}

export function ChoosePartyDialog({
  kind,
  initialQuery = "",
  ...props
}: {
  kind: ContractKind
  current: string | null
  onOpenChange: (open: boolean) => void
  onPick: (party: PartyCandidate) => void
  initialQuery?: string
}) {
  const [query, setQuery] = React.useState(initialQuery)
  return <ChoosePartyView {...props} kind={kind} query={query} onQuery={setQuery} results={matchParties(kind, query)} />
}

/** Add clauses with the sample library. */
export function AddClausesDialog(props: Omit<React.ComponentProps<typeof AddClausesView>, "library">) {
  return <AddClausesView {...props} library={CLAUSE_LIBRARY} />
}

export function AddSignerDialog(props: Omit<React.ComponentProps<typeof AddSignerView>, "centerName" | "note">) {
  const { b } = useBillText()
  return <AddSignerView {...props} centerName={b(CENTER.name)} />
}
