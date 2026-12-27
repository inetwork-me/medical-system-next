import type { Bi } from "../../lib/mock/bi.ts"
import type { ApiContractPage } from "../../lib/api/billing-contract-page.ts"
import { EMPLOYMENT_DETAIL, PREAUTH_RULES, PRICING_OPTIONS } from "./contract-options.ts"

/* The contract page on the API: what the paper prints from the answer. No React here. */

/** A value nothing keeps yet. */
export const NONE = "—"

/** Every blank a clause can hold (Contract templates offers them by type). */
export const CLAUSE_BLANKS = [
  "employee_name", "job_title", "clinic", "basic_salary", "housing", "transport", "start_date", "probation_days", "partner_name", "price_list", "discount", "payment_days", "results_hours",
  "insurer_name", "cchi_licence", "copay", "preauth_rule",
] as const
export type ClauseBlank = (typeof CLAUSE_BLANKS)[number]

/** Fill the blanks of a clause; a known blank without a value prints "—", other braces stay as typed. */
export function fillBlanks(text: string, values: Partial<Record<ClauseBlank, string>>): string {
  return text.replace(/\{([a-z_]+)\}/g, (whole, key: string) => ((CLAUSE_BLANKS as readonly string[]).includes(key) ? (values[key as ClauseBlank] ?? NONE) : whole))
}

/** How the caller writes money, dates and the price list of a year in one language. */
export type ClauseText = { side: (v: Bi) => string; money: (n: number) => string; date: (iso: string) => string; priceList: (year: string) => string }

const pct = (n: number | null) => (n === null ? undefined : `${n}%`)

/** The values the blanks of a contract stand for, in one language. */
export function blankValues(c: ApiContractPage, text: ClauseText): Partial<Record<ClauseBlank, string>> {
  const { side, money, date } = text
  const name = side(c.party.name)
  const common = { start_date: date(c.start) }
  if (c.kind === "staff") {
    const t = c.terms
    return {
      ...common,
      employee_name: name,
      job_title: side(t?.job_title ?? c.party.role) || undefined,
      clinic: c.department ? side(c.department.name) : undefined,
      basic_salary: t?.basic == null ? undefined : money(t.basic),
      housing: t ? money(t.housing) : undefined,
      transport: t ? money(t.transport) : undefined,
      probation_days: t ? String(t.probation_days) : undefined,
    }
  }
  if (c.kind === "partner") {
    const pricing = c.terms?.pricing
    const label = PRICING_OPTIONS.find((o) => o.key === pricing)?.label
    return {
      ...common,
      partner_name: name,
      price_list: label && side(label),
      discount: pricing === "less10" ? "10%" : pricing === "less15" ? "15%" : undefined,
      payment_days: c.terms ? String(c.terms.payment_days) : undefined,
      results_hours: c.terms?.service_level ?? undefined,
    }
  }
  const t = c.terms
  const rule = t && PREAUTH_RULES.find((r) => r.above === t.preauth_above && !!r.imaging === t.preauth_imaging && !!r.dental === t.preauth_dental)?.label
  const year = t?.price_list?.match(/^pl-(\d{4})$/)?.[1]
  return {
    ...common,
    insurer_name: name,
    price_list: year && text.priceList(year),
    discount: t ? pct(t.discount_pct) : undefined,
    copay: t ? pct(t.copay_pct) : undefined,
    preauth_rule: rule ? side(rule) : undefined,
    payment_days: t ? String(t.payment_days) : undefined,
  }
}

const INSURER_DETAIL: Bi = { en: "provider agreement", ar: "اتفاقية مقدم خدمة" }

/** What the contract is, inside a line: "employment", "reference lab", "provider agreement". */
export function contractDetail(c: ApiContractPage): Bi {
  if (c.kind === "staff") return EMPLOYMENT_DETAIL[c.terms?.employment ?? "full"]
  if (c.kind === "partner") return { en: c.party.role.en.toLowerCase(), ar: c.party.role.ar }
  return INSURER_DETAIL
}

/** The pay of a month, or null when the basic salary was left empty. */
export function contractPay(c: ApiContractPage): number | null {
  if (c.kind !== "staff" || c.terms?.basic == null) return null
  return c.terms.basic + c.terms.housing + c.terms.transport + c.terms.allowances
}

/** The status on the paper: "your signature" only to who signs for the group now. */
export const paperStatusOf = (c: Pick<ApiContractPage, "status" | "my_turn">) => (c.status === "awaitingYou" && !c.my_turn ? "awaitingThem" : c.status)

export const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)
