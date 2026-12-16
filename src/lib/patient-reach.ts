/**
 * How we can reach a patient (v15.4 · Send to the patient). One record per patient, read by every "send to the
 * patient" block (Imaging, Labs, Physiotherapy, Billing): the mobile (the guardian's for a child), whether that
 * number is on WhatsApp and the "WhatsApp messages · Results and invoices" consent, the email on file and whether the
 * patient (or the guardian) has a Nabdi app account.
 *
 * Until the backend exists this is a demo directory keyed by the patient's English name, mirroring the Patients file
 * and the Messages consents (Huda Al-Shehri's number has no WhatsApp; Yousef's father and Huda never agreed to
 * WhatsApp; Mona and the Al-Harbi family aren't on the Nabdi app; Lina's mother has no email on file).
 * A module's own patient data (mobile / relation / email) wins over the directory.
 */

export type Bi = { en: string; ar: string }

export type Reach = {
  /** The patient's full name. */
  name: Bi
  /** Under 18: everything goes to the guardian's contact and account. */
  child: boolean
  /** Who owns the mobile ("father", "patient"…). */
  relation: Bi
  mobile?: string
  /** The WhatsApp number, when there is one on file and it's known to be on WhatsApp. */
  whatsapp?: string
  /** "WhatsApp messages · Results and invoices" consent. */
  waConsent: boolean
  email?: string
  /** The patient (or the guardian, for a child) has a Nabdi app account. */
  app: boolean
}

type Known = { mobile?: string; relation?: Bi; whatsapp?: string | null; waConsent?: boolean; email?: string | null; app?: boolean }

const FATHER: Bi = { en: "father", ar: "الأب" }
const MOTHER: Bi = { en: "mother", ar: "الأم" }
export const SELF: Bi = { en: "patient", ar: "المريض" }

/** Numbers the WhatsApp gateway reports as not on WhatsApp (patient-gateway.ts NO_WHATSAPP). */
const NO_WHATSAPP = new Set(["+966557816620"])

const DIRECTORY: Record<string, Known> = {
  "Abdullah Al-Shammari": { mobile: "+966 55 218 4410", relation: FATHER, app: true },
  "Lina Haddad": { mobile: "+966 50 771 0034", relation: MOTHER, app: true },
  "Omar Al-Harbi": { mobile: "+966 54 300 1180", relation: FATHER, app: false },
  "Sara Ahmed": { mobile: "+966 53 640 1187", email: "sara.ahmed@example.com", app: true },
  "Mona Al-Qahtani": { mobile: "+966 56 902 3318", email: "mona.qahtani@example.com", app: false },
  "Reem Al-Mutairi": { mobile: "+966 55 902 4471", relation: MOTHER, app: true },
  "Fahad Al-Dosari": { mobile: "+966 55 404 7712", relation: FATHER, email: "dosari.family@example.com", app: true },
  "Yousef Al-Amri": { mobile: "+966 59 233 0871", relation: FATHER, waConsent: false, app: false },
  "Huda Al-Shehri": { mobile: "+966 55 781 6620", waConsent: false, app: true },
  "Khalid Al-Subaie": { mobile: "+966 50 552 1490", app: true },
  "Fahad Al-Otaibi": { mobile: "+966 55 218 4410", app: true },
  "Huda Al-Ghamdi": { mobile: "+966 50 190 2218", email: "huda.ghamdi@example.com", app: true },
  "Nawal Al-Shehri": { mobile: "+966 55 781 6620", waConsent: false, app: false },
}

const e164 = (m: string) => m.replace(/\s+/g, "")
/** A made-up but stable Saudi mobile from the MRN, for demo patients the directory doesn't list. */
const mobileFromMrn = (mrn: string) => {
  const d = mrn.replace(/\D/g, "").padStart(7, "0")
  return `+966 5${d.slice(0, 1)} ${d.slice(1, 4)} ${d.slice(-4)}`
}

export type ReachInput = {
  name: Bi
  mrn?: string
  ageMonths?: number
  /** Module data: the contact on file (a child's guardian). */
  contact?: { phone: string; relation: Bi }
  mobile?: string
  mobileOwner?: Bi
  guardian?: boolean
  email?: string
}

/** The patient's reach, from the module's own data plus the directory. */
export function reachOf(p: ReachInput): Reach {
  const k = DIRECTORY[p.name.en] ?? {}
  const child = p.guardian ?? (p.ageMonths !== undefined ? p.ageMonths < 18 * 12 : false)
  const mobile = p.contact?.phone ?? p.mobile ?? k.mobile ?? (p.mrn ? mobileFromMrn(p.mrn) : undefined)
  const relation = p.contact?.relation ?? p.mobileOwner ?? k.relation ?? (child ? FATHER : SELF)
  const wa = k.whatsapp === null ? undefined : (k.whatsapp ?? mobile)
  return {
    name: p.name,
    child,
    relation,
    mobile,
    whatsapp: wa && !NO_WHATSAPP.has(e164(wa)) ? wa : undefined,
    waConsent: k.waConsent ?? true,
    email: p.email ?? (k.email === null ? undefined : k.email),
    app: k.app ?? true,
  }
}
