"use client"

import { useLocale, useTranslations } from "next-intl"

import { bi, type Bi } from "@/lib/mock/bi"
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
  /** "1 Dec 2026" / "1 ديسمبر 2026": the Billing frames print the day without a leading zero (Latin digits, Gregorian). */
  const date = (iso: string) => {
    const d = new Date(`${iso.slice(0, 10)}T12:00`)
    if (locale === "ar")
      return new Intl.DateTimeFormat("ar", { day: "numeric", month: "long", year: "numeric", numberingSystem: "latn", calendar: "gregory" }).format(d)
    // "30 Sep 2027": en-GB order with the 3-letter month ("Sept" in en-GB).
    const month = new Intl.DateTimeFormat("en-US", { month: "short" }).format(d)
    return `${d.getDate()} ${month} ${d.getFullYear()}`
  }
  /**
   * v12.1 Doctor · service column: the visit's doctor and what it was ("Pediatrics visit" for a consultation, else the
   * first line's service, "HbA1c").
   */
  const visitOf = (inv: Pick<Invoice, "doctor" | "clinic" | "lines">) => {
    const consult = inv.lines.find((l) => l.source?.kind === "consult")
    const service = consult ? t("visitOf", { clinic: b(inv.clinic) }) : inv.lines[0] ? b(inv.lines[0].item) : "—"
    return { doctor: inv.doctor ? doctorName(inv.doctor) : b(inv.clinic), service }
  }
  return { locale, ar, t, b, doctorName, patient, payerName, insurerShort, date, visitOf }
}
