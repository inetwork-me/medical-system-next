"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, ownerResend, ownerSignIn, ownerVerify } from "@/lib/api"
import { resendProblem, verifyProblem } from "@/lib/auth-code"
import { isEmail } from "@/lib/auth-utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { PasswordInput } from "@/components/ds/password-input"
import { toast } from "@/components/ds/toast"
import { OtpField } from "@/components/auth/otp-field"
import { AuthAlert, AuthTitle, LtrTarget, SubmitButton } from "@/components/auth/parts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

/** What the red alert above the form says after a failed password step (every case comes from the API's `code` and numbers). */
type Problem = { kind: "wrong"; left: number } | { kind: "locked" } | { kind: "tooMany"; seconds: number } | { kind: "notFound" } | { kind: "network" }

/** "Try again in 45 seconds" up to a minute, then whole minutes. */
const waitFor = (seconds: number) => (seconds <= 60 ? { unit: "seconds", count: Math.max(1, seconds) } : { unit: "minutes", count: Math.ceil(seconds / 60) })

function problemFrom(e: unknown): Problem {
  if (e instanceof ApiError) {
    if (e.code === "invalid_credentials") return { kind: "wrong", left: e.attemptsLeft ?? 0 }
    if (e.code === "locked") return { kind: "locked" }
    if (e.code === "too_many_requests") return { kind: "tooMany", seconds: e.retryAfter ?? 60 }
    if (e.code === "not_found") return { kind: "notFound" }
  }
  // network, a 5xx, or anything else the page has no text for
  return { kind: "network" }
}

type Step = { tempToken: string; codeSentTo: string | null; resendIn: number }

/**
 * Owner · Sign in (OWN-01, drawn from the staff sign-in, D57): title "Owner area", Email, Password, Sign in; then the code step
 * exactly like the staff code page (D69). Staff-only parts are not drawn: no Forgot password, no Keep me signed in (the owner
 * session is 8 hours), no Nafath. The temp token stays in memory. A right code starts the API's httpOnly session and the page
 * does a full load of the owner area.
 */
export function OwnerSignIn() {
  const t = useTranslations("owner")
  const ta = useTranslations("auth")
  const locale = useLocale()
  const [step, setStep] = React.useState<Step | null>(null)
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [errors, setErrors] = React.useState<{ email?: string; password?: string }>({})
  const [problem, setProblem] = React.useState<Problem | null>(null)
  const [notice, setNotice] = React.useState<"expired" | "triesUsed" | null>(null)
  const [loading, setLoading] = React.useState(false)

  // The code step.
  const [code, setCode] = React.useState("")
  const [codeError, setCodeError] = React.useState<string>()
  const [tries, setTries] = React.useState(3)
  const [shake, setShake] = React.useState(0)
  const [wait, setWait] = React.useState({ seconds: 0, key: 0 })

  const backToPassword = (why: typeof notice) => {
    setStep(null)
    setNotice(why)
    setPassword("")
    setCode("")
    setCodeError(undefined)
    setLoading(false)
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault()
    const v = email.trim()
    const errs: typeof errors = {}
    if (!v) errs.email = ta("errors.required")
    else if (!isEmail(v)) errs.email = t("signIn.emailInvalid")
    if (!password) errs.password = ta("errors.required")
    setErrors(errs)
    if (Object.keys(errs).length) return

    setLoading(true)
    setProblem(null)
    setNotice(null)
    try {
      const next = await ownerSignIn(v, password)
      setStep({ tempToken: next.tempToken, codeSentTo: next.codeSentTo, resendIn: next.resendIn })
      setTries(next.triesLeft)
      setWait((w) => ({ seconds: next.resendIn, key: w.key + 1 }))
      setCode("")
      setCodeError(undefined)
      setPassword("")
    } catch (err) {
      setProblem(problemFrom(err))
    }
    setLoading(false)
  }

  async function submitCode(value = code) {
    if (!step) return
    if (value.length < 6) return setCodeError(ta("otp.incomplete"))
    setLoading(true)
    try {
      await ownerVerify(step.tempToken, value)
      // The cookie is set. A full load drops every in-memory sign-in step and opens the owner area.
      window.location.replace(`/${locale}/owner`)
      return
    } catch (err) {
      setLoading(false)
      const p = verifyProblem(err)
      if (p.kind === "expired") backToPassword("expired")
      else if (p.kind === "over") backToPassword("triesUsed")
      else if (p.kind === "wrong") {
        setTries(p.triesLeft)
        setCodeError(ta("otp.wrong", { count: p.triesLeft }))
        setShake((n) => n + 1)
      } else if (p.kind === "tooMany") setCodeError(ta("login.tooMany", waitFor(p.seconds)))
      else setCodeError(ta("login.network"))
    }
  }

  async function resend() {
    if (!step) return
    try {
      const sent = await ownerResend(step.tempToken)
      setTries(sent.triesLeft)
      setWait((w) => ({ seconds: sent.resendIn, key: w.key + 1 }))
      setCodeError(undefined)
      setCode("")
      toast.success(ta("otp.resent"))
    } catch (err) {
      const p = resendProblem(err)
      if (p.kind === "expired") backToPassword("expired")
      else if (p.kind === "wait" || p.kind === "tooMany") setWait((w) => ({ seconds: p.seconds, key: w.key + 1 }))
      else setCodeError(p.kind === "failed" ? ta("otp.resendFailed") : ta("login.network"))
    }
  }

  if (step) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submitCode()
        }}
        noValidate
        className="contents"
      >
        <Button type="button" variant="ghost" size="sm" onClick={() => backToPassword(null)} className="-ms-3 self-start">
          <Icon name="arrow-left" size={20} />
          {ta("common.backToSignIn")}
        </Button>
        <AuthTitle icon="sms" title={t("code.title")} subtitle={t.rich("code.subtitle", { value: step.codeSentTo ?? "", target: LtrTarget })} />
        <OtpField
          value={code}
          onChange={(v) => {
            setCode(v)
            if (codeError && tries > 0) setCodeError(undefined)
          }}
          onComplete={(v) => void submitCode(v)}
          error={codeError}
          shakeKey={shake}
          onResend={() => void resend()}
          wait={wait}
        />
        <SubmitButton loading={loading}>{t("code.submit")}</SubmitButton>
      </form>
    )
  }

  const alert = (() => {
    if (!problem) return null
    switch (problem.kind) {
      case "wrong":
        return t("signIn.wrong", { count: problem.left })
      case "locked":
        return t("signIn.locked")
      case "tooMany":
        return ta("login.tooMany", waitFor(problem.seconds))
      case "notFound":
        return t("signIn.notFound")
      case "network":
        return ta("login.network")
    }
  })()

  return (
    <form onSubmit={submitPassword} noValidate className="contents">
      <AuthTitle title={t("signIn.title")} subtitle={t("signIn.subtitle")} />
      {notice && !alert && (
        <AuthAlert tone="info" icon="info-circle">
          {notice === "triesUsed" ? ta("login.codeTriesUsed") : ta("login.expired")}
        </AuthAlert>
      )}
      {alert && (
        <AuthAlert tone="destructive" icon="danger">
          {alert}
        </AuthAlert>
      )}
      <Field label={t("signIn.email")} error={errors.email}>
        <Input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          startIcon={<Icon name="sms" size={20} />}
          type="text"
          inputMode="email"
          autoComplete="username"
          dir="ltr"
        />
      </Field>
      <Field label={ta("common.password")} error={errors.password ?? (problem?.kind === "wrong" ? t("signIn.wrongField") : undefined)}>
        <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      </Field>
      <SubmitButton loading={loading}>{t("signIn.submit")}</SubmitButton>
    </form>
  )
}
