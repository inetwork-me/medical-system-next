"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, sendPatientMessage, type ApiPatientMsgChip, type ApiPatientMsgSaved, type ApiPatientThread } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { useLive } from "./chat-live"
import { Off } from "./inbox-live-parts"
import { MESSAGE_MAX, fillPatientTemplate, firstName, planMessage } from "./patient-live-rules"
import { CHIPS, CHIP_LABEL, usePatientDate } from "./patient-msgs"
import { smsParts } from "./services/patient-gateway"

/*
 * The quick templates and the message box of a patient conversation on the API (MSG-12). A message is checked and stored; the SMS and
 * WhatsApp service is not connected, so it waits there and the screen says so. The server decides every rule again.
 */

const CHIP_KEY: Record<(typeof CHIPS)[number], ApiPatientMsgChip | null> = { "tpl-reminder": "reminder", "tpl-results": null, "tpl-late": "late", "tpl-directions": "directions" }

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-pm`)

/** What the toast after Send or Try again says: how the message will go, and that it has not gone yet. */
export function useQueuedToast() {
  const { t } = useLive()
  const tc = useTranslations("common")
  return (channel: "sms" | "whatsapp") => toast.info(t(channel === "whatsapp" ? "pmLive.queuedWa" : "pmLive.queuedSms"), { description: tc("availability.thirdParty") })
}

export function PatientComposer({ th, onSaved, onRefused }: { th: ApiPatientThread; onSaved: (saved: ApiPatientMsgSaved) => void; onRefused: () => void }) {
  const { t, b, l, locale } = useLive()
  const tc = useTranslations("common")
  const pdate = usePatientDate()
  const queued = useQueuedToast()
  const [text, setText] = React.useState("")
  const [chip, setChip] = React.useState<ApiPatientMsgChip | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [now, setNow] = React.useState(0)
  // One key for a message: pressing Send again after a lost answer finds the first one. Another text is another message.
  const key = React.useRef<{ key: string; text: string } | null>(null)

  const name = l(firstName(th.patient, locale === "ar" ? "ar" : "en"))
  const g = th.patient.sex === "f" ? "f" : "m"
  const third = tc("availability.thirdParty")
  const template = chip ? th.chips[chip] : null
  const plan = planMessage(text, th, template, now)
  const say = (reason: string | undefined) =>
    reason === "empty"
      ? t("pm.errEmpty")
      : reason === "clinical"
        ? t("pm.errClinical")
        : reason === "no_consent"
          ? t("pm.errNoConsent", { name, g })
          : reason === "no_mobile"
            ? t("pmLive.noMobile")
            : null

  const write = (value: string) => {
    setText(value)
    setNow(Date.now())
    setError(null)
  }

  const applyChip = (id: ApiPatientMsgChip) => {
    const x = th.chips[id]
    if (!x) return
    write(fillPatientTemplate(x, { ...th.patient, language: th.language }, th.appointment, pdate))
    setChip(id)
    toast.info(t("toasts.templateApplied"), { description: t("toasts.templateAppliedText") })
  }

  const post = (message: { text: string; template_id: number | null; send_key: string }) => {
    setBusy(true)
    setError(null)
    sendPatientMessage(th.id, message)
      .then(({ data }) => {
        key.current = null
        onSaved(data)
        queued(data.message.channel)
        setText((x) => (x.trim() === message.text ? "" : x))
        setChip(null)
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) return
        const why = e instanceof ApiError ? say(e.reason) : null
        if (why) {
          setError(why)
          onRefused()
          return
        }
        // The text stays in the box; the same key makes the second try the same message.
        toast.error(t("pmLive.sendFailed"), { description: t("pmLive.sendFailedText"), retry: () => post(message) })
      })
      .finally(() => setBusy(false))
  }

  const go = () => {
    if (busy) return
    const why = say(planMessage(text, th, template, now).error)
    if (why) return setError(why)
    const clean = text.trim()
    if (key.current?.text !== clean) key.current = { key: newKey(), text: clean }
    post({ text: clean, template_id: template?.id ?? null, send_key: key.current.key })
  }

  return (
    <>
      <div data-flow="ms-pt-chips" className="flex flex-wrap gap-1.5">
        {CHIPS.map((id) => {
          const k = CHIP_KEY[id]
          const on = k !== null && th.chips[k] !== null
          return (
            <button
              key={id}
              type="button"
              disabled={!on || busy}
              title={on ? undefined : k === null ? third : tc("availability.notAvailable")}
              onClick={() => k && applyChip(k)}
              className={cn(
                "inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                on && chip === k ? "border-primary bg-accent text-primary" : "bg-card text-foreground",
                on ? "hover:bg-muted/60" : "cursor-not-allowed opacity-50"
              )}
            >
              {b(CHIP_LABEL[id])}
            </button>
          )
        })}
      </div>
      <Off label={third}>
        <div className={cn("flex items-center gap-2 rounded-[10px] border bg-card py-2 ps-3 pe-2", error ? "border-destructive" : "border-input")}>
          <input
            data-flow="ms-pt-text"
            dir="auto"
            value={text}
            maxLength={MESSAGE_MAX}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault()
                go()
              }
            }}
            placeholder={t("pm.ph", { name })}
            aria-label={t("pm.ph", { name })}
            aria-invalid={!!error || undefined}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <Button size="sm" data-flow="ms-pt-send" onClick={go} disabled={busy}>
            <Icon name="send-2" size={18} />
            {busy ? t("pm.sending") : t("actions.send")}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        {!error && text.trim() && (
          <p className="text-xs text-muted-foreground">
            {t("pm.length", smsParts(text.trim()))}
            {plan.note && <> · {plan.note === "noWhatsapp" ? t("pm.noWhatsapp", { name, g }) : t("pm.waTemplateOnly")}</>}
          </p>
        )}
      </Off>
    </>
  )
}
