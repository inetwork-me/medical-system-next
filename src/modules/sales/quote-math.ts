import type { ApiAccountQuoteExtra } from "@/lib/api"

/** What the sums need of a line; `theirs` null is a line of their own words. */
export type QuoteSumLine = { qty: number; price: number; theirs: number | null; vat_rate: number }

const halalas = (sar: number) => Math.round(sar * 100)

/** VAT of a net amount as an invoice line has it: the packs at one price of two decimals, some at 0.01 more. */
const vatOf = (net: number, qty: number, rate: number) => {
  const price = Math.floor(net / qty)
  const more = net % qty
  const part = (packs: number, each: number) => (packs > 0 ? Math.round(((packs * each) / 100) * rate * 100) : 0)
  return part(qty - more, price) + part(more, price + 1)
}

/** The sums of a quote while it is typed. They mirror the server (App\Services\SalesQuoteMath), which decides the real ones: the extra discount is shared over the lines before VAT. */
export function quoteSums(lines: QuoteSumLine[], extra: ApiAccountQuoteExtra) {
  const nets = lines.map((l) => l.qty * halalas(l.price))
  const subtotal = nets.reduce((s, n) => s + n, 0)
  const off = extra.kind === "pct" ? Math.round((subtotal * extra.value) / 100) : Math.min(subtotal, halalas(extra.value))
  let before = 0
  let vat = 0
  lines.forEach((l, i) => {
    const mine = subtotal === 0 ? 0 : Math.round((off * (before + nets[i])) / subtotal) - Math.round((off * before) / subtotal)
    before += nets[i]
    vat += vatOf(nets[i] - mine, l.qty, l.vat_rate)
  })
  return { subtotal: subtotal / 100, discount: off / 100, vat: vat / 100, total: (subtotal - off + vat) / 100 }
}

/** What is furthest under their prices, in percent: a line (its place), or the whole quote with its extra discount (null). Null when nothing is. */
export function quoteUnder(lines: QuoteSumLine[], discount: number): { line: number | null; pct: number } | null {
  let worst: { line: number | null; pct: number } | null = null
  const take = (line: number | null, of: number, net: number) => {
    const pct = of > 0 ? Math.round(((of - net) / of) * 10000) / 100 : 0
    if (net < of && (!worst || pct > worst.pct)) worst = { line, pct }
  }
  let all = 0
  let asked = 0
  lines.forEach((l, i) => {
    const of = halalas(l.theirs ?? l.price) * l.qty
    const net = halalas(l.price) * l.qty
    all += of
    asked += net
    take(i, of, net)
  })
  take(null, all, asked - halalas(discount))
  return worst
}
