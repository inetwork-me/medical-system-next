"use client"

import * as React from "react"

import type { ApiBranch } from "@/lib/api"
import { CODE_ATTEMPTS, LOGIN_ATTEMPTS } from "@/lib/auth-utils"
import { DEMO_ACCOUNT } from "@/lib/mock/auth"

/**
 * State shared across the auth steps (lives in the (auth) layout, which persists between its pages):
 * who is signing in, where the code was sent, remaining attempts. Pages opened directly fall back to the
 * design's sample values so every screen still renders.
 */
type FlowState = {
  /** Sign in: e-mail or mobile typed on the login screen */
  identifier: string
  keepSignedIn: boolean
  loginAttemptsLeft: number
  /** Sign up: mobile (05…) the code went to */
  signupMobile: string
  /** Reset: e-mail or mobile the reset code went to */
  resetTarget: string
  /** Sign in on the API: the temp tokens live here, in memory only (never storage, cookie or URL). A reload drops them. */
  twoFactorToken: string | null
  /** Reset on the API: the challenge the code step uses, in memory only (never storage, cookie or URL). A reload drops it. */
  resetChallenge: string | null
  /** The code step, from the API: masked email the code went to, tries left, seconds before a resend. */
  codeSentTo: string | null
  codeTriesLeft: number
  resendIn: number
  branchToken: string | null
  branches: ApiBranch[]
  /** Sign in on the API: when the account lock ends (ms since epoch), from the API's retry_after. */
  lockedUntil: number | null
  /** Shown once on the sign-in page: the code or branch step ran out of time. */
  expired: boolean
  /** Shown once on the sign-in page: the code was wrong until the API ended the step. */
  codeTriesUsed: boolean
}

const initial: FlowState = {
  identifier: "", // starts empty: a pre-filled value got the typed email appended to it
  keepSignedIn: true,
  loginAttemptsLeft: LOGIN_ATTEMPTS,
  signupMobile: "0554182290",
  resetTarget: DEMO_ACCOUNT.email,
  twoFactorToken: null,
  resetChallenge: null,
  codeSentTo: null,
  codeTriesLeft: CODE_ATTEMPTS,
  resendIn: 0,
  branchToken: null,
  branches: [],
  lockedUntil: null,
  expired: false,
  codeTriesUsed: false,
}

const Ctx = React.createContext<{ state: FlowState; set: (patch: Partial<FlowState>) => void } | null>(null)

export function AuthFlowProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState(initial)
  const set = React.useCallback((patch: Partial<FlowState>) => setState((s) => ({ ...s, ...patch })), [])
  return <Ctx.Provider value={{ state, set }}>{children}</Ctx.Provider>
}

export function useAuthFlow() {
  const ctx = React.useContext(Ctx)
  if (!ctx) throw new Error("useAuthFlow outside AuthFlowProvider")
  return ctx
}
