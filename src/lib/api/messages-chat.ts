import { api } from "./client.ts"

/** Messages > Chat (MSG-07): shapes and calls of staff chat (docs/api/messages-chat.md in the API repo). */

export type ApiChatKind = "channel" | "group" | "direct" | "announcements"
export type ApiPresence = "online" | "away" | "offline"

export type ApiChatPerson = { id: number; name_en: string; name_ar: string; title_en: string | null; title_ar: string | null; presence: ApiPresence }

export type ApiChatRoom = {
  id: number
  kind: ApiChatKind
  /** A direct chat has no name: the screen shows `with`. */
  name_en: string | null
  name_ar: string | null
  with: ApiChatPerson | null
  /** The branch name of a channel, group or announcements room; null for a direct chat. */
  branch: { name_en: string; name_ar: string } | null
  member_count: number
  unread: number
  muted: boolean
  post_by: "all" | "admins"
  patients_allowed: boolean
  last: { text: string | null; kind: ApiChatPostKind | null; at: string; mine: boolean } | null
}

export type ApiChatRooms = { data: ApiChatRoom[]; meta: { unread: number; limit: number } }

export type ApiChatPostKind = "text" | "patient" | "file" | "system"

export type ApiChatPost = {
  id: number
  kind: ApiChatPostKind
  from: { id: number; name_en: string; name_ar: string } | null
  mine: boolean
  at: string
  text_en: string | null
  text_ar: string | null
  tone: "info" | "destructive" | null
  patient: { id: number; mrn: string; name_en: string; name_ar: string } | null
  file: { name: string; size: number; mime: string } | null
  /** On my own posts: how many others have read it (counted on the server). */
  seen_by: number | null
}

export type ApiChatPosts = { data: ApiChatPost[]; meta: { has_more: boolean; room_id: number } }

export type ApiChatPostQuery = { before?: number; after?: number; limit?: number }

const base = "/api/messages/chat"

export const listChatRooms = (signal?: AbortSignal) => api.get<ApiChatRooms>(`${base}/rooms`, { signal })

export const listChatPosts = (room: number, query: ApiChatPostQuery = {}, signal?: AbortSignal) =>
  api.get<ApiChatPosts>(`${base}/rooms/${room}/posts`, { query: { before: query.before, after: query.after, limit: query.limit }, signal })

export const postChatText = (room: number, text: string) => api.post<{ data: ApiChatPost; meta: { member_count: number } }>(`${base}/rooms/${room}/posts`, { text })

/** A form, not JSON: the one file goes alone. */
export function postChatFile(room: number, file: File) {
  const f = new FormData()
  f.append("file", file)
  return api.post<{ data: ApiChatPost; meta: { member_count: number } }>(`${base}/rooms/${room}/posts`, f)
}

export const markChatRead = (room: number) => api.post<{ meta: { unread: number } }>(`${base}/rooms/${room}/read`)

export type NewChatInput = { kind: "direct" | "group" | "channel"; name?: string; people: number[]; patients_allowed?: boolean }

export const createChatRoom = (body: NewChatInput) => api.post<{ data: ApiChatRoom; meta: { created: boolean } }>(`${base}/rooms`, body)

export const searchChatPeople = (q: string, signal?: AbortSignal) => api.get<{ data: ApiChatPerson[] }>(`${base}/people`, { query: { q }, signal })

/** `allowed` false is a refusal (not in the patient's care team); both are logged by the API. */
export const openChatPatientCard = (patient: number, room: number) =>
  api.post<{ data: { allowed: boolean; patient_id: number | null } }>(`${base}/patient-cards/${patient}/open`, { room_id: room })

export const downloadChatFile = (room: number, post: number) => api.blob(`${base}/rooms/${room}/posts/${post}/file`)
