"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, exchangeCrossToken } from "@/lib/api"
import { readCrossToken } from "@/lib/cross-token"
import { Spinner } from "@/components/ds/spinner"
import { AuthTitle, BackLink } from "@/components/auth/parts"
import { resetTours } from "@/components/tour/tour"

type State = "working" | "expired" | "suspended" | "network"

/**
 * Landing page after "Sign in as" (OWN-06, D54). Reads `cross_token` from the `#`, takes it out of the address bar at once,
 * and trades it for the httpOnly session cookie (the API sends no token). Then a full load of the dashboard, so nothing from
 * before stays in memory. A used, timed-out or made-up link shows one message and a way back to sign-in.
 */
export function AuthCallback() {
  const t = useTranslations("auth")
  const locale = useLocale()
  const [state, setState] = React.useState<State>("working")
  // A ref, so a second run of the effect in development does not use up the one-time code twice.
  const started = React.useRef(false)

  React.useEffect(() => {
    if (started.current) return
    started.current = true

    const code = readCrossToken(window.location.hash)
    // Out of the address bar and the history entry before anything else happens.
    window.history.replaceState(null, "", window.location.pathname + window.location.search)

    // No usable code in the address is the same as a used one: nothing to exchange.
    ;(code ? exchangeCrossToken(code) : Promise.reject(new ApiError(401, "unauthenticated"))).then(
      () => {
        resetTours()
        window.location.replace(`/${locale}/dashboard`)
      },
      (e: unknown) => {
        if (e instanceof ApiError && e.status === 403) setState("suspended")
        else if (e instanceof ApiError && e.status >= 400 && e.status < 500) setState("expired")
        else setState("network")
      }
    )
  }, [locale])

  if (state === "working") {
    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center" role="status" aria-live="polite">
        <Spinner size="md" />
        <AuthTitle title={t("callback.title")} subtitle={t("callback.subtitle")} />
      </div>
    )
  }

  const key = state === "suspended" ? "suspended" : state === "network" ? "network" : "expired"
  return (
    <div className="contents">
      <AuthTitle icon="danger" tone="destructive" title={t(`callback.${key}Title`)} subtitle={t(`callback.${key}Subtitle`)} />
      <BackLink href="/login">{t("common.backToSignIn")}</BackLink>
    </div>
  )
}
