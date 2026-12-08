"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { Link } from "@/i18n/navigation"
import { tenant, tenantName } from "@/lib/tenant"
import { BirthDateField, type BirthValue } from "@/components/ds/birth-date"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { CustomerLogo } from "@/components/brand/customer-logo"
import { NabdiLogo } from "@/components/brand/nabdi-logo"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { MAP, patientOf, toPx } from "../data"
import { useLive } from "../live"
import { LiveMap, streetPath, type View } from "../map"
import { hospitalPhone } from "../notify"
import { ltrRun } from "../parts"
import { etaNow, unitPos } from "../plan"
import { MAX_DOB_TRIES, dobLocked, dobMatches, linkState, trackingView } from "../rules"
import { logDirections, logOpen, useOpens, useUnits, useVisits } from "../store"
import { useHc } from "../text"
import type { Visit } from "../types"

const noop = () => () => {}
const UNLOCK = (token: string) => `ms.homeCare.t.${token}`
const readUnlocked = (token: string) => {
  try {
    return sessionStorage.getItem(UNLOCK(token)) === "1"
  } catch {
    return false
  }
}

/**
 * Public tracking page (`/t?token=…`, v16.0 · Figma "Secure tracking link · 390"): no sign-in. The hospital's identity in
 * the header, "Powered by Nabdi" in the footer. Opens with the patient's date of birth; then the map, the ETA, the
 * ambulance and plate, and the crew's first names and roles only; Call the hospital (primary) · Gate directions. The link
 * stops when the visit ends, and every opening is logged.
 */
export function TrackingPage() {
  const token = (useSearchParams().get("token") ?? "").toUpperCase()
  const visits = useVisits()
  const opens = useOpens()
  const v = token ? visits.find((x) => x.token === token) : undefined
  const state = linkState(v)
  // Wrong date-of-birth tries on this link (every opening is logged); after 5 the link locks and the patient calls us.
  const wrong = opens.filter((o) => o.token === token && !o.ok).length
  // This tab already passed the date-of-birth check (sessionStorage): read after hydration, so the server HTML (gate) matches.
  const [passed, setUnlocked] = React.useState(false)
  const remembered = React.useSyncExternalStore(
    noop,
    () => !!token && readUnlocked(token),
    () => false
  )
  const unlocked = passed || remembered
  React.useEffect(() => {
    // Every opening is logged, also when this tab already passed the date-of-birth check.
    if (token && state === "active" && readUnlocked(token)) logOpen(token, true)
  }, [token, state])
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-muted/40">
      <Header />
      <main className="flex flex-1 flex-col gap-4 p-4">
        {state === "invalid" ? (
          <Stopped kind="invalid" />
        ) : state === "ended" ? (
          <Stopped kind="ended" v={v!} />
        ) : unlocked ? (
          <Live v={v!} token={token} />
        ) : dobLocked(wrong) ? (
          <Stopped kind="locked" />
        ) : (
          <Gate
            v={v!}
            onOpen={() => {
              try {
                sessionStorage.setItem(UNLOCK(token), "1")
              } catch {}
              logOpen(token, true)
              setUnlocked(true)
            }}
            onWrong={() => logOpen(token, false)}
            triesLeft={MAX_DOB_TRIES - wrong}
          />
        )}
      </main>
      <footer className="flex items-center justify-center gap-2 border-t bg-card py-4 text-xs text-muted-foreground">
        <PoweredBy />
      </footer>
    </div>
  )
}

function PoweredBy() {
  const { t, locale } = useHc()
  return (
    <>
      <span>{t("tracking.poweredBy")}</span>
      <NabdiLogo height={14} locale={locale} />
    </>
  )
}

function Header() {
  const { t, locale, ar } = useHc()
  const token = useSearchParams().get("token") ?? ""
  const tn = tenant()
  return (
    <header className="flex items-center gap-3 border-b bg-card px-4 py-3">
      <CustomerLogo src={tn.logoUrl} size={32} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-foreground">{tenantName(tn, locale)}</span>
        <span className="text-xs text-muted-foreground">{t("title")}</span>
      </div>
      <Button variant="ghost" size="sm" asChild>
        <Link href={`/t?token=${encodeURIComponent(token)}`} locale={ar ? "en" : "ar"} lang={ar ? "en" : "ar"}>
          {ar ? "English" : "العربية"}
        </Link>
      </Button>
    </header>
  )
}

function CallButton({ className }: { className?: string }) {
  const { t } = useHc()
  return (
    <Button asChild className={className}>
      <a href={`tel:${hospitalPhone().replace(/\s/g, "")}`}>
        <Icon name="call" size={20} />
        {t("tracking.call")}
      </a>
    </Button>
  )
}

/* ------------------------------------------------------------------ date-of-birth gate */

/**
 * The gate shows nothing about the patient (anyone holding the link sees it): "Enter the patient's date of birth". Wrong
 * tries are logged; the 5th locks the link (the patient calls the hospital).
 */
function Gate({ v, onOpen, onWrong, triesLeft }: { v: Visit; onOpen: () => void; onWrong: () => void; triesLeft: number }) {
  const { t } = useHc()
  const p = patientOf(v.patientId)!
  const [dob, setDob] = React.useState<BirthValue>({ birthDate: "", birthHijri: "", birthEstimated: false })
  const [error, setError] = React.useState<string>()
  const open = () => {
    if (!dob.birthDate) return setError(t("tracking.dobMissing"))
    if (!dobMatches(dob.birthDate, p.birthDate)) {
      onWrong()
      return setError(t("tracking.dobWrongLeft", { n: triesLeft - 1 }))
    }
    onOpen()
  }
  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-primary">
        <Icon name="lock" size={20} />
      </span>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-foreground">{t("tracking.gateTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("tracking.gateText")}</p>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          open()
        }}
      >
        <Field label={t("tracking.dob")} required error={error}>
          {(c) => (
            <BirthDateField
              {...c}
              value={dob}
              onChange={(x) => {
                setDob(x)
                setError(undefined)
              }}
              placeholder={t("tracking.dobPh")}
            />
          )}
        </Field>
        <Button type="submit">{t("tracking.open")}</Button>
      </form>
      <p className="text-xs text-muted-foreground">{t("tracking.logged")}</p>
    </section>
  )
}

/* ------------------------------------------------------------------ stopped / invalid */

function Stopped({ kind, v }: { kind: "invalid" | "ended" | "locked"; v?: Visit }) {
  const { t, time } = useHc()
  if (kind === "locked")
    return (
      <section className="flex flex-col items-center gap-3 rounded-xl border bg-card p-6 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-destructive-soft text-destructive">
          <Icon name="lock" size={24} />
        </span>
        <h1 className="text-lg font-semibold text-foreground">{t("tracking.lockedTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("tracking.lockedText")}</p>
        <CallButton className="w-full" />
        <p className="text-xs text-muted-foreground">
          <bdi>{t("tracking.phone", { phone: ltrRun(hospitalPhone()) })}</bdi>
        </p>
      </section>
    )
  return (
    <section className="flex flex-col items-center gap-3 rounded-xl border bg-card p-6 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon name={kind === "ended" ? "tick-circle" : "link-2"} size={24} />
      </span>
      <h1 className="text-lg font-semibold text-foreground">{t(kind === "ended" ? "tracking.endedTitle" : "tracking.missing")}</h1>
      <p className="text-sm text-muted-foreground">
        <bdi>{kind === "ended" ? (v?.status === "cancelled" ? t("tracking.cancelledText") : t("tracking.endedText", { time: ltrRun(time(v?.doneAt)) })) : t("tracking.invalidText")}</bdi>
      </p>
      <CallButton className="w-full" />
      <p className="text-xs text-muted-foreground">
        <bdi>{t("tracking.phone", { phone: ltrRun(hospitalPhone()) })}</bdi>
      </p>
    </section>
  )
}

/* ------------------------------------------------------------------ the live page */

function Live({ v, token }: { v: Visit; token: string }) {
  const { t, b, time, win, first } = useHc()
  const live = useLive()
  const visits = useVisits()
  const units = useUnits()
  const [gate, setGate] = React.useState(false)
  const unit = v.ambulanceId ? units.find((u) => u.id === v.ambulanceId) : undefined
  const p = patientOf(v.patientId)!
  const fix = unit ? live.fixes[unit.id] : undefined
  const pos = unit ? unitPos(unit, visits, fix ?? undefined) : p.loc
  const eta = unit ? etaNow(unit, v, live.now, pos, !!fix) : v.etaAt
  const min = eta !== undefined ? Math.max(1, Math.ceil(eta - live.now)) : undefined
  // Planned (the link came before the ambulance left) → no live map yet; on the way → live; at the patient → with you.
  const view0 = trackingView(v)
  const onWay = view0 === "onTheWay"
  const planned = view0 === "planned"
  const crew = (unit?.crew ?? []).filter((c) => c.role !== "driver")
  // Crop the map around the ambulance and the home, keeping the card's shape.
  const a = toPx(pos)
  const h = toPx(p.loc)
  const cx = (a.x + h.x) / 2
  const cy = (a.y + h.y) / 2
  const w = Math.min(MAP.w, Math.max(300, Math.abs(a.x - h.x) * 2.2))
  const view: View = { x: Math.max(0, Math.min(MAP.w - w, cx - w / 2)), y: Math.max(0, Math.min(MAP.h - w * 0.7, cy - w * 0.35)), w, h: w * 0.7 }
  const greet = p.guardian ? t("tracking.hiGuardian", { name: b(p.guardian.name), patient: first(v) }) : t("tracking.hi", { name: first(v) })
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-foreground">
          {onWay ? greet : planned ? t("tracking.plannedTitle", { name: p.guardian ? b(p.guardian.name) : first(v) }) : t("tracking.withYou", { name: p.guardian ? b(p.guardian.name) : first(v) })}
        </h1>
        <p className="text-xs text-muted-foreground">
          <bdi>{t("tracking.visit", { window: ltrRun(win(v.window)) })}</bdi>
        </p>
      </div>
      {planned ? (
        <p className="flex items-start gap-2.5 rounded-xl border bg-card p-4 text-sm text-foreground">
          <Icon name="clock" size={20} className="mt-px shrink-0 text-primary" />
          <bdi>{eta !== undefined ? t("tracking.plannedText", { time: ltrRun(time(eta)) }) : t("tracking.plannedNoTime")}</bdi>
        </p>
      ) : (
      <LiveMap
        label={t("tracking.map")}
        view={view}
        className="rounded-xl border"
        pins={[
          { id: "home", at: p.loc, kind: "home", tone: "info", label: t("tracking.home") },
          ...(fix && onWay ? [{ id: "unit", at: pos, kind: "unit" as const, tone: "info" as const, label: t("tracking.min", { n: min ?? 0 }), strong: true }] : []),
        ]}
        paths={fix && onWay ? [{ pts: streetPath(pos, p.loc), tone: "info" }] : []}
      />
      )}
      <dl className="flex flex-col rounded-xl border bg-card px-4">
        {[
          [
            t("tracking.arriving"),
            onWay && eta !== undefined ? t("tracking.arrivingValue", { time: ltrRun(time(eta)), n: min ?? 0 }) : planned ? (eta !== undefined ? t("tracking.about", { time: ltrRun(time(eta)) }) : ltrRun(win(v.window))) : t("tracking.arrived"),
          ],
          [t("tracking.ambulance"), unit ? `${ltrRun(unit.id)} · ${ltrRun(unit.plate)}` : "—"],
          [t("tracking.team"), crew.map((c) => t("tracking.member", { name: b(c.name).split(" ")[0], role: t(`crewRole.${c.role}`).toLowerCase() })).join(" · ")],
        ].map(([k, val]) => (
          <div key={k} className="flex items-baseline gap-3 border-b py-3.5 last:border-b-0">
            <dt className="text-sm text-muted-foreground">{k}</dt>
            <dd className="ms-auto text-end text-sm text-foreground tabular-nums">
              <bdi>{val}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      <ButtonGroup className="*:flex-1">
        <Button variant="outline" onClick={() => setGate(true)}>
          <Icon name="location" size={20} />
          {t("tracking.gate")}
        </Button>
        <CallButton />
      </ButtonGroup>
      <p className="text-xs text-muted-foreground">{t("tracking.stops")}</p>
      {gate && <GateDialog token={token} onOpenChange={setGate} />}
      <span className="sr-only" aria-live="polite">
        {onWay && min !== undefined ? t("tracking.arrivingValue", { time: time(eta), n: min }) : ""}
      </span>
    </>
  )
}

/** Gate directions: the patient tells the crew how to find the door (gate colour, building, which entrance). */
function GateDialog({ token, onOpenChange }: { token: string; onOpenChange: (o: boolean) => void }) {
  const { t } = useHc()
  const [text, setText] = React.useState("")
  const send = () => {
    if (!text.trim()) return
    logDirections(token, text.trim())
    toast.success(t("tracking.gateSent"), { description: t("tracking.gateSentText") })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="location"
      title={t("tracking.gateTitleDialog")}
      description={t("tracking.gateTextDialog")}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={send} disabled={!text.trim()}>
          {t("tracking.gateSend")}
        </Button>
      }
    >
      <Field label={t("tracking.gateLabel")}>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={t("tracking.gatePh")} rows={3} maxLength={200} />
      </Field>
    </ResponsiveDialog>
  )
}
