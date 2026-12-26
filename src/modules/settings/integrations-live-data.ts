import type { ApiIntegrationFacts, ApiIntegrationId } from "../../lib/api/integrations.ts"

/** The button of each card: a health check, the ZATCA page, or Messages › Mail accounts. */
export const cardAction = (id: ApiIntegrationId): "test" | "manage" | "open" => (id === "zatca" ? "manage" : id === "m365" || id === "sms" ? "open" : "test")

export type CardFact = { kind: "inMessages" } | { kind: "sender"; name: string } | { kind: "terminals" | "analyzers"; n: number }

/** What the centre really stores about a service, or null: a card without data shows no number (D223). */
export function cardFact(id: ApiIntegrationId, facts: ApiIntegrationFacts): CardFact | null {
  if (id === "m365") return { kind: "inMessages" }
  if (id === "sms") return facts.sms_sender ? { kind: "sender", name: facts.sms_sender } : null
  if (id === "mada") return facts.mada_terminals ? { kind: "terminals", n: facts.mada_terminals } : null
  if (id === "hl7") return facts.lab_analyzers ? { kind: "analyzers", n: facts.lab_analyzers } : null
  return null
}
