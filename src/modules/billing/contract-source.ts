"use client"

import * as React from "react"

import type { Bi } from "@/lib/mock/bi"
import type { AddedClause } from "./add-clauses-view"
import type { BillDocument, ContractKind, PartyCandidate } from "./data"
import type { ContractForm } from "./new-contract-form"

/** A published template to start from. */
export type TemplateOption = { id: string; name: Bi; version: number; basis?: Bi | null }

/** Who signs for the group. */
export type CenterSignatory = { initials: string; name: Bi; role: Bi; mobile: string; /** The reader signs. */ you: boolean }

/** What the New contract form reads besides its own fields: the group's records on the API session, the samples in the sample build. */
export type ContractSource = {
  /** The chosen other side. */
  party: PartyCandidate | undefined
  /** The published templates of the form's type. */
  templates: TemplateOption[]
  /** What a template fills in when it is chosen. */
  templateDefaults: (template: string) => Partial<ContractForm>
  clinics: { key: string; label: Bi }[]
  priceLists: { key: string; label: Bi }[]
  center: { name: Bi; short: Bi }
  /** Null when the group has no authorised signatory. */
  signer: CenterSignatory | null
  /** The picked files as papers of the form. */
  takeFiles: (files: File[], have: number) => BillDocument[]
  chooseParty: (props: { kind: ContractKind; current: string | null; onOpenChange: (open: boolean) => void; onPick: (party: PartyCandidate) => void }) => React.ReactNode
  addClauses: (props: { have: string[]; onOpenChange: (open: boolean) => void; onAdd: (clauses: AddedClause[]) => void }) => React.ReactNode
  /** What to say after a text about something that is not connected yet; null in the sample build. */
  notes: { thirdParty: string; notAvailable: string } | null
}

const Source = React.createContext<ContractSource | null>(null)
export const ContractSourceProvider = Source.Provider

export function useContractSource(): ContractSource {
  const s = React.useContext(Source)
  if (!s) throw new Error("The New contract form needs a ContractSourceProvider")
  return s
}

/** `(text, "thirdParty")` → "… · Third-party service, not connected yet" on the API session, the text alone in the sample build. */
export function useNoted() {
  const { notes } = useContractSource()
  return (text: string, reason: "thirdParty" | "notAvailable") => (notes ? `${text} · ${notes[reason]}` : text)
}
