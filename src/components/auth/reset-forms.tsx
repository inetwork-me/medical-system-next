"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useRouter } from "@/i18n/navigation"
import { acceptInvite, requestReset, resetPassword } from "@/lib/api"
import type { AuthMode } from "@/lib/auth-mode"
import { resetRequestProblem, resetSaveProblem } from "@/lib/auth-code"
import { isEmail, normalizeSaudiMobile } from "@/lib/auth-utils"
import { mockSend } from "@/lib/mock/auth"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { PasswordInput } from "@/components/ds/password-input"
import { PasswordStrength, scorePassword } from "@/components/ds/password-strength"
import { Input } from "@/components/ui/input"
import { useAuthFlow } from "./flow"
import { AuthTitle, BackLink, SubmitButton } from "./parts"

/** Seconds in the API's "try again in" answers, as the sign-in page shows them. */
const wait = (seconds: number) => (seconds <= 60 ? { unit: "seconds", count: Math.max(1, seconds) } : { unit: "minutes", count: Math.ceil(seconds / 60) })

/**
 * Auth · Reset · Forgot password: e-mail or mobile → Send code → reset code.
 * mode "api": POST /api/auth/password/forgot. The answer is the same for every account, so the page always goes on; the code goes to
 * the account's email. The challenge stays in memory (flow provider). An hourly cap on codes comes back as "too many attempts".
 * mode "mock": the old demo behaviour.
 */
export function ForgotForm({ mode = "mock" }: { mode?: AuthMode }) {
  const t = useTranslations("auth")
  const router = useRouter()
  const { state, set } = useAuthFlow()
  const [value, setValue] = React.useState(state.identifier)
  const [error, setError] = React.useState<string>()
  const [loading, setLoading] = React.useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const v = value.trim()
    if (!v) return setError(t("errors.required"))
    if (!isEmail(v) && !normalizeSaudiMobile(v)) return setError(t("errors.identifier"))
    setLoading(true)
    if (mode === "api") {
      try {
        const step = await requestReset(v)
        set({ resetTarget: v, resetChallenge: step.challenge, codeTriesLeft: step.triesLeft, resendIn: step.resendIn })
        router.push("/forgot-password/verify")
      } catch (e) {
        const p = resetRequestProblem(e)
        setError(p.kind === "invalid" ? t("errors.identifier") : p.kind === "tooMany" ? t("login.tooMany", wait(p.seconds)) : t("login.network"))
        setLoading(false)
      }
      return
    }
    await mockSend()
    setLoading(false)
    set({ resetTarget: v })
    router.push("/forgot-password/verify")
  }

  return (
    <form onSubmit={submit} noValidate className="contents">
      <BackLink href="/login">{t("common.backToSignIn")}</BackLink>
      <AuthTitle icon="lock" title={t("forgot.title")} subtitle={t("forgot.subtitle")} />
      <Field label={t("common.emailOrMobile")} error={error}>
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          startIcon={<Icon name="sms" size={20} />}
          inputMode="email"
          autoComplete="username"
          dir="ltr"
          autoFocus
        />
      </Field>
      <SubmitButton loading={loading}>{t("forgot.submit")}</SubmitButton>
    </form>
  )
}

/**
 * Auth · Reset · New password: new password + strength, rules checklist, confirm → Password updated.
 * mode "api": POST /api/auth/password/reset; the reset token is the HttpOnly cookie the code step set, never seen here. The API ends every
 * session and does not sign the user in. "Used in your last 3" turns red when the API refuses with password_reused. A reset that is
 * not in progress (or has run out) is refused by the API and the page goes back to /forgot-password.
 * An invitation link (SET-04) opens this same page as /forgot-password/new#invite=<token>: the token is read from the address, removed from
 * it at once, and the password is saved with POST /api/auth/invite/accept instead. The page looks and reads the same.
 */
export function NewPasswordForm({ mode = "mock" }: { mode?: AuthMode }) {
  const t = useTranslations("auth")
  const router = useRouter()
  const [reused, setReused] = React.useState(false)
  const [pw, setPw] = React.useState("")
  const [confirm, setConfirm] = React.useState("")
  const [errors, setErrors] = React.useState<{ pw?: string; confirm?: string }>({})
  const [loading, setLoading] = React.useState(false)
  const level = scorePassword(pw)
  // The invitation token (one-time link from the email). A ref, so a second run of the effect in development does not lose it.
  const invite = React.useRef<string | null>(null)
  React.useEffect(() => {
    const m = /^#invite=([A-Za-z0-9_-]{16,128})$/.exec(window.location.hash)
    if (!m) return
    invite.current = m[1]
    window.history.replaceState(null, "", window.location.pathname + window.location.search)
  }, [])

  const rules = [
    { key: "length", ok: pw.length >= 8 },
    { key: "case", ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
    { key: "number", ok: /\d/.test(pw) },
    // Password history is checked by the server; shown as pending until then.
    { key: "history", ok: false, bad: reused },
  ] as const

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const errs: typeof errors = {}
    if (!pw) errs.pw = t("errors.required")
    else if (!rules.slice(0, 3).every((r) => r.ok)) errs.pw = t("errors.weak")
    if (!confirm) errs.confirm = t("errors.required")
    else if (confirm !== pw) errs.confirm = t("errors.mismatch")
    setErrors(errs)
    if (Object.keys(errs).length) return
    setLoading(true)
    if (mode === "api") {
      try {
        if (invite.current) await acceptInvite(invite.current, pw, confirm)
        else await resetPassword(pw, confirm)
        router.push("/forgot-password/done")
      } catch (e) {
        const p = resetSaveProblem(e)
        if (p.kind === "expired") return router.replace("/forgot-password")
        setLoading(false)
        if (p.kind === "reused") {
          setReused(true)
          setErrors({ pw: t("newPassword.reused") })
        } else if (p.kind === "weak") setErrors({ pw: t("errors.weak") })
        else setErrors({ pw: p.kind === "tooMany" ? t("login.tooMany", wait(p.seconds)) : t("login.network") })
      }
      return
    }
    await mockSend()
    setLoading(false)
    router.push("/forgot-password/done")
  }

  return (
    <form onSubmit={submit} noValidate className="contents">
      <BackLink href="/forgot-password/verify">{t("common.back")}</BackLink>
      <AuthTitle icon="lock" title={t("newPassword.title")} subtitle={t("newPassword.subtitle")} />
      <div className="flex flex-col gap-1.5">
        <Field label={t("newPassword.label")} error={errors.pw}>
          <PasswordInput
            value={pw}
            onChange={(e) => {
              setPw(e.target.value)
              setReused(false)
            }}
            autoComplete="new-password"
            autoFocus
          />
        </Field>
        <PasswordStrength level={level} />
      </div>
      <ul className="flex flex-col gap-1.5 rounded-lg bg-muted p-3" aria-label={t("newPassword.label")}>
        {rules.map((r) => (
          <li key={r.key} className={cn("flex items-center gap-2 text-xs", r.ok ? "text-foreground" : "bad" in r && r.bad ? "text-destructive" : "text-muted-foreground")}>
            <Icon name={r.ok ? "tick-circle" : "close-circle"} size={16} className={r.ok ? "text-success" : "bad" in r && r.bad ? "text-destructive" : "text-muted-foreground"} />
            {t(`newPassword.rules.${r.key}`)}
          </li>
        ))}
      </ul>
      <Field label={t("newPassword.confirm")} error={errors.confirm}>
        <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      </Field>
      <SubmitButton loading={loading}>{t("newPassword.submit")}</SubmitButton>
    </form>
  )
}
