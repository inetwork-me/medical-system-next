"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { changeSubscriptionPlan, endSaleSubscription, pauseSubscription, type ApiSalePlan, type ApiSubscriber, type ApiSubscriptionEndReason, type ApiSubscriptionPayment, type ApiSubscriptionWhen } from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { Radios, WIDTH, useDialogActions, type Open } from "./dialog-parts-live"
import { useSalesLive } from "./live"
import { Note } from "./parts"
import { FeePayLive, PlanSelect, SmsOff } from "./sub-parts-live"
import { monthsAfter, sexOf, useSave, useSubDay, useSubRefusal } from "./subscription-text-live"

/* The subscriber dialogs of Subscriptions on the API (SAL-09): change plan, pause and end. */

/** What the dialogs need of a subscription; the list row holds it. */
export type SubOfDialog = Pick<ApiSubscriber, "id" | "patient" | "plan" | "items" | "medicines" | "started_on" | "next_on">
type Done = { onDone: () => void }

const useItemsText = () => {
  const ts = useTranslations("sales")
  return (s: SubOfDialog) => (s.items ? ts(s.medicines ? "medicines" : "items", { n: s.items }) : "")
}

/** Change plan: from the next renewal, or today; a plan with a fee that starts now is paid now. */
export function ChangePlanLive({ onOpenChange, sub, plans, onDone, onStale }: Open & Done & { sub: SubOfDialog; plans: ApiSalePlan[]; onStale: () => void }) {
  const t = useTranslations("sales.manage")
  const { named, dates, money } = useSalesLive()
  const day = useSubDay()
  const itemsOf = useItemsText()
  const key = useRequestKey()
  const refusal = useSubRefusal()
  const { saving, refused, setRefused, save } = useSave()
  const [picked, setPicked] = React.useState<number | null>(plans[0]?.id ?? null)
  const [when, setWhen] = React.useState<ApiSubscriptionWhen>("next")
  const [paying, setPaying] = React.useState(false)
  const target = plans.find((p) => p.id === picked) ?? plans[0]
  const today = riyadhToday()
  // A renewal that is already due starts the new period now.
  const now = when === "today" || sub.next_on <= today
  const on = when === "next" ? sub.next_on : today
  const name = named(sub.patient)
  const sex = sexOf(sub.patient.gender)
  const items = itemsOf(sub)
  const send = (payment?: ApiSubscriptionPayment) => {
    if (!target) return
    const body = { plan_id: target.id, when, payment }
    void save(
      () =>
        changeSubscriptionPlan(sub.id, { ...body, request_key: key(body) }).catch((e: unknown) => {
          // A refusal is about the form, not about the payment.
          if (refusal(e)) setPaying(false)
          throw e
        }),
      () => {
        toast.success(t("toast.changed"), { description: t("toast.changedText", { name, plan: named(target), date: day(now ? today : on) }) })
        onDone()
      },
      onStale
    )
  }
  const go = () => {
    if (!target) return
    setRefused(null)
    if (now && target.to_pay > 0) return setPaying(true)
    send()
  }
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: t("change.submit"), saving, disabled: !target })
  if (paying && target) return <FeePayLive toPay={target.to_pay} patient={sub.patient} saving={saving} onPay={send} onOpenChange={(o) => !o && setPaying(false)} />
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="arrow-swap-horizontal" title={t("change.title", { name })} description={t("change.sub", { plan: named(sub.plan), since: dates.monthYear(sub.started_on) })} width={WIDTH} {...a}>
      {target ? (
        <>
          <Field label={t("change.plan")} required helper={now && target.to_pay > 0 ? t("add.feeNow", { amount: money(target.to_pay) }) : undefined}>
            {(c) => <PlanSelect {...c} plans={plans} value={target.id} onChange={setPicked} />}
          </Field>
          <Field label={t("change.starts")} required>
            {() => (
              <Segmented
                value={when}
                onValueChange={setWhen}
                aria-label={t("change.starts")}
                className="w-full *:flex-1"
                options={[
                  { value: "next", label: t("change.next", { date: day(sub.next_on) }) },
                  { value: "today", label: t("change.today") },
                ]}
              />
            )}
          </Field>
          <Note>
            {items ? t("change.note", { sex, items, date: day(on) }) : t("change.noteNone", { sex, date: day(on) })}
            {when === "today" && <span className="block">{t("noRefund")}</span>}
          </Note>
        </>
      ) : (
        <Note tone="warning">{t("change.noOther")}</Note>
      )}
      {refused && <Note tone="destructive">{refused}</Note>}
    </ResponsiveDialog>
  )
}

type Length = "1" | "2" | "open"

/** Pause the refills for one or two months, or until a person starts them again. */
export function PauseLive({ onOpenChange, sub, pct, onDone }: Open & { onDone: () => void; sub: SubOfDialog; pct: number }) {
  const t = useTranslations("sales.dialog.pause")
  const tt = useTranslations("sales.toast")
  const { named } = useSalesLive()
  const day = useSubDay()
  const sex = sexOf(sub.patient.gender)
  const { saving, refused, save } = useSave()
  const [len, setLen] = React.useState<Length>("1")
  const today = riyadhToday()
  const from = sub.next_on < today ? today : sub.next_on
  const go = () =>
    void save(
      () => pauseSubscription(sub.id, len === "open" ? null : len === "1" ? 1 : 2),
      ({ data }) => {
        toast.success(tt("paused"), { description: data.resume_on ? tt("pausedText", { date: day(data.resume_on) }) : tt("pausedOpen") })
        onDone()
      }
    )
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: t("pause"), saving })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="repeat" title={t("title", { name: named(sub.patient) })} description={named(sub.plan)} width={WIDTH} {...a}>
      <Field label={t("for")} required>
        {() => (
          <Radios<Length>
            cols={3}
            label={t("for")}
            value={len}
            onChange={setLen}
            options={[
              { value: "1", title: t("one") },
              { value: "2", title: t("two") },
              { value: "open", title: t("open") },
            ]}
          />
        )}
      </Field>
      {refused ? <Note tone="destructive">{refused}</Note> : <Note>{len === "open" ? t("noteOpen", { sex, pct }) : t("note", { sex, pct, date: day(monthsAfter(from, Number(len))) })}</Note>}
    </ResponsiveDialog>
  )
}

const REASONS: ApiSubscriptionEndReason[] = ["asked", "moved", "doctor", "failing", "other"]

/** End subscription: after the running period or today, with a reason. Nothing paid is given back (D357). */
export function EndSubscriptionLive({ onOpenChange, sub, onDone }: Open & Done & { sub: SubOfDialog }) {
  const t = useTranslations("sales.manage")
  const { named } = useSalesLive()
  const day = useSubDay()
  const itemsOf = useItemsText()
  const { saving, refused, save } = useSave()
  const [when, setWhen] = React.useState<ApiSubscriptionWhen>("next")
  const [reason, setReason] = React.useState<ApiSubscriptionEndReason>("asked")
  const sex = sexOf(sub.patient.gender)
  const items = itemsOf(sub)
  const go = () =>
    void save(
      () => endSaleSubscription(sub.id, { when, reason }),
      ({ data }) => {
        const text = data.status !== "ended" && data.end_on ? t("toast.endedOn", { date: day(data.end_on) }) : data.last_refill_at ? t("toast.endedText", { sex, date: day(riyadhToday(new Date(data.last_refill_at))) }) : t("toast.endedNoRefill")
        toast.success(t("toast.ended"), { description: text })
        onDone()
      }
    )
  const a = useDialogActions({ onCancel: () => onOpenChange(false), primary: go, label: t("endSub.submit"), saving, destructive: true })
  return (
    <ResponsiveDialog open onOpenChange={(o) => !saving && onOpenChange(o)} icon="close-circle" tone="destructive" title={t("endSub.title", { name: named(sub.patient) })} description={items ? `${named(sub.plan)} · ${items}` : named(sub.plan)} width={WIDTH} {...a}>
      <Field label={t("endSub.when")} required>
        {() => (
          <Segmented
            value={when}
            onValueChange={setWhen}
            aria-label={t("endSub.when")}
            className="w-full *:flex-1"
            options={[
              { value: "next", label: t("endSub.after", { date: day(sub.next_on) }) },
              { value: "today", label: t("endSub.today") },
            ]}
          />
        )}
      </Field>
      <Field label={t("endSub.reason")} required>
        {(c) => (
          <Select value={reason} onValueChange={(v) => setReason(v as ApiSubscriptionEndReason)}>
            <SelectTrigger {...c} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`endSub.reasons.${r}`, { sex })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <SmsOff>{t("endSub.sms", { sex })}</SmsOff>
      <Note tone="warning">
        {t("endSub.note", { sex })} {t("noRefund")}
      </Note>
      {refused && <Note tone="destructive">{refused}</Note>}
    </ResponsiveDialog>
  )
}
