"use client"

import * as React from "react"

import type { Bi } from "@/lib/mock/bi"
import { feeFor, type HomeVisitSettings } from "@/lib/home-visits"
import { breaksFor, isClosed, NOW_MIN, scheduleOf, TODAY, type Appointment, type DoctorId, type Slot } from "./data"

/**
 * Home visits (v13.0): patients' saved addresses, the area check (distance from the branch → fee band), and the
 * nurse / therapist slots with the travel buffer kept around each of their home visits.
 */

/** Al Noor · Olaya, where home visits start (the area check measures from here). */
export const BRANCH_PIN = { lat: 24.708, lng: 46.675 }

export type AddressLabel = "home" | "work" | "family" | "other"
export type PatientAddress = {
  id: string
  patientId: string
  label: AddressLabel
  district: Bi
  street: Bi
  access: Bi
  lat: number
  lng: number
  /** How the pin was set: dropped on the map, or shared by the patient from the link. */
  pinBy: "map" | "patient"
  isDefault?: boolean
}

const A = (id: string, patientId: string, label: AddressLabel, district: Bi, street: Bi, access: Bi, lat: number, lng: number, pinBy: PatientAddress["pinBy"], isDefault?: boolean): PatientAddress => ({
  id,
  patientId,
  label,
  district,
  street,
  access,
  lat,
  lng,
  pinBy,
  isDefault,
})

/** Saved addresses (design: Fahad's home in Al Malqa, 12 km; his family's in Al Kharj is outside the area). */
export const ADDRESSES: PatientAddress[] = [
  A("adr-004891-home", "004891", "home", { en: "Al Malqa", ar: "الملقا" }, { en: "Anas Bin Malik Rd, bldg 14, flat 6", ar: "طريق أنس بن مالك، مبنى 14، شقة 6" }, { en: "Gate code 2580 · 2nd floor", ar: "رمز البوابة 2580 · الدور الثاني" }, 24.8031, 46.6195, "patient", true),
  A("adr-004891-family", "004891", "family", { en: "Al Kharj", ar: "الخرج" }, { en: "King Abdulaziz Rd, villa 9", ar: "طريق الملك عبدالعزيز، فيلا 9" }, { en: "", ar: "" }, 24.15, 47.31, "patient"),
  A("adr-004812-home", "004812", "home", { en: "Al Nakheel", ar: "النخيل" }, { en: "Al Imam Saud Rd, villa 22", ar: "طريق الإمام سعود، فيلا 22" }, { en: "Villa 22 · ring the bell", ar: "فيلا 22 · دق الجرس" }, 24.77, 46.64, "map", true),
  A("adr-004861-home", "004861", "home", { en: "Al Yasmin", ar: "الياسمين" }, { en: "Al Thumama Rd, bldg 3", ar: "طريق الثمامة، مبنى 3" }, { en: "Ground floor · ramp at the side door", ar: "الدور الأرضي · فيه منحدر عند الباب الجانبي" }, 24.86, 46.655, "map", true),
]

/* ------------------------------------------------------------------ session store (added addresses) */

type State = { added: PatientAddress[] }
const KEY = "ms.appointments.addresses"
let state: State = { added: [] }
let loaded = false
const listeners = new Set<() => void>()
function load() {
  if (loaded || typeof window === "undefined") return
  loaded = true
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) state = JSON.parse(raw) as State
  } catch {}
}
function subscribe(l: () => void) {
  load()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const read = () => {
  load()
  return state
}
const EMPTY: State = { added: [] }
let cache: { s: State; list: PatientAddress[] } | null = null
const all = (s: State) => {
  if (cache?.s === s) return cache.list
  cache = { s, list: [...ADDRESSES, ...s.added] }
  return cache.list
}

export function useAllAddresses() {
  return all(React.useSyncExternalStore(subscribe, read, () => EMPTY))
}
export function useAddresses(patientId: string | undefined) {
  const list = useAllAddresses()
  return React.useMemo(() => list.filter((a) => a.patientId === patientId), [list, patientId])
}
export const addressById = (id: string) => all(read()).find((a) => a.id === id)
export function useAddress(id: string | undefined) {
  return useAllAddresses().find((a) => a.id === id)
}

/** Save address: kept on the patient's file; a patient can have several. Returns the new id. */
export function addAddress(a: Omit<PatientAddress, "id">) {
  const s = read()
  const id = `adr-${a.patientId}-${s.added.length + 1}-${Date.now().toString(36)}`
  state = { added: [...s.added, { ...a, id }] }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {}
  for (const l of listeners) l()
  return id
}

/* ------------------------------------------------------------------ area check */

/** Straight-line distance in km (the area check; routing comes from the maps provider in production). */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371
  const rad = (x: number) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export type AreaCheck = { km: number; fee: number | null; inside: boolean }
export function areaCheck(pin: { lat: number; lng: number }, s: HomeVisitSettings): AreaCheck {
  const km = Math.round(kmBetween(BRANCH_PIN, pin))
  const fee = feeFor(km, s)
  return { km, fee, inside: fee !== null }
}

/** "24.8031, 46.6195" → a pin, or null when it isn't two numbers inside Saudi Arabia's rough box. */
export function parsePin(text: string): { lat: number; lng: number } | null {
  const m = text.replace(/[^\d.,\-\s]/g, " ").match(/(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)/)
  if (!m) return null
  const lat = Number(m[1])
  const lng = Number(m[2])
  if (!(lat > 15 && lat < 33 && lng > 34 && lng < 56)) return null
  return { lat, lng }
}
export const pinText = (p: { lat: number; lng: number }) => `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`
export const mapsHref = (p: { lat: number; lng: number }) => `https://maps.google.com/?q=${p.lat},${p.lng}`

/* ------------------------------------------------------------------ slots with the travel buffer */

/**
 * A home nurse or therapist's bookable times: working hours in steps, minus lunch, minus everything that would sit
 * within the travel buffer of another of their home visits that day (so back-to-back visits can't overlap the drive).
 */
export function homeSlotsFor(staff: DoctorId, date: string, minutes: number, booked: Appointment[], bufferMin: number, exceptId?: string): Slot[] {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  const hours = scheduleOf(staff).week[day]
  if (!hours || hours === "off" || isClosed(date)) return []
  const [open, close] = hours.split("–").map((h) => Number(h) * 60)
  const step = scheduleOf(staff).slot
  const lunch = breaksFor(staff)
  const mine = booked.filter((a) => a.doctor === staff && a.status !== "cancelled" && a.id !== exceptId && a.home?.status !== "notHome")
  const out: Slot[] = []
  for (let m = open; m + minutes <= close; m += step) {
    // Lunch: the afternoon starts again right after it (13:30, 13:50 …).
    const br = lunch.find((b) => m < b.start + b.duration && m + minutes > b.start)
    if (br) {
      m = br.start + br.duration - step
      continue
    }
    // Blocked: inside [start − buffer, end + buffer] of one of their visits.
    const held = mine.some((a) => m < a.start + a.duration + bufferMin && m + minutes > a.start - bufferMin)
    out.push({ start: m, held, past: date < TODAY || (date === TODAY && m <= NOW_MIN) })
  }
  return out
}

/** Is this exact time free for them (Book the next session · same time): a working day, inside hours, not over lunch, clear of the travel buffer. */
export function homeTimeFree(staff: DoctorId, date: string, start: number, minutes: number, booked: Appointment[], bufferMin: number) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  const hours = scheduleOf(staff).week[day]
  if (!hours || hours === "off" || isClosed(date) || date < TODAY) return false
  const [open, close] = hours.split("–").map((h) => Number(h) * 60)
  if (start < open || start + minutes > close) return false
  if (breaksFor(staff).some((b) => start < b.start + b.duration && start + minutes > b.start)) return false
  return !booked.some((a) => a.doctor === staff && a.status !== "cancelled" && a.home?.status !== "notHome" && start < a.start + a.duration + bufferMin && start + minutes > a.start - bufferMin)
}
