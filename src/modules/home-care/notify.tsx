"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { org } from "@/lib/org"
import { tenant } from "@/lib/tenant"
import { availability, defaultChannel } from "@/lib/patient-send"
import { reachOf, SELF, type Reach } from "@/lib/patient-reach"
import { writeAudit } from "@/modules/settings/store"
import { clinicalContent, smsStub, whatsappStub } from "@/modules/messages/services/patient-gateway"
import { toast } from "@/components/ds/toast"
import { HC_NOW, HOSPITAL_PHONE, LINK_HOST, patientOf } from "./data"
import { cancelText, clock, timeText, trackingText, whatsappFallback } from "./rules"
import { logSend, tokenFor, type SendKind, type SendLog } from "./store"
import type { Clock, HcPatient, Visit } from "./types"

/**
 * Messages to patients from Home care — never app-only: WhatsApp (approved template) when the patient can get it, else
 * SMS; email only for the tracking link when picked; plus the Nabdi app when they have it. Children → the guardian.
 * Content is the time, the link and the hospital phone only (`clinicalContent` guard); WhatsApp that fails goes by SMS.
 * Every send is logged on the visit and in the audit log (where: homeCare).
 */

const ltr = (s: string) => `⁦${s}⁩`

/** How we reach this patient (the guardian for a child). */
export function reachOfPatient(p: HcPatient): Reach {
  return reachOf({
    name: p.name,
    mrn: p.mrn,
    ageMonths: p.ageYears * 12,
    contact: p.guardian ? { phone: p.guardian.phone, relation: p.guardian.relation } : undefined,
    mobile: p.phone,
    mobileOwner: p.guardian ? undefined : SELF,
    email: p.email,
  })
}

/** The hospital's phone for patients: Settings › Identity, shown as "920 001 234". */
export function hospitalPhone() {
  const raw = org().phone
  if (!raw || raw === "920000000") return HOSPITAL_PHONE
  return raw.replace(/^(\d{3})(\d{3})(\d+)$/, "$1 $2 $3")
}

type Channel = "sms" | "whatsapp" | "email"

/** Send one message about a visit; returns the log entry (already stored). */
export function useNotify() {
  const t = useTranslations("homeCare.notify")
  const ar = useLocale() === "ar"
  return React.useCallback(
    (v: Visit, kind: SendKind, eta: Clock, opts: { channel?: Channel; to?: string; app?: boolean; store?: boolean; at?: Clock } = {}): SendLog => {
      const p = patientOf(v.patientId)!
      const r = reachOfPatient(p)
      const channel: Channel = opts.channel ?? (defaultChannel(r) === "whatsapp" ? "whatsapp" : r.mobile ? "sms" : "email")
      const to = opts.to ?? (channel === "whatsapp" ? (r.whatsapp ?? r.mobile ?? "") : channel === "sms" ? (r.mobile ?? "") : (r.email ?? ""))
      const app = opts.app ?? r.app
      const hosp = ar ? tenant().shortName.ar : tenant().nameEn
      // No name in the text: the time, the link (or the window) and the hospital phone only.
      const text =
        kind === "cancel"
          ? cancelText({ hospital: hosp, phone: hospitalPhone(), ar })
          : kind === "link"
          ? trackingText({ hospital: hosp, eta, link: `${LINK_HOST}${tokenFor(v.id)}`, phone: hospitalPhone(), ar })
          : timeText({ hospital: hosp, eta, phone: hospitalPhone(), ar, changed: kind === "reorder" || kind === "delay", window: kind === "request" ? v.window : undefined })
      if (clinicalContent(text)) throw new Error("Home care messages carry the time, link and phone only")
      const entry: SendLog = { visitId: v.id, kind, channel, to, app, at: opts.at ?? HC_NOW, eta }
      writeAudit({
        kind: "send",
        where: "homeCare",
        what: {
          en: `Sent ${kind === "cancel" ? "the cancellation" : kind === "link" ? "the tracking link" : kind === "request" ? "the visit window" : `the arrival time ${clock(eta)}`} to ${p.name.en} by ${channel}${app ? " + Nabdi app" : ""}`,
          ar: `أرسل ${kind === "cancel" ? "إلغاء الزيارة" : kind === "link" ? "رابط التتبع" : kind === "request" ? "وقت الزيارة" : `وقت الوصول ${clock(eta)}`} لـ${p.name.ar} ${channel === "whatsapp" ? "بالواتساب" : channel === "sms" ? "برسالة نصية" : "بالإيميل"}${app ? " + تطبيق نبضي" : ""}`,
        },
      })
      if (opts.store !== false) logSend(entry)
      const sender = tenant().shortName.en.replace(/\s+/g, "")
      void (async () => {
        if (channel === "email") return
        if (channel === "sms") {
          const res = await smsStub.send(to, text, sender)
          if (res.state === "failed") toast.warning(t("failed"), { description: <bdi>{t("failedText", { phone: ltr(to) })}</bdi> })
          return
        }
        const res = await whatsappStub.send(to, text, { template: kind === "link" ? "home_care_tracking" : kind === "cancel" ? "home_care_cancelled" : "home_care_time", sessionOpen: false })
        if (res.state === "delivered") return
        // Any WhatsApp failure (no WhatsApp on the number, unreachable, template refused) goes by SMS when there's a mobile.
        const fb = whatsappFallback(res, r.mobile)
        if (fb.sms) {
          const sms = await smsStub.send(fb.sms, text, sender)
          if (sms.state === "failed") toast.warning(t("failed"), { description: <bdi>{t("failedText", { phone: ltr(fb.sms) })}</bdi> })
          else toast.info(t("fallback"), { description: <bdi>{t("fallbackText", { phone: ltr(fb.sms) })}</bdi> })
        } else toast.warning(t("failed"), { description: <bdi>{t("failedText", { phone: ltr(to) })}</bdi> })
      })()
      return entry
    },
    [ar, t]
  )
}

/** "WhatsApp and the Nabdi app" / «واتساب وتطبيق نبضي». */
export function useVia() {
  const t = useTranslations("homeCare.via")
  const ar = useLocale() === "ar"
  return (c: { channel: Channel; app: boolean }) => {
    const parts = [t(c.channel), ...(c.app ? [t("app")] : [])]
    return ar ? parts.join(" و") : parts.join(` ${t("and")} `)
  }
}

export { availability }
