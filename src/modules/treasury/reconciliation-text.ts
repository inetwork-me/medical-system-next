"use client"

import { useTranslations } from "next-intl"

import type { ApiTreasuryBankAccount, ApiTreasuryRecon } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { useLiveText } from "./live-parts"

/** Matched, or somebody said what happened: nothing is open any more. */
export const settledRow = (r: ApiTreasuryRecon) => r.status === "matched" || r.status === "explained"
/** What is still different: nothing once it is explained, null without the bank's figures. */
export const openDiff = (r: ApiTreasuryRecon) => (r.difference === null ? null : settledRow(r) ? 0 : r.difference)

/** The names of a row: "mada · Counter 2" / "Cards and Apple Pay · Pharmacy" / "Bank transfers" / "No machine", and its terminal id or bank accounts. */
export function useReconText(accounts: ApiTreasuryBankAccount[]) {
  const t = useTranslations("treasuryChecks.recon")
  const { ar, named } = useLiveText()
  const dates = useDates()
  return {
    nameOf: (r: ApiTreasuryRecon) => {
      if (!r.machine) return r.source === "transfer" ? t("kind.transfer") : t("noMachine")
      return r.machine.kind && r.treasury ? `${t(`kind.${r.machine.kind}`)} · ${named(r.treasury)}` : named(r.machine)
    },
    /** The code runs left to right; the words around it stay in the page's direction. A difference of an earlier day says which day. */
    subOf: (r: ApiTreasuryRecon) => ({
      code: r.machine ? (r.machine.tid ? `TID ${r.machine.tid}` : r.machine.code) : null,
      text: [r.source === "transfer" ? accounts.map((x) => `${ar ? x.bank_ar : x.bank_en} ···· ${x.iban_last4}`).join(" · ") : "", r.today ? "" : dates.dayMonth(r.day)].filter(Boolean).join(" · "),
    }),
  }
}
