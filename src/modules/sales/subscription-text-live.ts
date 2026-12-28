"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, type ApiSalePlan, type ApiSubscriberGender } from "@/lib/api"
import { toast } from "@/components/ds/toast"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { codeOf, useSalesLive } from "./live"

/* Words the Subscriptions pages on the API share. */

/** "Free · 15% off + free delivery" / "SAR 149 a month" / "SAR 1,200 a year". */
export function usePlanPriceLive() {
  const t = useTranslations("sales.subs")
  const { money } = useSalesLive()
  return (p: Pick<ApiSalePlan, "price" | "repeats" | "discount_pct" | "free_delivery">) => {
    if (p.price === null) return t(p.free_delivery ? "free" : "freeOnly", { pct: p.discount_pct })
    return t(p.repeats === "year" ? "perYear" : "perMonth", { amount: money(p.price, { whole: Number.isInteger(p.price) }) })
  }
}

/** "7 Nov", with the year when it is another one; `near` says Today. */
export function useSubDay() {
  const t = useTranslations("sales")
  const { dates } = useSalesLive()
  return (iso: string, near = false) => {
    const today = riyadhToday()
    if (near && iso === today) return t("today")
    return dates.year(iso) === dates.year(today) ? dates.dayMonth(iso) : `${dates.dayMonth(iso)} ${dates.year(iso)}`
  }
}

/** The same day some months later; the last day of a shorter month. */
export function monthsAfter(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number)
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10)
}

/** The word form of the messages. */
export const sexOf = (gender: ApiSubscriberGender | null) => (gender === "female" ? "f" : gender === "male" ? "m" : "other")

/** What a refusal of the API means, in the person's language; null when the answer is not known (try again). */
export function useSubRefusal() {
  const t = useTranslations("sales.manage")
  const tv = useTranslations("sales.counter.live")
  const noShift = useTranslations("treasury.pay")("noShift")
  return (e: unknown): string | null => {
    switch (codeOf(e)) {
      case "plan_gone":
        return t("live.planGone")
      case "plan_used":
        return t("del.refused")
      case "plan_closed":
        return t("live.planClosed")
      case "not_found":
        return t("live.subGone")
      case "already_ended":
        return t("live.alreadyEnded")
      case "already_paused":
        return t("live.alreadyPaused")
      case "already_subscribed":
        return t("live.alreadyOn")
      case "item_gone":
      case "no_prescriptions":
        return t("live.itemGone")
      case "patient_gone":
        return t("live.patientGone")
      case "no_open_shift":
        return noShift
      case "amount_changed":
      case "split_sum":
      case "payment_needed":
        return `${tv("amountChanged")}. ${tv("amountChangedText")}`
      default:
        return e instanceof ApiError && e.status === 404 ? t("live.subGone") : null
    }
  }
}

/** Sends a save once at a time. A refusal with a known reason stays in the dialog; anything else offers to try again. */
export function useSave() {
  const t = useTranslations("sales.manage.live")
  const tv = useTranslations("sales.counter.live")
  const refusal = useSubRefusal()
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)
  const save = async <T,>(send: () => Promise<T>, onSaved: (v: T) => void, onRefused?: () => void): Promise<void> => {
    if (saving) return
    setSaving(true)
    setRefused(null)
    try {
      onSaved(await send())
    } catch (e) {
      const text = refusal(e)
      if (text) {
        setRefused(text)
        onRefused?.()
      } else toast.error(t("saveFailed"), { description: tv("nothingSaved"), retry: () => void save(send, onSaved, onRefused) })
    } finally {
      setSaving(false)
    }
  }
  return { saving, refused, setRefused, save }
}
