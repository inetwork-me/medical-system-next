"use client"

import * as React from "react"

import {
  ApiError,
  getBookingOptions,
  getDoctorSlots,
  searchBookingPatients,
  type ApiBookingDoctor,
  type ApiBookingOptions,
  type ApiBookingPatient,
  type ApiSlotsDay,
} from "@/lib/api"

export { riyadhToday, weekdayOf } from "./booking-day.ts"

/**
 * New appointment on the real session (APT-03): the lists of the form, the doctor's day and the patient search, each loaded
 * from the API and cancelled when the choice changes. Loading is derived from "the answer is not for the current key", so no
 * state is set while an effect starts a request.
 */
export type LoadState = "loading" | "error" | "ready"

const aborted = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

type OptionsGot = { key: string; state: "ready" | "error"; data?: ApiBookingOptions }

/** The doctors, the chosen doctor's services and working weekdays. Asking for another doctor replaces the services only. */
export function useBookingOptions(wanted: number | undefined) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<OptionsGot | null>(null)
  const [doctors, setDoctors] = React.useState<ApiBookingDoctor[] | null>(null)
  const key = `${wanted ?? ""}:${attempt}`

  React.useEffect(() => {
    const ctl = new AbortController()
    getBookingOptions(wanted, ctl.signal).then(
      (res) => {
        setDoctors((cur) => cur ?? res.data.doctors)
        setGot({ key, state: "ready", data: res.data })
      },
      (e) => {
        if (!aborted(e)) setGot({ key, state: "error" })
      }
    )
    return () => ctl.abort()
  }, [wanted, attempt, key])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  const state: LoadState = !got || got.key !== key ? "loading" : got.state
  return { state, data: state === "ready" ? (got?.data ?? null) : null, doctors, reload }
}

type SlotsGot = { key: string; state: "ready" | "error"; data?: ApiSlotsDay }

/** One doctor's day for a visit length. `refresh` re-reads it (after a refused booking). */
export function useDoctorDay(doctorId: number | null, date: string, minutes: number | null) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<SlotsGot | null>(null)
  const key = `${doctorId}|${date}|${minutes}|${attempt}`
  const wanted = doctorId !== null && minutes !== null

  React.useEffect(() => {
    if (doctorId === null || minutes === null) return
    const ctl = new AbortController()
    getDoctorSlots(doctorId, date, minutes, ctl.signal).then(
      (res) => setGot({ key, state: "ready", data: res.data }),
      (e) => {
        if (!aborted(e)) setGot({ key, state: "error" })
      }
    )
    return () => ctl.abort()
  }, [doctorId, date, minutes, key])

  const refresh = React.useCallback(() => setAttempt((n) => n + 1), [])
  const state: LoadState = !wanted || !got || got.key !== key ? "loading" : got.state
  return { state, day: state === "ready" ? (got?.data ?? null) : null, refresh }
}

type FindGot = { q: string; state: "ready" | "error"; rows: ApiBookingPatient[] }

/** Patient search as the user types: at least 2 characters, one request after a short pause, the older one cancelled. */
export function usePatientSearch(q: string) {
  const term = q.trim()
  const [got, setGot] = React.useState<FindGot | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const active = term.length >= 2
  const key = `${term}#${attempt}`

  React.useEffect(() => {
    if (term.length < 2) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      searchBookingPatients(term, ctl.signal).then(
        (res) => setGot({ q: key, state: "ready", rows: res.data }),
        (e) => {
          if (!aborted(e)) setGot({ q: key, state: "error", rows: [] })
        }
      )
    }, 250)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [term, key])

  const retry = React.useCallback(() => setAttempt((n) => n + 1), [])
  const state: "idle" | LoadState = !active ? "idle" : !got || got.q !== key ? "loading" : got.state
  return { state, rows: state === "ready" ? (got?.rows ?? []) : [], retry }
}

/** The patient the page was opened for (?patient=MRN): found by the same search, taken only on an exact file number. */
export function usePrefilledPatient(mrn: string | undefined) {
  const [got, setGot] = React.useState<{ mrn: string; patient: ApiBookingPatient | null } | null>(null)

  React.useEffect(() => {
    if (!mrn || mrn.length < 2) return
    const ctl = new AbortController()
    searchBookingPatients(mrn, ctl.signal).then(
      (res) => setGot({ mrn, patient: res.data.find((p) => p.mrn === mrn) ?? (res.data.length === 1 ? res.data[0] : null) }),
      (e) => {
        if (!aborted(e)) setGot({ mrn, patient: null })
      }
    )
    return () => ctl.abort()
  }, [mrn])

  if (!mrn || mrn.length < 2) return { loading: false, patient: null }
  if (!got || got.mrn !== mrn) return { loading: true, patient: null }
  return { loading: false, patient: got.patient }
}

/** What a failed booking means for the form. */
export type BookFailure = "taken" | "forbidden" | "failed"

export function bookFailure(e: unknown): BookFailure {
  if (e instanceof ApiError) {
    if (e.code === "slot_taken") return "taken"
    if (e.status === 403) return "forbidden"
    if (e.status === 422 && e.fieldErrors?.start) return "taken"
  }
  return "failed"
}
