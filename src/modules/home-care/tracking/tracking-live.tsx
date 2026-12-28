"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, homeVisitState, openHomeVisit, readHomeVisit, sendHomeVisitDirections, type ApiHomeVisitPage, type ApiHomeVisitState } from "@/lib/api"
import { BirthDateField, type BirthValue } from "@/components/ds/birth-date"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

/** The page asks again this often, only while it is on the screen. */
const EVERY = 30_000
/** After this many failed reads in a row the times on the page are too old to show. */
const FAILS = 3
const KEPT = "his.visit-key"

const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" })
/** Keeps a Latin run left to right inside Arabic text. */
const ltr = (s: string) => `\u2066${s}\u2069`
const clock = (at: string) => ltr(TIME.format(new Date(at)))
const telOf = (phone: string) => `tel:${phone.replace(/\s/g, "")}`

type Phase = "loading" | "failed" | "wait" | ApiHomeVisitState
type View = { phase: Phase; visit: ApiHomeVisitPage | null; endedAt: string | null }
const at = (phase: Phase): View => ({ phase, visit: null, endedAt: null })

/** The key of the link: taken out of the address at once, and kept for this tab so that a reload and the other language still work. */
function takeKey(): string {
  const url = new URL(window.location.href)
  const raw = url.searchParams.get("token")
  // Anything a key cannot be counts as no key: the server then says that the link is not valid.
  const given = raw === null ? null : /^[\w-]{1,100}$/.test(raw) ? raw : ""
  try {
    if (given === null) return sessionStorage.getItem(KEPT) ?? ""
    sessionStorage.setItem(KEPT, given)
  } catch {
    // A browser that keeps nothing: the key stays in the address, or a reload would lose it.
    return given ?? ""
  }
  window.history.replaceState(null, "", url.pathname)
  return given
}

/** What a failed call means for the page. A group that is suspended or unknown looks like a link that is not valid. */
const phaseOf = (e: unknown): Phase => (e instanceof ApiError ? (e.status === 429 ? "wait" : e.status === 403 || e.status === 404 ? "invalid" : "failed") : "failed")

/**
 * The tracking page of a home visit on the API (`/t?token=`): the date of birth first, then the planned time, the ambulance and the first names of the team. No GPS
 * and no map are connected, so the place of the map says so and no minutes are shown. The server decides everything: the lock, the limits and when a link stops.
 */
export function TrackingLive() {
  const { t } = useText()
  const [view, setView] = React.useState<View>(() => at("loading"))
  const [phone, setPhone] = React.useState("")
  const [tried, setTried] = React.useState(0)
  const key = React.useRef("")

  React.useEffect(() => {
    const c = new AbortController()
    const load = async () => {
      if (!key.current) key.current = takeKey()
      try {
        // Also without a key: the answer is "not valid" with the phone of the hospital.
        const { state, hospital } = await homeVisitState(key.current, c.signal)
        setPhone(hospital.phone)
        if (state !== "open") return setView(at(state))
        const read = await readHomeVisit(key.current, c.signal)
        setView({ phase: read.state, visit: read.visit, endedAt: read.ended_at })
      } catch (e) {
        if (!c.signal.aborted) setView(at(phaseOf(e)))
      }
    }
    void load()
    return () => c.abort()
  }, [tried])

  const open = view.phase === "open"
  React.useEffect(() => {
    if (!open) return
    const c = new AbortController()
    let fails = 0
    let last = Date.now()
    let running = false
    const read = async () => {
      if (document.hidden || running) return
      running = true
      last = Date.now()
      try {
        const r = await readHomeVisit(key.current, c.signal)
        fails = 0
        setView({ phase: r.state, visit: r.visit, endedAt: r.ended_at })
      } catch (e) {
        if (c.signal.aborted) return
        const phase = phaseOf(e)
        fails += 1
        if (phase === "invalid") setView(at(phase))
        else if (fails >= FAILS) setView(at("failed"))
      } finally {
        running = false
      }
    }
    const timer = window.setInterval(() => void read(), EVERY)
    const shown = () => {
      if (!document.hidden && Date.now() - last >= EVERY) void read()
    }
    document.addEventListener("visibilitychange", shown)
    return () => {
      c.abort()
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", shown)
    }
  }, [open])

  if (view.phase === "loading")
    return (
      <section role="status" aria-label={t("tracking.loading")} className="flex animate-pulse flex-col gap-4 rounded-xl border bg-card p-4 motion-reduce:animate-none">
        <span className="size-10 rounded-lg bg-muted" />
        <span className="h-6 w-2/3 rounded bg-muted" />
        <span className="h-4 w-full rounded bg-muted" />
        <span className="h-10 w-full rounded-lg bg-muted" />
      </section>
    )
  if (view.phase === "ask")
    return <Gate onOpen={(visit) => setView({ phase: "open", visit, endedAt: null })} onStop={(phase) => setView(at(phase))} openWith={(date) => openHomeVisit(key.current, date)} />
  if (view.phase === "open" && view.visit) return <Live v={view.visit} phone={phone} send={(text) => sendHomeVisitDirections(key.current, text)} onLeft={(n) => setView((x) => (x.visit ? { ...x, visit: { ...x.visit, directions_left: n } } : x))} onClosed={() => setTried((n) => n + 1)} />
  return (
    <Stopped
      phase={view.phase}
      endedAt={view.endedAt}
      phone={phone}
      onRetry={() => {
        setView(at("loading"))
        setTried((n) => n + 1)
      }}
    />
  )
}

function useText() {
  const t = useTranslations("homeCare")
  const ar = useLocale() === "ar"
  const pick = (en: string | null, a: string | null) => (ar ? a || en : en || a) ?? ""
  return { t, pick }
}

/** Only with a phone on file: no made-up number. */
function CallButton({ phone, className }: { phone: string; className?: string }) {
  const { t } = useText()
  if (!phone) return null
  return (
    <Button asChild className={className}>
      <a href={telOf(phone)}>
        <Icon name="call" size={20} />
        {t("tracking.call")}
      </a>
    </Button>
  )
}

/* ------------------------------------------------------------------ date-of-birth gate */

/** The states a wrong date or a late press can end in. */
const STOPS: Record<string, Phase> = { home_visit_locked: "locked", home_visit_ended: "ended", home_visit_cancelled: "cancelled", home_visit_over: "over" }

/** The gate shows nothing about the patient: anyone who holds the link sees it. The server compares the date and counts the tries. */
function Gate({ openWith, onOpen, onStop }: { openWith: (date: string) => ReturnType<typeof openHomeVisit>; onOpen: (visit: ApiHomeVisitPage) => void; onStop: (phase: Phase) => void }) {
  const { t } = useText()
  const [dob, setDob] = React.useState<BirthValue>({ birthDate: "", birthHijri: "", birthEstimated: false })
  const [error, setError] = React.useState<string>()
  const [busy, setBusy] = React.useState(false)
  const open = async () => {
    if (busy) return
    if (!dob.birthDate) return setError(t("tracking.dobMissing"))
    setBusy(true)
    try {
      onOpen((await openWith(dob.birthDate)).visit)
    } catch (e) {
      setBusy(false)
      const stop = e instanceof ApiError && e.reason ? STOPS[e.reason] : undefined
      if (stop) return onStop(stop)
      if (e instanceof ApiError && e.reason === "home_visit_wrong_date") return setError(t("tracking.dobWrongLeft", { n: typeof e.details?.left === "number" ? e.details.left : 0 }))
      const phase = phaseOf(e)
      if (phase === "invalid") return onStop(phase)
      setError(t(phase === "wait" ? "tracking.wait" : "tracking.failedText"))
    }
  }
  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-primary">
        <Icon name="lock" size={20} />
      </span>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-foreground">{t("tracking.titleNoMap")}</h1>
        <p className="text-sm text-muted-foreground">{t("tracking.gateTextNoMap")}</p>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void open()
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
              today={DAY.format(new Date())}
              eitherCalendar
            />
          )}
        </Field>
        <Button type="submit" loading={busy}>
          {t("tracking.openNoMap")}
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">{t("tracking.logged")}</p>
    </section>
  )
}

/* ------------------------------------------------------------------ stopped, not valid, failed */

function Stopped({ phase, endedAt, phone, onRetry }: { phase: Phase; endedAt: string | null; phone: string; onRetry: () => void }) {
  const { t } = useText()
  const again = useTranslations("common.actions")
  const locked = phase === "locked"
  const [title, text] =
    phase === "locked"
      ? [t("tracking.lockedTitle"), t("tracking.lockedText")]
      : phase === "ended"
        ? [t("tracking.endedTitle"), endedAt ? t("tracking.endedNoMap", { time: clock(endedAt) }) : t("tracking.endedNoTime")]
        : phase === "cancelled"
          ? [t("tracking.endedTitle"), t("tracking.cancelledNoMap")]
          : phase === "over"
            ? [t("tracking.endedTitle"), t("tracking.overNoMap")]
            : phase === "failed"
              ? [t("tracking.failed"), t("tracking.failedText")]
              : phase === "wait"
                ? [t("tracking.failed"), t("tracking.wait")]
                : [t("tracking.missing"), t("tracking.invalidText")]
  return (
    <section className="flex flex-col items-center gap-3 rounded-xl border bg-card p-6 text-center">
      <span className={locked ? "flex size-12 items-center justify-center rounded-full bg-destructive-soft text-destructive" : "flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"}>
        <Icon name={locked ? "lock" : phase === "failed" || phase === "wait" ? "danger" : phase === "ended" ? "tick-circle" : "link-2"} size={24} />
      </span>
      <h1 className="text-lg font-semibold text-foreground">{title}</h1>
      <p className="text-sm text-muted-foreground">
        <bdi>{text}</bdi>
      </p>
      {(phase === "failed" || phase === "wait") && (
        <Button variant="outline" className="w-full" onClick={onRetry}>
          {again("tryAgain")}
        </Button>
      )}
      <CallButton phone={phone} className="w-full" />
      {phone && (
        <p className="text-xs text-muted-foreground">
          <bdi>{t("tracking.phone", { phone: ltr(phone) })}</bdi>
        </p>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ after the gate */

type Send = (text: string) => ReturnType<typeof sendHomeVisitDirections>

function Live({ v, phone, send, onLeft, onClosed }: { v: ApiHomeVisitPage; phone: string; send: Send; onLeft: (n: number) => void; onClosed: () => void }) {
  const { t, pick } = useText()
  const off = useTranslations("common.availability")
  const [gate, setGate] = React.useState(false)
  const patient = pick(v.patient_en, v.patient_ar)
  const hello = v.guardian ?? patient
  const planned = v.status === "assigned"
  const window = ltr(`${TIME.format(new Date(v.window_from))}–${TIME.format(new Date(v.window_to))}`)
  const about = v.planned_at ? t("tracking.about", { time: clock(v.planned_at) }) : window
  const rows: [string, string][] = [
    [t("tracking.arriving"), v.status === "at_patient" ? t("tracking.arrived") : about],
    [t("tracking.ambulance"), v.unit ? [ltr(v.unit), v.plate && ltr(v.plate)].filter(Boolean).join(" · ") : "—"],
    [t("tracking.team"), v.team.map((c) => t("tracking.member", { name: pick(c.name_en, c.name_ar), role: t(`crewRole.${c.role}`).toLowerCase() })).join(" · ") || "—"],
  ]
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-foreground">
          {planned ? t("tracking.plannedTitle", { name: hello }) : v.status === "at_patient" ? t("tracking.withYou", { name: hello }) : v.guardian ? t("tracking.hiGuardian", { name: v.guardian, patient }) : t("tracking.hi", { name: patient })}
        </h1>
        <p className="text-xs text-muted-foreground">
          <bdi>{t("tracking.visit", { window })}</bdi>
        </p>
      </div>
      {planned ? (
        v.planned_at && (
          <p className="flex items-start gap-2.5 rounded-xl border bg-card p-4 text-sm text-foreground">
            <Icon name="clock" size={20} className="mt-px shrink-0 text-primary" />
            <bdi>{t("tracking.plannedNoMap", { time: clock(v.planned_at) })}</bdi>
          </p>
        )
      ) : (
        <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border bg-muted p-6 text-center text-sm text-muted-foreground">
          <Icon name="gps" size={24} />
          {off("thirdParty")}
        </div>
      )}
      <dl className="flex flex-col rounded-xl border bg-card px-4">
        {rows.map(([k, val]) => (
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
        <CallButton phone={phone} />
      </ButtonGroup>
      <p className="text-xs text-muted-foreground">{t("tracking.stops")}</p>
      {gate && <GateDialog left={v.directions_left} send={send} onLeft={onLeft} onClosed={onClosed} onOpenChange={setGate} />}
      <span className="sr-only" aria-live="polite">
        {v.status === "on_the_way" ? about : ""}
      </span>
    </>
  )
}

/** Gate directions: how to find the door, for the crew and the dispatcher of this visit only (D444). A failed send keeps what was typed. */
function GateDialog({ left, send, onLeft, onClosed, onOpenChange }: { left: number; send: Send; onLeft: (n: number) => void; onClosed: () => void; onOpenChange: (o: boolean) => void }) {
  const { t } = useText()
  const [text, setText] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | undefined>(() => (left > 0 ? undefined : t("tracking.directionsFull")))
  const submit = async () => {
    if (!text.trim() || busy) return
    setBusy(true)
    setError(undefined)
    try {
      onLeft((await send(text.trim())).directions_left)
      toast.success(t("tracking.gateSent"), { description: t("tracking.gateSentText") })
      onOpenChange(false)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.status === 403) {
        // The link has stopped, or the 30 minutes are over: the page asks the server what it is now.
        onOpenChange(false)
        return onClosed()
      }
      if (e instanceof ApiError && e.reason === "home_visit_directions_full") {
        onLeft(0)
        return setError(t("tracking.directionsFull"))
      }
      setError(t(e instanceof ApiError && e.status === 429 ? "tracking.wait" : "tracking.notSent"))
    }
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      icon="location"
      title={t("tracking.gateTitleDialog")}
      description={t("tracking.gateTextDialog")}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void submit()} disabled={!text.trim() || left < 1} loading={busy}>
          {t("tracking.gateSend")}
        </Button>
      }
    >
      <Field label={t("tracking.gateLabel")} error={error}>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={t("tracking.gatePh")} rows={3} maxLength={200} />
      </Field>
    </ResponsiveDialog>
  )
}
