"use client"

import * as React from "react"

import { ApiError, listChatRooms, type ApiChatRoom } from "@/lib/api"

/*
 * Messages > Chat on the API (MSG-07): the room list kept in one place for the whole Messages module, so the Chat tab, the badge on
 * every tab and the Conversation page read the same rooms. While at least one part of the screen uses it and the browser tab is
 * visible, the list is read again every ROOMS_POLL_MS (the unread counters, the last lines and the tab badge follow). There is no
 * realtime channel for the medical app yet, so new posts arrive by polling: the open room every POSTS_POLL_MS (chat-live.tsx).
 */

export const ROOMS_POLL_MS = 5000
export const POSTS_POLL_MS = 2000

type Snapshot = { rooms: ApiChatRoom[] | null; unread: number; failed: boolean }

let snap: Snapshot = { rooms: null, unread: 0, failed: false }
const listeners = new Set<() => void>()
let users = 0
let timer: ReturnType<typeof setInterval> | null = null
let inflight: Promise<void> | null = null

const emit = () => {
  for (const l of listeners) l()
}

function set(next: Snapshot) {
  snap = next
  emit()
}

/** Read the room list now (a read already in flight is shared). A failed read keeps the rooms already shown and sets `failed`. */
export function reloadChatRooms(): Promise<void> {
  if (inflight) return inflight
  inflight = listChatRooms()
    .then((res) => set({ rooms: res.data, unread: res.meta.unread, failed: false }))
    .catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 401) return
      set({ ...snap, failed: true })
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

const unreadOf = (rooms: ApiChatRoom[]) => rooms.reduce((n, r) => n + (r.muted ? 0 : r.unread), 0)

/** Change one room in the list at once (a post I wrote, a room I opened); the next read confirms it. */
export function patchChatRoom(id: number, patch: Partial<ApiChatRoom>) {
  if (!snap.rooms) return
  const rooms = snap.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r))
  set({ ...snap, rooms, unread: unreadOf(rooms) })
}

/** Newest activity first, as the API sends it. */
export function moveChatRoomUp(id: number) {
  if (!snap.rooms) return
  const hit = snap.rooms.find((r) => r.id === id)
  if (!hit) return
  set({ ...snap, rooms: [hit, ...snap.rooms.filter((r) => r.id !== id)] })
}

/** Forget everything (sign-out). */
export function resetChatRooms() {
  snap = { rooms: null, unread: 0, failed: false }
  emit()
}

function tick() {
  if (typeof document !== "undefined" && document.visibilityState !== "visible") return
  void reloadChatRooms()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

const server: Snapshot = { rooms: null, unread: 0, failed: false }

/**
 * The room list. `enabled` false (no chat permission, or the sample build) reads nothing and never polls.
 * The first user starts the poll; the last one stops it.
 */
export function useChatRooms(enabled = true) {
  const s = React.useSyncExternalStore(
    subscribe,
    () => snap,
    () => server
  )
  React.useEffect(() => {
    if (!enabled) return
    users += 1
    if (users === 1) {
      void reloadChatRooms()
      timer = setInterval(tick, ROOMS_POLL_MS)
    } else if (snap.rooms === null || snap.failed) void reloadChatRooms()
    return () => {
      users -= 1
      if (users === 0 && timer) {
        clearInterval(timer)
        timer = null
      }
    }
  }, [enabled])
  return { rooms: enabled ? s.rooms : null, unread: enabled ? s.unread : 0, failed: enabled && s.failed, reload: reloadChatRooms }
}
