"use client"

import * as React from "react"

import {
  ApiError,
  deactivateUser,
  endUserSession,
  getUser,
  loginUrlFor,
  reactivateUser,
  resendUserInvite,
  resetUserTwoStep,
  type ApiAccess,
  type ApiUserDetail,
  type IdentityCheck,
} from "@/lib/api"
import { PERM_ACTIONS, type Access, type PermAction } from "@/lib/permissions"
import { useAuthMode } from "@/components/shell/session"
import { SET_TODAY } from "./data"
import { nowStamp, updateUser, useUser, useUsers, writeAudit } from "./store"
import { ROW_MODULES } from "./roles-data"
import { ME_USER, type Activity, type Device, type SetUser } from "./users-data"
import { toUser } from "./users-source"

export type CheckMethod = "person" | "video" | "nafath"

const CHECK: Record<CheckMethod, IdentityCheck> = { person: "in_person", video: "video", nafath: "nafath" }

/** A person who can take the open items. */
export type Taker = { id: string; user: SetUser }

export type UserPageState = "loading" | "ready" | "notfound" | "forbidden" | "error"

export type WriteResult = { ok: true } | { ok: false; code: "last_admin" | "move_to" | "failed" }

export type UserPageSource = {
  state: UserPageState
  user?: SetUser
  /** True on the real session. */
  live: boolean
  /** The page is the signed-in person's own: no Reset 2-step, no Deactivate. */
  isMe: boolean
  /** What they can do, from the API's answer (live). In the sample build the page works it out from the sample matrices. */
  access?: Access
  openItems: number
  /** People who can take the open items: active, same role. */
  takers: SetUser[]
  /** The only active admin: Deactivate is switched off. */
  lastAdmin: boolean
  reload: () => void
  resend: () => Promise<boolean>
  resetTwoStep: (how: CheckMethod) => Promise<WriteResult>
  deactivate: (moveTo: string, removeShared: boolean) => Promise<WriteResult>
  reactivate: () => Promise<boolean>
  /** Sign out of one device. `current` is true when it was the session making the request (the page then goes to sign-in). */
  signOut: (device: Device) => Promise<{ ok: boolean; current?: boolean }>
}

/** `YYYY-MM-DDTHH:mm` in the browser's time zone, the stamp the page's lines use. */
function localStamp(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16)
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Today in the browser's time zone, `YYYY-MM-DD`. */
export const todayLocal = () => localStamp(new Date().toISOString()).slice(0, 10)

/** The API's effective access as the screen's `Access` (only the modules and actions the matrix knows). */
function toAccess(a: ApiAccess): Access {
  const out: Access = { modules: {}, settings: {} }
  for (const m of ROW_MODULES) {
    const g = a.modules[m]
    if (!g) continue
    const grants: Partial<Record<PermAction, "all" | "own">> = {}
    for (const act of PERM_ACTIONS) if (g[act]) grants[act] = g[act]
    if (Object.keys(grants).length) out.modules[m] = grants
  }
  for (const [s, v] of Object.entries(a.settings)) out.settings[s] = v
  return out
}

/** API detail -> the screen's user (the list's conversion plus what only the page has). */
export function toUserDetail(d: ApiUserDetail): SetUser {
  const base = toUser(d)
  const devices: Device[] = d.devices.map((x) => ({
    id: String(x.id),
    kind: x.kind,
    name: { en: "", ar: "" },
    ip: x.ip ?? undefined,
    at: x.last_seen_at ?? "",
    os: x.os,
    browserKey: x.browser,
  }))
  const activity: Activity[] = d.activity.map((x) => ({ at: localStamp(x.at), kind: x.kind, what: { en: x.summary ?? "", ar: x.summary_ar ?? x.summary ?? "" } }))
  return {
    ...base,
    twoStepMethod: d.two_step_method === "authenticator" ? "app" : (d.two_step_method ?? undefined),
    twoStepSince: d.two_step_since ?? undefined,
    deactivatedAt: d.deactivated_at ?? undefined,
    extra: d.extra.length ? d.extra : undefined,
    devices,
    activity,
    me: d.is_me,
  }
}

const takerOf = (t: ApiUserDetail["takers"][number]): SetUser => ({
  id: String(t.id),
  initials: "",
  name: { en: t.name_en, ar: t.name_ar },
  email: "",
  mobile: "",
  roles: [],
  roleNames: t.role_en ? [{ en: t.role_en, ar: t.role_ar ?? t.role_en }] : [],
  branches: [],
  status: "active",
  twoStep: false,
  since: "",
})

/**
 * One user on the page. On the real session one GET fills everything (profile, roles, access, devices, activity) and each
 * action answers with the page again, so nothing is read twice. In the sample build the page works on the Settings store as
 * before.
 */
export function useUserPage(id: string): UserPageSource {
  const live = useAuthMode() === "api"

  /* ---- sample build ---- */
  const mockUser = useUser(id)
  const mockUsers = useUsers()

  /* ---- real session ---- */
  const [detail, setDetail] = React.useState<ApiUserDetail | null>(null)
  const [fail, setFail] = React.useState<{ id: string; kind: "notfound" | "forbidden" | "error" } | null>(null)
  const [attempt, setAttempt] = React.useState(0)

  const validId = Number.isInteger(Number(id)) && Number(id) >= 1

  React.useEffect(() => {
    if (!live || !validId) return
    const num = Number(id)
    const ctl = new AbortController()
    getUser(num, ctl.signal).then(
      (res) => {
        setFail(null)
        setDetail(res.data)
      },
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setFail({ id, kind: e instanceof ApiError && e.status === 404 ? "notfound" : e instanceof ApiError && e.status === 403 ? "forbidden" : "error" })
      }
    )
    return () => ctl.abort()
  }, [live, id, validId, attempt])

  const reload = React.useCallback(() => {
    setFail(null)
    setDetail(null)
    setAttempt((n) => n + 1)
  }, [])

  const current = live && detail && String(detail.id) === id ? detail : null
  const liveUser = React.useMemo(() => (current ? toUserDetail(current) : undefined), [current])
  const liveTakers = React.useMemo(() => (current ? current.takers.map(takerOf) : []), [current])

  const put = (d: ApiUserDetail) => setDetail(d)

  const resend = React.useCallback(async (): Promise<boolean> => {
    if (!live) {
      if (!mockUser) return false
      updateUser(mockUser.id, { invitedAt: nowStamp() })
      writeAudit({ what: { en: `Resent the invite to ${mockUser.name.en}`, ar: `أعاد إرسال الدعوة لـ ${mockUser.name.ar}` }, where: "users" })
      return true
    }
    try {
      await resendUserInvite(Number(id))
      // The answer is the list row; the page reads its own data again so the days left are the fresh ones.
      const res = await getUser(Number(id))
      put(res.data)
      return true
    } catch {
      return false
    }
  }, [live, id, mockUser])

  const resetTwoStep = React.useCallback(
    async (how: CheckMethod): Promise<WriteResult> => {
      if (!live) {
        if (!mockUser) return { ok: false, code: "failed" }
        updateUser(mockUser.id, { twoStep: false })
        const checked = { person: ["in person", "حضورياً"], video: ["by video call", "بمكالمة فيديو"], nafath: ["with Nafath", "بنفاذ"] }[how]
        writeAudit({ what: { en: `Reset 2-step for ${mockUser.name.en} · identity checked ${checked[0]}`, ar: `أعاد ضبط التحقق لـ ${mockUser.name.ar} · تأكد من هويته ${checked[1]}` }, where: "users" })
        return { ok: true }
      }
      try {
        put((await resetUserTwoStep(Number(id), CHECK[how])).data)
        return { ok: true }
      } catch {
        return { ok: false, code: "failed" }
      }
    },
    [live, id, mockUser]
  )

  const deactivate = React.useCallback(
    async (moveTo: string, removeShared: boolean): Promise<WriteResult> => {
      if (!live) {
        if (!mockUser) return { ok: false, code: "failed" }
        const taker = mockUsers.find((u) => u.id === moveTo)
        updateUser(mockUser.id, { status: "deactivated", deactivatedAt: nowStamp(), devices: [], sharedAccess: removeShared ? undefined : mockUser.sharedAccess, openItems: undefined })
        writeAudit({
          what: {
            en: `Deactivated ${mockUser.name.en}${taker ? ` · open items moved to ${taker.name.en}` : ""}${removeShared ? " · removed from shared mailboxes and chats" : ""}`,
            ar: `أوقف حساب ${mockUser.name.ar}${taker ? ` · الأشغال انتقلت لـ ${taker.name.ar}` : ""}${removeShared ? " · انشال من الصناديق المشتركة والمحادثات" : ""}`,
          },
          where: "users",
        })
        return { ok: true }
      }
      try {
        put((await deactivateUser(Number(id), moveTo ? { move_to: Number(moveTo) } : {})).data)
        return { ok: true }
      } catch (e) {
        if (e instanceof ApiError && e.code === "last_admin") return { ok: false, code: "last_admin" }
        if (e instanceof ApiError && e.status === 422 && e.fieldErrors?.move_to) return { ok: false, code: "move_to" }
        return { ok: false, code: "failed" }
      }
    },
    [live, id, mockUser, mockUsers]
  )

  const reactivate = React.useCallback(async (): Promise<boolean> => {
    if (!live) {
      if (!mockUser) return false
      updateUser(mockUser.id, { status: "active", deactivatedAt: undefined })
      writeAudit({ what: { en: `Turned ${mockUser.name.en}'s account back on`, ar: `رجّع تفعيل حساب ${mockUser.name.ar}` }, where: "users" })
      return true
    }
    try {
      put((await reactivateUser(Number(id))).data)
      return true
    } catch {
      return false
    }
  }, [live, id, mockUser])

  const signOut = React.useCallback(
    async (device: Device): Promise<{ ok: boolean; current?: boolean }> => {
      if (!live) {
        if (!mockUser) return { ok: false }
        updateUser(mockUser.id, { devices: (mockUser.devices ?? []).filter((y) => y.id !== device.id) })
        writeAudit({ what: { en: `Signed ${mockUser.name.en} out of ${device.name.en}`, ar: `طلّع ${mockUser.name.ar} من ${device.name.ar}` }, where: "users" })
        return { ok: true }
      }
      try {
        const res = await endUserSession(Number(id), Number(device.id))
        if (res.data.current) {
          // The session making this request is gone: the next call would be refused, so go to sign-in now.
          window.location.assign(loginUrlFor(window.location.pathname))
          return { ok: true, current: true }
        }
        setDetail((d) => (d ? { ...d, devices: d.devices.filter((x) => String(x.id) !== device.id) } : d))
        return { ok: true }
      } catch {
        return { ok: false }
      }
    },
    [live, id, mockUser]
  )

  if (!live) {
    const items = mockUser?.openItems?.count ?? 0
    const lastAdmin = !!mockUser && mockUser.roles.includes("admin") && mockUsers.filter((u) => u.status === "active" && u.roles.includes("admin")).length <= 1
    return {
      state: mockUser ? "ready" : "notfound",
      user: mockUser,
      live: false,
      isMe: mockUser?.id === ME_USER,
      openItems: items,
      takers: mockUser ? mockUsers.filter((u) => u.status === "active" && u.id !== mockUser.id && u.roles.some((r) => mockUser.roles.includes(r))) : [],
      lastAdmin,
      reload,
      resend,
      resetTwoStep,
      deactivate,
      reactivate,
      signOut,
    }
  }

  const failed = live && !validId ? "notfound" : fail && fail.id === id ? fail.kind : null
  return {
    state: failed ?? (current ? "ready" : "loading"),
    user: liveUser,
    live: true,
    isMe: !!current?.is_me,
    access: current ? toAccess(current.access) : undefined,
    openItems: current?.open_items ?? 0,
    takers: liveTakers,
    lastAdmin: !!current?.last_admin,
    reload,
    resend,
    resetTwoStep,
    deactivate,
    reactivate,
    signOut,
  }
}

/** Today for the page's lines: the real day on the real session, the design's fixed day in the sample build. */
export const pageToday = (live: boolean) => (live ? todayLocal() : SET_TODAY)
