import { api } from "./client.ts"

/** Settings > Integrations (SET-12): shape and call of /api/settings/integrations (docs/api/settings-integrations.md in the API repo). */
export type ApiIntegrationId = "nphies" | "zatca" | "seha" | "yakeen" | "nafath" | "m365" | "sms" | "mada" | "hl7"
/** Every service reads not_connected until its integration is built (D223). */
export type ApiIntegrationStatus = { id: ApiIntegrationId; status: "not_connected" }
/** What the centre stores about a service; null when it holds no data. */
export type ApiIntegrationFacts = { sms_sender: string | null; mada_terminals: number | null; lab_analyzers: number | null }
export type ApiIntegrationsPage = { data: { services: ApiIntegrationStatus[]; facts: ApiIntegrationFacts } }

export const getIntegrations = (signal?: AbortSignal) => api.get<ApiIntegrationsPage>("/api/settings/integrations", { signal })
