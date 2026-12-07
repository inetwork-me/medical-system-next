/**
 * Send to the patient (v15.4): one channel (SMS · WhatsApp · Email · Printed) plus, optionally, the Nabdi app. The
 * Nabdi app is never the only way we reach a patient. Rules (brief §1):
 * - SMS needs a mobile; WhatsApp needs a WhatsApp number on file, the "Results and invoices" consent and a number that
 *   is on WhatsApp; Email needs an email on file; Printed is always there.
 * - Default: WhatsApp → SMS → Email → Printed (invoices prefer Email when there's one on file).
 * - Under 18 it goes to the guardian's contact and account (reachOf does that).
 * - SMS / WhatsApp carry only a secure link, never results (patient-gateway.ts `clinicalContent`); WhatsApp that fails
 *   with `noWhatsapp` goes by SMS.
 * - Every send writes {channel, to, linkExpires, app, at, by} to the order / invoice history and the audit log.
 */
import { clinicalContent, e164, smsStub, whatsappStub } from "@/modules/messages/services/patient-gateway"
import { writeAudit, type AuditEntry } from "@/modules/settings/store"
import { tenant } from "@/lib/tenant"
import type { Bi, Reach } from "@/lib/patient-reach"

export type SendChannel = "sms" | "whatsapp" | "email" | "printed"
export const SEND_CHANNELS: SendChannel[] = ["sms", "whatsapp", "email", "printed"]
/** Link lifetimes in days (1 = 24 hours). */
export const LINK_DAYS = [1, 3, 7, 30] as const
export type HandOver = "either" | "guardian" | "patient"
export type Unavailable = "noMobile" | "noWhatsapp" | "noConsent" | "noEmail"
/** What the block's number in the notice / watermark refers to. */
export type SendDoc = "request" | "invoice"

export type SendChoice = {
  channel: SendChannel
  /** The destination for this send only (the patient record isn't changed). */
  to: string
  linkDays: number
  copies: number
  handOver: HandOver
  /** Email: the PDF password goes by SMS on its own. */
  passwordSms: boolean
  /** Also show it in the Nabdi app. */
  app: boolean
}

/** One send, as it goes into the order / invoice history and the audit log. */
export type PatientSendEvent = {
  channel: SendChannel
  to: string
  linkExpires?: number
  app: boolean
  at: string
  by: string
  passwordSms?: boolean
  copies?: number
  /** WhatsApp didn't go through and the SMS went instead. */
  fellBack?: boolean
}

export function availability(r: Reach): Record<SendChannel, Unavailable | null> {
  return {
    sms: r.mobile ? null : "noMobile",
    whatsapp: !r.mobile ? "noMobile" : !r.whatsapp ? "noWhatsapp" : !r.waConsent ? "noConsent" : null,
    email: r.email ? null : "noEmail",
    printed: null,
  }
}

export function defaultChannel(r: Reach, prefer?: SendChannel): SendChannel {
  const a = availability(r)
  if (prefer && !a[prefer]) return prefer
  return (["whatsapp", "sms", "email"] as SendChannel[]).find((c) => !a[c]) ?? "printed"
}

export function destinationOf(r: Reach, c: SendChannel) {
  return c === "sms" ? (r.mobile ?? "") : c === "whatsapp" ? (r.whatsapp ?? "") : c === "email" ? (r.email ?? "") : ""
}

export function initialChoice(r: Reach, prefer?: SendChannel): SendChoice {
  const channel = defaultChannel(r, prefer)
  return { channel, to: destinationOf(r, channel), linkDays: 7, copies: 1, handOver: "either", passwordSms: !!r.mobile, app: r.app }
}

export const validPhone = (s: string) => /^(\+9665\d{8}|05\d{8})$/.test(e164(s.replace(/[-()]/g, "")))
export const validEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim())

/** The chosen channel has a valid destination (Send stays off until it does). */
export function choiceValid(r: Reach, c: SendChoice) {
  if (availability(r)[c.channel]) return false
  if (c.channel === "printed") return c.copies >= 1
  return c.channel === "email" ? validEmail(c.to) : validPhone(c.to)
}

/* ------------------------------------------------------------------ wording for histories and the audit log */

const CH: Record<SendChannel, Bi> = {
  sms: { en: "SMS", ar: "رسالة نصية" },
  whatsapp: { en: "WhatsApp", ar: "واتساب" },
  email: { en: "Email", ar: "إيميل" },
  printed: { en: "Printed", ar: "مطبوعة" },
}

/** "to the father" / «للأب» — Arabic drops the alef of «ال» after «ل». */
export const toRel = (rel: Bi, ar: boolean) => (ar ? `ل${rel.ar.replace(/^ا/, "")}` : `to the ${rel.en}`)

/** History line: "WhatsApp to the father · +966 55 218 4410 · Nabdi app" / «واتساب للأب · … · تطبيق نبضي». */
export function sendNote(c: SendChoice, r: Reach): Bi {
  const tail = (ar: boolean) =>
    [
      ...(c.channel === "printed" ? [ar ? `${c.copies} · تسلّمت عند الاستقبال` : `${c.copies} · handed over at the desk`] : [`⁦${c.to}⁩`]),
      ...(c.channel === "email" && c.passwordSms ? [ar ? "كلمة المرور برسالة" : "password by SMS"] : []),
      ...(c.app ? [ar ? "تطبيق نبضي" : "Nabdi app"] : []),
    ].join(" · ")
  const head = (ar: boolean) => (c.channel === "printed" ? CH.printed[ar ? "ar" : "en"] : `${CH[c.channel][ar ? "ar" : "en"]} ${toRel(r.relation, ar)}`)
  return { en: `${head(false)} · ${tail(false)}`, ar: `${head(true)} · ${tail(true)}` }
}

/** The SMS / WhatsApp text: the hospital, the patient's first name and a secure link — never results. */
export function linkText(r: Reach, no: string, ar: boolean) {
  const t = tenant()
  const first = (ar ? r.name.ar : r.name.en).split(" ")[0]
  const code = no.replace(/[^A-Z0-9]/gi, "").toLowerCase()
  const text = ar
    ? `${t.shortName.ar}: عندك ملف جديد لـ${first}. افتحه من الرابط الآمن (يطلب تاريخ الميلاد): nabdi.link/s/${code}`
    : `${t.shortName.en}: there's a new document for ${first}. Open it on the secure link (asks for the date of birth): nabdi.link/s/${code}`
  if (clinicalContent(text)) throw new Error("Results never go by SMS or WhatsApp")
  return text
}

export type DeliverResult = { state: "delivered" | "fellBack" | "failed" | "printed" | "emailed"; to: string }

/**
 * Log the send (audit, synchronously) and hand it to the gateway. WhatsApp that fails with `noWhatsapp` falls back to
 * SMS on the record's mobile. Email and Printed don't touch the SMS / WhatsApp gateways (the email password SMS does).
 */
export async function deliver(
  c: SendChoice,
  r: Reach,
  ctx: { no: string; where: AuditEntry["where"]; ar: boolean }
): Promise<DeliverResult> {
  const note = sendNote(c, r)
  writeAudit({ kind: "send", where: ctx.where, what: { en: `Sent ${ctx.no} to ${r.name.en} · ${note.en}`, ar: `أرسل ${ctx.no} لـ${r.name.ar} · ${note.ar}` } })
  const sender = tenant().shortName.en.replace(/\s+/g, "")
  if (c.channel === "printed") return { state: "printed", to: "" }
  if (c.channel === "email") {
    if (c.passwordSms && r.mobile) await smsStub.send(r.mobile, ctx.ar ? "كلمة مرور الملف: ******" : "File password: ******", sender)
    return { state: "emailed", to: c.to }
  }
  const text = linkText(r, ctx.no, ctx.ar)
  if (c.channel === "sms") {
    const res = await smsStub.send(c.to, text, sender)
    return { state: res.state === "delivered" ? "delivered" : "failed", to: c.to }
  }
  const res = await whatsappStub.send(c.to, text, { template: "secure_document_link", sessionOpen: false })
  if (res.state === "delivered") return { state: "delivered", to: c.to }
  if (res.reason === "noWhatsapp" && r.mobile) {
    const sms = await smsStub.send(r.mobile, text, sender)
    return { state: sms.state === "delivered" ? "fellBack" : "failed", to: r.mobile }
  }
  return { state: "failed", to: c.to }
}

/** The event to store on the order / invoice. */
export const sendEvent = (c: SendChoice, at: string, by: string): PatientSendEvent => ({
  channel: c.channel,
  to: c.channel === "printed" ? "" : c.to,
  linkExpires: c.channel === "printed" ? undefined : c.linkDays,
  app: c.app,
  at,
  by,
  passwordSms: c.channel === "email" ? c.passwordSms : undefined,
  copies: c.channel === "printed" ? c.copies : undefined,
})
