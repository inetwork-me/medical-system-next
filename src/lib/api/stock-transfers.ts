import { api } from "./client.ts"

/** Stock > Transfers (STK-05): shapes and calls of /api/stock/transfers (docs/api/stock-transfers.md in the API repo). */
export type ApiStockTransferStatus = "requested" | "sent" | "received"

type Named = { name_en: string; name_ar: string }

export type ApiStockTransfer = {
  id: number
  /** TR-2612-014 */
  number: string
  from: Named & { id: number }
  to: Named & { id: number }
  short_en: string
  short_ar: string
  qty: number
  cold_box: boolean
  driver: string | null
  status: ApiStockTransferStatus
  /** Saudi day, 2027-01-03. */
  sent_on: string | null
  received_by: Named | null
  /** What this user may do from the branch of the session. */
  can_send: boolean
  can_receive: boolean
}

export type ApiStockTransferList = {
  data: ApiStockTransfer[]
  meta: { page: number; per_page: number; total: number; last_page: number; session_branch_id: number; /** Another branch exists to send to. */ has_destination: boolean; today: string }
}

export type ApiStockTransferOptions = {
  product: Named & { id: number; cold_chain: boolean }
  session_branch_id: number
  /** `qty` is null where the user may not see the stock of that branch. */
  branches: (Named & { id: number; qty: number | null })[]
  /** The batches the branch of the session can send, nearest expiry first. */
  batches: { id: number; batch_no: string; expires_on: string; qty: number }[]
}

export type ApiStockTransferInput = { batch_id: number; to_branch_id: number; qty: number; cold_box: boolean }

type Saved = { data: ApiStockTransfer }

export const listStockTransfers = (page: number, signal?: AbortSignal) => api.get<ApiStockTransferList>("/api/stock/transfers", { query: { page }, signal })

export const getStockTransferOptions = (productId: number, signal?: AbortSignal) => api.get<{ data: ApiStockTransferOptions }>(`/api/stock/products/${productId}/batches`, { signal })

/** `key` is one per send: the same key again answers with the first transfer. 422 `transfer_not_enough` or `transfer_expired`: read the batches again. */
export const sendStockTransfer = (key: string, body: ApiStockTransferInput) => api.post<Saved>("/api/stock/transfers", { key, ...body })

export const sendRequestedStockTransfer = (id: number) => api.post<Saved>(`/api/stock/transfers/${id}/send`)

/** 409 `transfer_received`: someone confirmed it already, nothing is added twice. */
export const receiveStockTransfer = (id: number) => api.post<Saved>(`/api/stock/transfers/${id}/receive`)
