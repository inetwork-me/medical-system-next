"use client"

import * as React from "react"

import {
  ApiError,
  changeMyPassword,
  endMySession,
  getAccount,
  putAccount,
  uploadMyPhoto,
  type AccountInput,
  type ApiAccount,
} from "@/lib/api"
import { riyadhDayOf } from "@/lib/calendar"
import { useAuthMode } from "@/components/shell/session"
import { ACCOUNT_DEFAULT, SET_TODAY, type Account } from "./data"
import { identity } from "./services/identity"
import { saveAccount, updateUser, useAccount, useRules, useSecurity, useUser, writeAudit } from "./store"
import { ME_USER, type Device } from "./users-data"

export type SaveResult = { ok: true } | { ok: false; kind: "mobile" | "failed" }
export type PhotoResult = { ok: true; url: string } | { ok: false }
export type PasswordResult = { ok: true } | { ok: false; reason: "current" | "used" | "failed" }

/** What the page shows besides the form: the work email, sign-in facts, the lock on critical alerts and the devices. */
export type AccountView = {
  email: string
  initials: string
  /** "app", "sms" or "email" when 2-step is on. */
  twoStepMethod?: "app" | "sms" | "email"
  twoStep: boolean
  nafathLinked: boolean
  /** The Nafath link waits for an outside service (D49). */
  nafathConnected: boolean
  criticalLocked: boolean
  minLength: number
  /** Date the password last changed (YYYY-MM-DD), empty when it never did. */
  passwordChanged: string
  /** The current device first. */
  devices: Device[]
}

export type AccountSource = {
  saved: Account
  view: AccountView
  state: "loading" | "error" | "ready"
  reload: () => void
  live: boolean
  save: (next: Account) => Promise<SaveResult>
  uploadPhoto: (file: File) => Promise<PhotoResult>
  changePassword: (current: string, next: string, signOutOthers: boolean) => Promise<PasswordResult>
  signOut: (d: Device) => Promise<boolean>
  signOutOthers: () => Promise<boolean>
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("")

function toAccount(a: ApiAccount): Account {
  const p = a.profile
  return {
    ...ACCOUNT_DEFAULT,
    name: { en: p.name_en, ar: p.name_ar },
    title: { en: p.title_en, ar: p.title_ar },
    headline: { en: p.title_en, ar: p.title_ar },
    mobile: p.mobile,
    photo: p.photo_url ?? undefined,
    language: a.preferences.language ?? undefined,
    startPage: a.preferences.start_page ?? "/dashboard",
    calendar: a.preferences.calendar_view ?? "day",
    passwordChanged: a.sign_in.password_changed_at ? riyadhDayOf(a.sign_in.password_changed_at) : "",
    mentions: a.alerts.mentions,
    daily: a.alerts.daily_summary,
  }
}

function toView(a: ApiAccount): AccountView {
  const devices: Device[] = a.sessions
    .map((s) => ({ id: String(s.id), kind: s.kind, name: { en: "", ar: "" }, ip: s.ip ?? undefined, at: s.last_seen_at ?? "", os: s.os, browserKey: s.browser, current: s.current }))
    .sort((x, y) => Number(y.current) - Number(x.current))
    .map(({ current, ...d }) => {
      void current
      return d
    })
  const m = a.sign_in.two_step.method
  return {
    email: a.profile.email,
    initials: initialsOf(a.profile.name_en || a.profile.name_ar),
    twoStep: a.sign_in.two_step.enabled,
    twoStepMethod: m === "authenticator" ? "app" : (m ?? undefined),
    nafathLinked: a.sign_in.nafath.linked,
    nafathConnected: a.sign_in.nafath.connected,
    criticalLocked: a.alerts.critical_locked,
    minLength: a.sign_in.min_length,
    passwordChanged: a.sign_in.password_changed_at ? riyadhDayOf(a.sign_in.password_changed_at) : "",
    devices,
  }
}

const toInput = (f: Account): AccountInput => ({
  name_en: f.name.en,
  name_ar: f.name.ar,
  title_en: f.title.en,
  title_ar: f.title.ar,
  mobile: f.mobile,
  language: f.language ?? "en",
  start_page: f.startPage,
  calendar_view: f.calendar,
  mentions: f.mentions,
  daily_summary: f.daily,
})

/**
 * My account's data. On the real session (`api`) one GET fills every card, a save answers with the whole page, and a photo,
 * a password change and a sign-out are one call each. In the sample build (`mock`) it all comes from the Settings store.
 */
export function useAccountSource(locale: "en" | "ar"): AccountSource {
  const mode = useAuthMode()
  const live = mode === "api"
  const mockSaved = useAccount()
  const me = useUser(ME_USER)
  const rules = useRules()
  const security = useSecurity()

  const [page, setPage] = React.useState<ApiAccount | null>(null)
  const [state, setState] = React.useState<"loading" | "error" | "ready">(live ? "loading" : "ready")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    getAccount(ctl.signal).then(
      (res) => {
        setPage(res.data)
        setState("ready")
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setState("error")
      }
    )
    return () => ctl.abort()
  }, [live, attempt])

  const reload = React.useCallback(() => {
    setState("loading")
    setAttempt((n) => n + 1)
  }, [])

  const saved = React.useMemo<Account>(() => (live ? (page ? toAccount(page) : { ...ACCOUNT_DEFAULT }) : { ...mockSaved, language: mockSaved.language ?? locale }), [live, page, mockSaved, locale])

  const view = React.useMemo<AccountView>(() => {
    if (live && page) return toView(page)
    return {
      email: me?.email ?? "",
      initials: me?.initials ?? "",
      twoStep: !!me?.twoStep,
      twoStepMethod: me?.twoStepMethod,
      nafathLinked: true,
      nafathConnected: true,
      criticalLocked: !!rules.find((r) => r.id === "critical-lab")?.urgent,
      minLength: security.minLength,
      passwordChanged: mockSaved.passwordChanged,
      devices: me?.devices ?? [],
    }
  }, [live, page, me, rules, security.minLength, mockSaved.passwordChanged])

  const save = React.useCallback(
    async (next: Account): Promise<SaveResult> => {
      if (!live) {
        saveAccount(next)
        writeAudit({ what: { en: "Updated my account", ar: "حدّث حسابه" }, where: "account" })
        return { ok: true }
      }
      try {
        const res = await putAccount(toInput(next))
        setPage(res.data)
        return { ok: true }
      } catch (e) {
        if (e instanceof ApiError && e.fieldErrors?.mobile) return { ok: false, kind: "mobile" }
        return { ok: false, kind: "failed" }
      }
    },
    [live]
  )

  const uploadPhoto = React.useCallback(
    async (file: File): Promise<PhotoResult> => {
      if (!live) {
        const url = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.readAsDataURL(file)
        })
        saveAccount({ photo: url })
        return { ok: true, url }
      }
      try {
        const res = await uploadMyPhoto(file)
        const url = res.data.photo_url ?? ""
        setPage((p) => (p ? { ...p, profile: { ...p.profile, photo_url: url || null } } : p))
        return { ok: true, url }
      } catch {
        return { ok: false }
      }
    },
    [live]
  )

  const changePassword = React.useCallback(
    async (current: string, next: string, signOutOthers: boolean): Promise<PasswordResult> => {
      if (!live) {
        const r = await identity.changePassword(current, next)
        if (!r.ok) return { ok: false, reason: "current" }
        if (signOutOthers) updateUser(ME_USER, { devices: (me?.devices ?? []).slice(0, 1) })
        saveAccount({ passwordChanged: SET_TODAY })
        writeAudit({ what: { en: `Changed my password${signOutOthers ? " · signed out other devices" : ""}`, ar: "غيّر كلمة المرور" }, where: "account" })
        return { ok: true }
      }
      try {
        const res = await changeMyPassword({ current_password: current, new_password: next, new_password_confirmation: next, sign_out_others: signOutOthers })
        const at = res.data.password_changed_at ?? new Date().toISOString()
        setPage((p) =>
          p
            ? { ...p, sign_in: { ...p.sign_in, password_changed_at: at }, sessions: signOutOthers ? p.sessions.filter((s) => s.current) : p.sessions }
            : p
        )
        return { ok: true }
      } catch (e) {
        const f = e instanceof ApiError ? e.fieldErrors : undefined
        if (f?.current_password) return { ok: false, reason: "current" }
        if (f?.new_password) return { ok: false, reason: "used" }
        return { ok: false, reason: "failed" }
      }
    },
    [live, me?.devices]
  )

  const signOut = React.useCallback(
    async (d: Device): Promise<boolean> => {
      if (!live) {
        updateUser(ME_USER, { devices: (me?.devices ?? []).filter((y) => y.id !== d.id) })
        writeAudit({ what: { en: `Signed out of ${d.name.en}`, ar: `طلع من ${d.name.ar}` }, where: "account" })
        return true
      }
      try {
        await endMySession(Number(d.id))
        setPage((p) => (p ? { ...p, sessions: p.sessions.filter((s) => String(s.id) !== d.id) } : p))
        return true
      } catch {
        return false
      }
    },
    [live, me?.devices]
  )

  const signOutOthers = React.useCallback(async (): Promise<boolean> => {
    if (!live) {
      const others = (me?.devices ?? []).slice(1)
      updateUser(ME_USER, { devices: (me?.devices ?? []).slice(0, 1) })
      writeAudit({ what: { en: `Signed out of ${others.length} other devices`, ar: `طلع من ${others.length} أجهزة ثانية` }, where: "account" })
      return true
    }
    try {
      await endMySession("others")
      setPage((p) => (p ? { ...p, sessions: p.sessions.filter((s) => s.current) } : p))
      return true
    } catch {
      return false
    }
  }, [live, me?.devices])

  return { saved, view, state, reload, live, save, uploadPhoto, changePassword, signOut, signOutOthers }
}
