"use client"

import * as React from "react"

import { addClinicRoom, ApiError, getClinicRooms, getRoomsBoard, type ApiBoardRoom, type ApiRoom, type ApiRoomType } from "@/lib/api"
import type { Bi } from "@/lib/mock/bi"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import type { Room, RoomStatus } from "./data"

/**
 * The rooms of the clinic on the real session (CLN-07): one GET fills every room with its equipment and the number the Add room
 * form suggests; the list is read again about once a minute so the live status follows (no refresh control on the page, D10).
 * In the sample build the page keeps reading the Clinics store and nothing is requested.
 */
export const ROOMS_REFRESH_MS = 60_000

export type RoomsState = { state: "loading" | "error" | "ready"; rooms: ApiRoom[]; nextNumber: string; reload: () => void }

const STATUS: Record<ApiRoom["status"], RoomStatus> = { in_use: "inUse", free: "free", cleaning: "cleaning", closed: "closed" }

/** The time a room was taken, as the browser's clock shows it (the API sends an ISO time). */
export function clockTime(iso: string | null, locale: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
}

/** The API room as the room card's `Room` shape. */
export function roomFromApi(r: ApiRoom, types: Record<string, Bi>, locale: string): Room {
  return {
    number: r.number,
    type: types[r.type] ?? types.consultation,
    status: STATUS[r.status],
    occupant: r.occupant ? { en: r.occupant.name_en, ar: r.occupant.name_ar } : undefined,
    since: clockTime(r.since, locale) || undefined,
    readyIn: r.ready_in ?? undefined,
    equipment: r.equipment.map((e) => ({ en: e.name_en, ar: e.name_ar })),
  }
}

export function useClinicRooms(key: string, enabled: boolean): RoomsState {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ key: string; attempt: number; rooms: ApiRoom[]; nextNumber: string } | { key: string; attempt: number; failed: true } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    getClinicRooms(key, ctl.signal).then(
      (res) => setGot({ key, attempt, rooms: res.data, nextNumber: res.meta.next_number }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        // A failed refresh keeps the rooms already on the screen; only a first read that failed shows the retry.
        setGot((prev) => (prev && "rooms" in prev && prev.key === key ? prev : { key, attempt, failed: true }))
      }
    )
    return () => ctl.abort()
  }, [enabled, key, attempt])

  // About once a minute the rooms are read again, quietly.
  React.useEffect(() => {
    if (!enabled) return
    const id = window.setInterval(() => setAttempt((n) => n + 1), ROOMS_REFRESH_MS)
    return () => window.clearInterval(id)
  }, [enabled])

  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])

  if (!got || got.key !== key) return { state: "loading", rooms: [], nextNumber: "", reload }
  if ("failed" in got) return { state: "error", rooms: [], nextNumber: "", reload }
  return { state: "ready", rooms: got.rooms, nextNumber: got.nextNumber, reload }
}

/** Add room can be used with `clinics.edit` or `clinics.edit.own`; the API is the control. */
export function useCanEditClinics(): boolean {
  const all = React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission("clinics.edit"), () => false)
  const own = React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission("clinics.edit.own"), () => false)
  return all || own
}

export type AddRoomResult = { ok: true } | { ok: false; kind: "taken" | "failed" }

/** Add the room. A 422 on the number is "taken"; every other failure is "failed" and the dialog stays open. */
export async function addRoom(key: string, number: string, type: ApiRoomType, equipment: string[]): Promise<AddRoomResult> {
  try {
    await addClinicRoom(key, { number, type, equipment })
    return { ok: true }
  } catch (e) {
    if (e instanceof ApiError && e.status === 422 && e.fieldErrors?.number) return { ok: false, kind: "taken" }
    return { ok: false, kind: "failed" }
  }
}

export type BoardState = { state: "loading" | "error" | "ready"; rooms: ApiBoardRoom[]; reload: () => void }

/** The Rooms board (CLN-10): one GET for every room of the branch, read again about once a minute (a failed refresh keeps the last tiles). */
export function useRoomsBoard(enabled: boolean): BoardState {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; rooms: ApiBoardRoom[] } | { attempt: number; failed: true } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    getRoomsBoard(ctl.signal).then(
      (res) => setGot({ attempt, rooms: res.data }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setGot((prev) => (prev && "rooms" in prev ? prev : { attempt, failed: true }))
      }
    )
    return () => ctl.abort()
  }, [enabled, attempt])

  React.useEffect(() => {
    if (!enabled) return
    const id = window.setInterval(() => setAttempt((n) => n + 1), ROOMS_REFRESH_MS)
    return () => window.clearInterval(id)
  }, [enabled])

  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])

  if (!got) return { state: "loading", rooms: [], reload }
  if ("failed" in got) return { state: "error", rooms: [], reload }
  return { state: "ready", rooms: got.rooms, reload }
}
