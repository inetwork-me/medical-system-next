import { api } from "./client.ts"

/** Sales > Pharmacy (SAL-04): shapes and calls of /api/sales/prescriptions and the controlled drugs register (docs/api/sales-prescriptions.md in the API repo). */
export type ApiSalesRxName = { name_en: string; name_ar: string }

export type ApiSalesRxStep = "new" | "preparing" | "check" | "ready" | "handed_over"

export type ApiSalesRxRow = {
  id: number
  no: string
  step: ApiSalesRxStep
  sent_at: string
  name_en: string
  name_ar: string
  prescriber: ApiSalesRxName | null
  items: number
  controlled: boolean
  /** The insurer's short name; null when the patient pays. */
  payer: ApiSalesRxName | null
  /** Items a handed over prescription still waits with. */
  left_items: number
  /** Of these, the ones that wait for the insurer's approval. */
  approval_items: number
}

export type ApiSalesRxTiles = {
  waiting: number
  /** When the longest waiting prescription was sent: the screen counts the minutes. */
  longest_from: string | null
  ready: number
  dispensed: number
  approvals: number
  approval_payer: ApiSalesRxName | null
}

type Meta = { version: string; changed: true; total: number; shown: number; more: boolean; tiles: ApiSalesRxTiles }

/** Nothing changed since the version the screen knows: no rows. */
export type ApiSalesRxList = { data: ApiSalesRxRow[]; meta: Meta } | { data: null; meta: { version: string; changed: false } }

export const listSalesPrescriptions = (q: { offset: number; limit: number; known?: string }, signal?: AbortSignal) =>
  api.get<ApiSalesRxList>("/api/sales/prescriptions", { query: { offset: q.offset, limit: q.limit, known: q.known }, signal })

export type ApiRegisterLine = {
  id: number
  at: string
  short_en: string
  short_ar: string
  qty: number
  patient: ApiSalesRxName | null
  rx_no: string | null
  id_checked: boolean
}

export type ApiRegisterBalance = {
  id: number
  short_en: string
  short_ar: string
  system: number
  /** The last finished stock count of the product; null when it was never counted. */
  count: { shelf: number; at: string } | null
}

export type ApiRegisterPage<T> = { data: T[]; meta: { day: string; page: number; last_page: number; total: number } }

export const listRegisterLines = (page: number, signal?: AbortSignal) =>
  api.get<ApiRegisterPage<ApiRegisterLine>>("/api/pharmacy/controlled-register", { query: { part: "lines", page }, signal })

export const listRegisterBalances = (page: number, signal?: AbortSignal) =>
  api.get<ApiRegisterPage<ApiRegisterBalance>>("/api/pharmacy/controlled-register", { query: { part: "balances", page }, signal })

type Queued = { data: { id: number; status: "queued" | "ready" | "failed" } }

const POLLS = 80
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** The register of the last 31 days as CSV. The queue makes it: this asks until it is ready (two minutes at most) and gives the file. `signal` stops the asking. */
export async function exportControlledRegister(locale: string, signal: AbortSignal): Promise<Blob> {
  const path = "/api/pharmacy/controlled-register/export"
  const { id } = (await api.post<Queued>(path, { locale })).data
  for (let i = 0; i < POLLS; i++) {
    await wait(i < 5 ? 500 : 1600)
    signal.throwIfAborted()
    const { status } = (await api.get<Queued>(`${path}/${id}`, { signal })).data
    if (status === "ready") return api.blob(`${path}/${id}/download`, { signal })
    if (status === "failed") break
  }
  throw new Error("The export was not made.")
}
