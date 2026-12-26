"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import type { Reach } from "@/lib/patient-reach"
import { useAuthMode } from "@/components/shell/session"
import {
  LINK_DAYS,
  availability,
  choiceValid,
  deliver,
  destinationOf,
  initialChoice,
  toRel,
  validEmail,
  type DeliverResult,
  type HandOver,
  type SendChannel,
  type SendChoice,
  type SendDoc,
} from "@/lib/patient-send"
import type { AuditEntry } from "@/modules/settings/store"
import { Icon, type IconName } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export type { SendChoice } from "@/lib/patient-send"

const ORDER: SendChannel[] = ["sms", "whatsapp", "email", "printed"]
const ICON: Record<"sms" | "whatsapp" | "email", IconName> = { sms: "call", whatsapp: "message", email: "sms" }
/** Keeps a Latin run (a phone number) left-to-right inside Arabic text. */
const ltr = (s: string) => `⁦${s}⁩`

/** State for one send: the choice, a setter, and whether Send may be pressed. */
export function useSendToPatient(reach: Reach, opts: { prefer?: SendChannel; exclude?: SendChannel[] } = {}) {
  // SMS, WhatsApp and email are third-party services that are not connected on the real session (D101): only Printed works there.
  const live = useAuthMode() === "api"
  const [choice, setChoice] = React.useState<SendChoice>(() => {
    const c = initialChoice(reach, live ? "printed" : opts.prefer)
    // A channel this send can't use (Home care: Printed) is never the starting one: fall back to SMS.
    return opts.exclude?.includes(c.channel) ? { ...c, channel: "sms", to: destinationOf(reach, "sms") } : c
  })
  const [tried, setTried] = React.useState(false)
  const set = React.useCallback((patch: Partial<SendChoice>) => setChoice((c) => ({ ...c, ...patch })), [])
  const pick = React.useCallback((channel: SendChannel) => setChoice((c) => ({ ...c, channel, to: destinationOf(reach, channel) })), [reach])
  return { reach, choice, set, pick, valid: choiceValid(reach, choice) && (!live || choice.channel === "printed"), tried, setTried, live }
}
export type SendState = ReturnType<typeof useSendToPatient>

/**
 * DS Widgets › "Widget / Send to patient" (Channel = SMS / WhatsApp / Email / Printed × LTR / RTL): "Send to the patient
 * by *" · a 4-way segmented control (SMS rightmost in Arabic; channels without a destination are disabled, with the
 * reason under it) · Link expires + Send to (Copies + Hand over to for Printed), side by side from 420 px of body ·
 * Email: "Send the password by SMS on its own" · "Also show it in the Nabdi app" (off and disabled without an account)
 * · an info notice for the channel. Send to is prefilled from the patient record and edited for this send only.
 */
export function SendToPatient({
  state,
  doc = "request",
  className,
  disabled,
  fixedExpiry,
  expiryLabel,
  notice,
  passwordSms = true,
  flow,
  switchedOff,
}: {
  state: SendState
  doc?: SendDoc
  className?: string
  /** v16.0: channels this send can't use, with the reason shown under the control (Home care: Printed for live tracking). */
  disabled?: Partial<Record<SendChannel, string>>
  /** v16.0: the link's lifetime is fixed (Home care: "When the visit ends"); the select shows it, locked. */
  fixedExpiry?: string
  /** Label of that field when it isn't "Link expires" (Home care: "Link stops"). */
  expiryLabel?: string
  /** The notice for a channel, when the caller words it (Home care's tracking link). */
  notice?: (channel: SendChannel) => string
  /** Email: offer "Send the password by SMS on its own" (off for links that open with the date of birth). */
  passwordSms?: boolean
  /** Guided-flow hooks (v17.0): `data-flow` on the block, and `<flow>-channel`, `-to`, `-app` on its parts. */
  flow?: string
  /** The whole block is shown but switched off (D49): no channel of this send works yet. Nothing on it says what is on the patient's file. */
  switchedOff?: boolean
}) {
  const t = useTranslations("send")
  const ta = useTranslations("common.availability")
  const ar = useLocale() === "ar"
  const id = React.useId()
  const { reach: r, choice: c, set, pick, tried } = state
  const avail = switchedOff ? { sms: null, whatsapp: null, email: null, printed: null } : availability(r)
  const b = (x: { en: string; ar: string }) => (ar ? x.ar : x.en)
  const first = b(r.name).split(" ")[0]
  const off = [
    ...ORDER.map((ch) => avail[ch]).filter((x, i, a): x is NonNullable<typeof x> => !!x && a.indexOf(x) === i).map((x) => t(`unavailable.${x}`)),
    ...ORDER.flatMap((ch) => (disabled?.[ch] && !avail[ch] ? [disabled[ch]!] : [])),
  ]
  const toError =
    tried && c.channel !== "printed" && !choiceValid(r, c) ? t(c.channel === "email" ? "emailError" : "phoneError") : undefined
  const email = c.channel === "email"

  return (
    <div className={cn("@container/stp flex flex-col gap-4", className)} data-flow={flow}>
      <div className="flex flex-col gap-1.5" data-flow={flow && `${flow}-channel`}>
        <span id={`${id}-by`} className="text-xs font-medium text-foreground">
          {t("label")}
          <span aria-hidden className="ms-0.5 text-destructive">
            *
          </span>
        </span>
        <Segmented
          value={c.channel}
          onValueChange={pick}
          aria-labelledby={`${id}-by`}
          options={ORDER.map((ch) => {
            const third = state.live && ch !== "printed"
            return { value: ch, label: t(`channel.${ch}`), disabled: switchedOff || !!avail[ch] || !!disabled?.[ch] || third, title: switchedOff && ch === "printed" ? ta("notAvailable") : third ? ta("thirdParty") : avail[ch] ? t(`unavailable.${avail[ch]}`) : disabled?.[ch] }
          })}
        />
        {off.length > 0 && <span className="text-xs text-muted-foreground">{off.join(" · ")}</span>}
        {state.live && <span className="text-xs text-muted-foreground">{ta("thirdParty")}</span>}
        {switchedOff && <span className="text-xs text-muted-foreground">{`${t("channel.printed")} · ${ta("notAvailable")}`}</span>}
      </div>

      <div className={cn("grid gap-4", c.channel === "printed" ? "@[420px]/stp:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "@[420px]/stp:grid-cols-2")}>
        {c.channel === "printed" ? (
          <>
            <SelectField label={t("copies")} value={String(c.copies)} onChange={(v) => set({ copies: Number(v) })} options={[1, 2, 3].map((n) => ({ value: String(n), label: t("copiesN", { n }) }))} disabled={switchedOff} />
            <SelectField
              label={t("handOver")}
              value={c.handOver}
              onChange={(v) => set({ handOver: v as HandOver })}
              options={(r.child ? (["either", "guardian"] as HandOver[]) : (["either", "patient"] as HandOver[])).map((h) => ({ value: h, label: t(`handOverOpt.${h}`) }))}
              disabled={switchedOff}
            />
          </>
        ) : (
          <>
            {fixedExpiry ? (
              <SelectField label={expiryLabel ?? t("expires")} value="fixed" onChange={() => {}} options={[{ value: "fixed", label: fixedExpiry }]} disabled />
            ) : (
              <SelectField label={expiryLabel ?? t("expires")} value={String(c.linkDays)} onChange={(v) => set({ linkDays: Number(v) })} options={LINK_DAYS.map((d) => ({ value: String(d), label: t(`after.${d}`) }))} />
            )}
            <div className="flex min-w-0 flex-col gap-1.5" data-flow={flow && `${flow}-to`}>
              <Label htmlFor={`${id}-to`}>
                {t("sendTo")}
                <span aria-hidden className="text-destructive">
                  *
                </span>
              </Label>
              <SendToInput id={`${id}-to`} channel={c.channel} value={c.to} onChange={(to) => set({ to })} onBlur={() => state.setTried(true)} rel={email ? undefined : b(r.relation)} invalid={!!toError} describedBy={toError ? `${id}-err` : undefined} ar={ar} />
              {toError && (
                <p id={`${id}-err`} className="text-xs text-destructive">
                  {toError}
                </p>
              )}
            </div>
          </>
        )}
      </div>

      <div className="flex flex-col gap-3">
        {email && passwordSms && (
          <CheckRow id={`${id}-pw`} checked={c.passwordSms && !!r.mobile} disabled={!r.mobile} onChange={(v) => set({ passwordSms: v })} label={t("passwordSms")} hint={r.mobile ? <bdi>{ltr(r.mobile)}</bdi> : t("unavailable.noMobile")} />
        )}
        <CheckRow
          flow={flow && `${flow}-app`}
          id={`${id}-app`}
          checked={!switchedOff && !state.live && c.app && r.app}
          disabled={switchedOff || state.live || !r.app}
          onChange={(v) => set({ app: v })}
          label={t("app")}
          hint={switchedOff || state.live ? ta("thirdParty") : !r.app ? t("noApp") : r.child ? t("appGuardian", { name: first }) : t("appPatient", { name: first })}
        />
      </div>

      <p className="flex items-start gap-2.5 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
        <Icon name="info-circle" size={18} className="mt-px shrink-0" />
        <span>{notice ? notice(c.channel) : t(`notice.${c.channel}`, { name: first, doc: t(`doc.${doc}`) })}</span>
      </p>
    </div>
  )
}

function SelectField({ label, value, onChange, options, disabled }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; disabled?: boolean }) {
  const id = React.useId()
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className={cn("w-full min-w-0", disabled && "disabled:bg-muted disabled:opacity-100")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/**
 * Send to: the number (or email) stays left-to-right; the owner ("· father") follows it — at the end in English, next
 * to the icon in Arabic so the line reads "+966 55 218 4410 · الأب" as in the design.
 */
function SendToInput({ id, channel, value, onChange, onBlur, rel, invalid, describedBy, ar }: { id: string; channel: "sms" | "whatsapp" | "email"; value: string; onChange: (v: string) => void; onBlur: () => void; rel?: string; invalid: boolean; describedBy?: string; ar: boolean }) {
  const suffix = rel ? <span className="shrink-0 text-sm whitespace-nowrap text-foreground">· {rel}</span> : undefined
  const icon = <Icon name={ICON[channel]} size={20} className="shrink-0 text-muted-foreground" />
  return (
    <Input
      id={id}
      dir="ltr"
      type={channel === "email" ? "email" : "tel"}
      inputMode={channel === "email" ? "email" : "tel"}
      autoComplete="off"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      startIcon={
        ar && suffix ? (
          <>
            {icon}
            {suffix}
          </>
        ) : (
          icon
        )
      }
      end={ar ? undefined : suffix}
      style={rel ? { flex: "0 1 auto", width: fitWidth(value), maxWidth: "100%" } : undefined}
      className="min-w-0"
    />
  )
}

/** Hug the typed number so "· father" sits right after it: digits and "+" are ~1ch, spaces ~0.45ch. */
const fitWidth = (v: string) => {
  const spaces = (v.match(/\s/g) ?? []).length
  return `calc(${Math.max(6, v.length - spaces) + 0.5}ch + ${(spaces * 0.45).toFixed(2)}ch)`
}

function CheckRow({ id, checked, disabled, onChange, label, hint, flow }: { id: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string; hint?: React.ReactNode; flow?: string }) {
  return (
    <label data-flow={flow} htmlFor={id} className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm", disabled ? "cursor-not-allowed text-muted-foreground" : "cursor-pointer text-foreground")}>
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} />
      <span>{label}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

/* ------------------------------------------------------------------ after Send */

/**
 * The words for toasts, built from the channel actually used: `parts(choice)` → ["WhatsApp", "the Nabdi app"];
 * `join([...])` → "Dr. Ahmed Zaki, WhatsApp and the Nabdi app" / «د. أحمد زكي والواتساب وتطبيق نبضي»;
 * `line(choice)` → "Email to the father · password by SMS · Nabdi app" (invoices).
 */
export function useSendWords(reach: Reach) {
  const t = useTranslations("send")
  const ar = useLocale() === "ar"
  const parts = (c: Pick<SendChoice, "channel" | "app">) => [t(`via.${c.channel}`), ...(c.app && reach.app ? [t("via.app")] : [])]
  const join = (list: string[]) => {
    if (ar) return list.join(" و")
    if (list.length <= 1) return list.join("")
    return `${list.slice(0, -1).join(", ")} ${t("via.and")} ${list.at(-1)}`
  }
  const line = (c: SendChoice) =>
    [
      c.channel === "printed" ? t("line.printed") : t(`line.${c.channel}`, { rel: ar ? toRel(reach.relation, true) : reach.relation.en }),
      ...(c.channel === "email" && c.passwordSms && reach.mobile ? [t("line.password")] : []),
      ...(c.app && reach.app ? [t("line.app")] : []),
    ].join(" · ")
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  /** "sent by WhatsApp and the Nabdi app" / «وصلت بالواتساب وتطبيق نبضي»; printed: "printed and handed over". */
  const sentBy = (c: Pick<SendChoice, "channel" | "app">) =>
    c.channel === "printed" ? t("sentByPrinted", { app: String(c.app && reach.app) }) : t("sentBy", { list: join(parts(c)) })
  return { parts, join, line, cap, sentBy }
}

/**
 * Hands the choice to the gateway (and logs it), then tells staff if WhatsApp fell back to SMS or the message failed.
 * Printed opens print (watermark + number come from the document's print view).
 */
export function useDeliver() {
  const t = useTranslations("send")
  const ar = useLocale() === "ar"
  return (c: SendChoice, r: Reach, ctx: { no: string; where: AuditEntry["where"] }) => {
    const report = (res: DeliverResult) => {
      if (res.state === "fellBack") toast.info(t("fallback"), { description: <bdi>{t("fallbackText", { phone: ltr(res.to) })}</bdi> })
      if (res.state === "failed") toast.warning(t("failed"), { description: <bdi>{t("failedText", { phone: ltr(res.to) })}</bdi> })
    }
    void deliver(c, r, { ...ctx, ar }).then(report)
    if (c.channel === "printed" && typeof window !== "undefined") window.setTimeout(() => window.print(), 400)
  }
}

export { validEmail }

/**
 * A dialog that is only the Send to the patient block, with optional content above it (Billing › Send invoice puts
 * the Summary there; Physio's home program and food plan use it bare). `onSent` gets the choice after the send is
 * logged and handed to the gateway; the caller stores it and shows the toast.
 */
export function SendToPatientDialog({
  title,
  description,
  reach,
  doc = "request",
  no,
  where,
  prefer,
  width = "sm:max-w-130",
  onSent,
  onOpenChange,
  children,
  flow,
}: {
  title: string
  description?: React.ReactNode
  reach: Reach
  doc?: SendDoc
  no: string
  where: AuditEntry["where"]
  prefer?: SendChannel
  /** Dialog width class (Send invoice is 560 in the design). */
  width?: string
  onSent: (c: SendChoice) => void
  onOpenChange: (open: boolean) => void
  children?: React.ReactNode
  /** Guided-flow hooks (v17.0): the block's parts (see SendToPatient) and `<flow>-send` on the Send button. */
  flow?: string
}) {
  const t = useTranslations("send")
  const state = useSendToPatient(reach, { prefer })
  const deliverIt = useDeliver()
  const send = () => {
    state.setTried(true)
    if (!state.valid) return
    deliverIt(state.choice, reach, { no, where })
    onSent(state.choice)
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      icon="send-2"
      width={width}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={send} disabled={!state.valid} data-flow={flow && `${flow}-send`}>
          {t("confirm")}
        </Button>
      }
    >
      {children}
      <SendToPatient state={state} doc={doc} flow={flow} />
    </ResponsiveDialog>
  )
}
