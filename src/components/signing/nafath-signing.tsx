"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { nafath, NAFATH_POLL_MS, NAFATH_TTL_SEC, type NafathStart } from "@/lib/signing/nafath"
import { Icon, type IconName } from "@/components/ds/icon"
import { useAuthMode } from "@/components/shell/session"

/*
 * Nafath signing, shared by every module that signs documents (Billing contracts today, HR employee contracts later).
 * The module owns its dialog and what "signed" means for its record; this owns the Nafath round trip: send the request
 * on the signer's national ID, show the number to pick, count down, poll until approved / declined / expired.
 */

export type NafathPhase = { step: 1 } | { step: 2; req: NafathStart; left: number } | { step: "expired" | "rejected" }

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`

/**
 * The Nafath round trip for one signer. `send` starts the request (rejects when Nafath doesn't answer), `check` polls at
 * once ("Check again"), `restart` goes back to step 1. Step 2 counts down every second and polls every NAFATH_POLL_MS;
 * `onApproved` gets the Nafath transaction id. `demo` opens on step 2 with a frozen timer (dev stories).
 */
export function useNafathSigning({
  nationalId,
  requestId,
  locale,
  onApproved,
  demo,
}: {
  nationalId: string | undefined
  requestId: string
  locale: string
  onApproved: (transId: string) => void
  demo?: boolean
}) {
  // Nafath is a third-party service that is not connected on the real session (D101): the request is never sent there.
  const blocked = useAuthMode() === "api" && !demo
  const [phase, setPhase] = React.useState<NafathPhase>(demo ? { step: 2, req: { transId: "NFD-DEMO", random: "47", expiresInSec: 161 }, left: 161 } : { step: 1 })
  const polling = React.useRef(false)

  const check = React.useCallback(async () => {
    if (phase.step !== 2 || polling.current || !nationalId) return
    polling.current = true
    try {
      const { status } = await nafath.status({ nationalId, transId: phase.req.transId, random: phase.req.random })
      if (status === "COMPLETED") onApproved(phase.req.transId)
      else if (status === "EXPIRED") setPhase({ step: "expired" })
      else if (status === "REJECTED") setPhase({ step: "rejected" })
    } catch {
      // A missed poll is retried on the next tick.
    } finally {
      polling.current = false
    }
  }, [phase, nationalId, onApproved])

  // The timers read the latest check through a ref, so the countdown re-render doesn't restart them.
  const checkRef = React.useRef(check)
  React.useEffect(() => {
    checkRef.current = check
  }, [check])
  const step2 = phase.step === 2
  React.useEffect(() => {
    if (!step2 || demo) return
    const tick = setInterval(() => setPhase((p) => (p.step === 2 ? (p.left <= 1 ? { step: "expired" } : { ...p, left: p.left - 1 }) : p)), 1000)
    const id = setInterval(() => void checkRef.current(), NAFATH_POLL_MS)
    return () => {
      clearInterval(tick)
      clearInterval(id)
    }
  }, [step2, demo])

  const send = async () => {
    if (!nationalId || blocked) return
    const req = await nafath.start({ nationalId, service: "DigitalSigning", local: locale === "ar" ? "ar" : "en", requestId })
    setPhase({ step: 2, req, left: req.expiresInSec ?? NAFATH_TTL_SEC })
  }

  return { phase, send, check, restart: () => setPhase({ step: 1 }), blocked }
}

function Strip({ tone, icon, children }: { tone: "info" | "destructive"; icon: IconName; children: React.ReactNode }) {
  return (
    <p role={tone === "info" ? undefined : "alert"} className={cn("flex items-start gap-2 rounded-lg p-3 text-xs", tone === "info" ? "bg-info-soft text-info-soft-foreground" : "bg-destructive-soft text-destructive-soft-foreground")}>
      <Icon name={icon} size={18} className="shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
    </p>
  )
}

/** Step 2: the number to pick in Nafath, the expiry countdown, the 3 steps and "this updates by itself". */
export function NafathApproval({ number, left, requester }: { number: string; left: number; requester: string }) {
  const t = useTranslations("common.nafath")
  return (
    <>
      <div className="flex flex-col items-center gap-1 rounded-xl bg-accent px-4 py-6 text-center">
        <span className="text-sm text-foreground">{t("pick")}</span>
        <span className="text-5xl leading-tight font-bold text-primary tabular-nums" aria-live="polite">
          {number}
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums" role="timer">
          <Icon name="timer-1" size={16} />
          {t("expires", { time: `⁦${mmss(left)}⁩` })}
        </span>
      </div>
      <ol className="flex flex-col gap-3">
        {[t("step1"), t("step2", { center: requester }), t("step3", { n: number })].map((s, i) => (
          <li key={i} className="flex items-center gap-3 text-sm text-foreground">
            <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
              {i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>
      <Strip tone="info" icon="timer-1">
        {t("waiting")}
      </Strip>
    </>
  )
}

/** Expired or declined: nothing was signed; the dialog offers a new request. */
export function NafathOutcome({ outcome }: { outcome: "expired" | "rejected" }) {
  const t = useTranslations("common.nafath")
  return (
    <Strip tone="destructive" icon="warning-2">
      <span className="font-medium">{t(outcome)}</span> · {t(`${outcome}Text`)}
    </Strip>
  )
}
