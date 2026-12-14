"use client"

import { useLocale, useTranslations } from "next-intl"

import { bi, type Bi } from "@/lib/mock/bi"
import { dateFormatter } from "@/i18n/dates"
import { useDoctors } from "@/modules/doctors/store"
import { COMPANY_ACCOUNTS, OPEN_VISITS, PATIENTS, insurerOf, type Invoice, type PatientKey } from "./data"

/** Locale helpers shared by the Billing screens. */
export function useBillText() {
  const locale = useLocale()
  const t = useTranslations("billing")
  const ar = locale === "ar"
  const b = (v: Bi) => bi(v, locale)
  // Core doctors (shared entity; the roster exists even when the Doctors screens are off for the branch).
  const doctors = useDoctors()
  const doctorName = (key: string) => {
    const d = doctors.find((x) => x.key === key)
    // Visiting doctors aren't in the branch roster: their name is on the visit (New invoice · Visit).
    const v = d ? undefined : OPEN_VISITS.find((x) => x.doctor === key)
    return d ? b(d.name) : v ? b(v.doctorName) : key
  }
  const patient = (k: PatientKey) => PATIENTS[k]
  /** "Bupa Arabia" or "Cash" — who pays the rest of the invoice. */
  const payerName = (inv: Pick<Invoice, "payer" | "company">) => {
    if (inv.company) return b(COMPANY_ACCOUNTS.find((c) => c.id === inv.company)?.name ?? { en: inv.company, ar: inv.company })
    return inv.payer === "cash" ? t("cash") : b(insurerOf(inv.payer)?.name ?? { en: inv.payer, ar: inv.payer })
  }
  /** Short insurer name in sentences ("Bupa pays · 80%", "Sent to Bupa through NPHIES"). */
  const insurerShort = (id: string) => b(insurerOf(id)?.short ?? { en: id, ar: id })
  /**
   * "8 Jumada II 1448" / "1 Dec 2026": the Billing frames print the day without a leading zero, in the main calendar
   * (v13.5: Hijri by default; Latin digits).
   */
  const dates = dateFormatter(locale)
  const date = (iso: string) => `${dates.dayMonth(iso)} ${dates.year(iso)}`
  /** A date on a printed document (invoice, statement, contract): the main date + the other calendar, per Settings. */
  const docDate = (iso: string) => dates.doc(iso)
  /**
   * v12.1 Doctor · service column: the visit's doctor and what it was ("Pediatrics visit" for a consultation, else the
   * first line's service, "HbA1c").
   */
  const visitOf = (inv: Pick<Invoice, "doctor" | "clinic" | "lines">) => {
    const consult = inv.lines.find((l) => l.source?.kind === "consult")
    const service = consult ? t("visitOf", { clinic: b(inv.clinic) }) : inv.lines[0] ? b(inv.lines[0].item) : "—"
    return { doctor: inv.doctor ? doctorName(inv.doctor) : b(inv.clinic), service }
  }
  return { locale, ar, t, b, doctorName, patient, payerName, insurerShort, date, docDate, visitOf }
}
