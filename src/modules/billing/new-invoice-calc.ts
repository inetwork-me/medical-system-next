import type { ApiNiInsurer, ApiNiPayerKey, ApiNiService, ApiNiVatRule } from "@/lib/api"

/**
 * New invoice (live): the preview the summary shows while the form is filled. The server prices, totals and numbers the invoice again
 * when it is issued; this is only the same rules run in the browser so the numbers move as you type. The rules (BIL-03): each line is
 * priced for the payer (an insurer's own price, otherwise cash), VAT is the patient's rule (15% standard, 0 for a citizen or
 * zero-rated) rounded to 2 decimals per line, and the insurer's co-pay is a percent of the total up to the per-visit cap for the
 * classes that have one.
 */

export const VAT_STANDARD = 0.15
export const MAX_QTY = 99

export type CalcLine = { service: ApiNiService; qty: number }
export type PricedLine = { service: ApiNiService; qty: number; price: number | null; net: number; vat: number; total: number }
export type Preview = {
  lines: PricedLine[]
  rate: number
  subtotal: number
  vat: number
  total: number
  insurerShare: number
  patientShare: number
  pct: number | null
  cap: number | null
  capped: boolean
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export const vatRateOf = (rule: ApiNiVatRule | undefined) => (rule === undefined || rule === "standard" ? VAT_STANDARD : 0)

/** The qty kept inside 1 to 99, whatever was typed. */
export const clampQty = (typed: string) => Math.max(1, Math.min(MAX_QTY, Number(typed.replace(/\D/g, "")) || 1))

/** The price list key that prices an invoice: the insurer's own prices for Insurance, cash for Cash and Company. */
export const priceKeyOf = (payer: ApiNiPayerKey, insurer: string | null) => (payer === "insurance" && insurer ? insurer : "cash")

/** The co-pay of an insurer for a class: its percent, and the per-visit cap only for the classes that have one. */
export function copayOf(insurer: ApiNiInsurer | undefined, cls: string | null): { pct: number; cap: number | null } | null {
  if (!insurer) return null
  const capped = insurer.copay.cap != null && cls != null && insurer.copay.cap_classes.includes(cls)
  return { pct: insurer.copay.pct, cap: capped ? insurer.copay.cap : null }
}

export function previewOf(input: { lines: CalcLine[]; payer: ApiNiPayerKey; insurer: ApiNiInsurer | undefined; cls: string | null; vatRule: ApiNiVatRule | undefined }): Preview {
  const key = priceKeyOf(input.payer, input.insurer?.key ?? null)
  const rate = vatRateOf(input.vatRule)
  const lines: PricedLine[] = input.lines.map((l) => {
    const raw = l.service.prices[key] ?? 0
    const price = raw > 0 ? raw : null
    const net = round2((price ?? 0) * l.qty)
    const vat = round2(net * rate)
    return { service: l.service, qty: l.qty, price, net, vat, total: round2(net + vat) }
  })
  const subtotal = round2(lines.reduce((s, l) => s + l.net, 0))
  const vat = round2(lines.reduce((s, l) => s + l.vat, 0))
  const total = round2(subtotal + vat)
  const copay = input.payer === "insurance" ? copayOf(input.insurer, input.cls) : null
  const patientShare = input.payer === "company" ? 0 : copay ? round2(Math.min((total * copay.pct) / 100, copay.cap ?? Infinity)) : total
  return {
    lines,
    rate,
    subtotal,
    vat,
    total,
    insurerShare: round2(total - patientShare),
    patientShare,
    pct: copay?.pct ?? null,
    cap: copay?.cap ?? null,
    capped: copay?.cap != null && total > 0 && patientShare === copay.cap,
  }
}

/** Adding a service already on the list raises its qty by one (up to 99). */
export function addLine(lines: CalcLine[], service: ApiNiService): CalcLine[] {
  const at = lines.findIndex((l) => l.service.code === service.code)
  return at >= 0 ? lines.map((l, i) => (i === at ? { ...l, qty: Math.min(MAX_QTY, l.qty + 1) } : l)) : [...lines, { service, qty: 1 }]
}
