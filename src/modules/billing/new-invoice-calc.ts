import type { ApiNiPayerKey, ApiNiService, ApiNiVatRule } from "@/lib/api"

/**
 * New invoice (live): the preview the summary shows while the form is filled. The server prices, totals and numbers the invoice again
 * when it is issued; this is only the same rules run in the browser so the numbers move as you type. The rules (BIL-03): each line is
 * priced in cash, VAT is the patient's rule (15% standard, 0 for a citizen or zero-rated) rounded to 2 decimals per line, a company
 * pays the whole invoice. The Insurance payer is off until BIL-06, so there is no co-pay split here.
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
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export const vatRateOf = (rule: ApiNiVatRule | undefined) => (rule === undefined || rule === "standard" ? VAT_STANDARD : 0)

/** The qty kept inside 1 to 99, whatever was typed. */
export const clampQty = (typed: string) => Math.max(1, Math.min(MAX_QTY, Number(typed.replace(/\D/g, "")) || 1))

export function previewOf(input: { lines: CalcLine[]; payer: ApiNiPayerKey; vatRule: ApiNiVatRule | undefined }): Preview {
  const key = "cash"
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
  const patientShare = input.payer === "company" ? 0 : total
  return {
    lines,
    rate,
    subtotal,
    vat,
    total,
    insurerShare: round2(total - patientShare),
    patientShare,
  }
}

/** Adding a service already on the list raises its qty by one (up to 99). */
export function addLine(lines: CalcLine[], service: ApiNiService): CalcLine[] {
  const at = lines.findIndex((l) => l.service.code === service.code)
  return at >= 0 ? lines.map((l, i) => (i === at ? { ...l, qty: Math.min(MAX_QTY, l.qty + 1) } : l)) : [...lines, { service, qty: 1 }]
}
