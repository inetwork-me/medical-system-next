"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import type { ApiSalesReceipt } from "@/lib/api"
import { QrCode } from "@/components/ds/qr-code"
import { amount } from "@/modules/billing/money"
import { usePaidBy } from "./dialog-parts-live"
import { useSalesLive } from "./live"
import { Latin, ltr } from "./parts"

/** The receipt of a sale on paper, in the user's language. It opens the browser's print once and shows on paper only. `copy` marks a reprint. */
export function SalesReceipt({ sale, copy, onDone }: { sale: ApiSalesReceipt; copy?: React.ReactNode; onDone: () => void }) {
  const t = useTranslations("pharmacy.counter.paper")
  const tm = useTranslations("pharmacy.counter.method")
  const paidBy = usePaidBy()
  const ts = useTranslations("sales.counter")
  const { named, money, longDay, clock } = useSalesLive()
  const done = React.useEffectEvent(onDone)

  React.useEffect(() => {
    const html = document.documentElement
    const clear = () => {
      html.removeAttribute("data-printing")
      done()
    }
    window.addEventListener("afterprint", clear, { once: true })
    const timer = window.setTimeout(() => {
      html.setAttribute("data-printing", "")
      window.print()
    }, 100)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("afterprint", clear)
      html.removeAttribute("data-printing")
    }
  }, [])

  const facts: [string, React.ReactNode][] = [
    [t("invoice"), <Latin key="i">{sale.invoice_no}</Latin>],
    [t("sale"), <Latin key="s">{sale.no}</Latin>],
    [t("date"), `${longDay(sale.sold_at)} · ${clock(sale.sold_at)}`],
    [t("customer"), sale.customer ? <bdi key="p">{named(sale.customer)}</bdi> : t("walkin")],
    ...(sale.customer ? ([[t("mrn"), <Latin key="m">{sale.customer.mrn}</Latin>]] as [string, React.ReactNode][]) : []),
    ...(sale.seller ? ([[t("seller"), <bdi key="b">{named(sale.seller)}</bdi>]] as [string, React.ReactNode][]) : []),
  ]
  const sums: [string, string][] = [
    [t("subtotal"), money(sale.totals.subtotal)],
    ...(sale.totals.discount > 0 ? ([[ts("discountRow"), `− ${money(sale.totals.discount)}`]] as [string, string][]) : []),
    [t("vat"), money(sale.totals.vat)],
    [t("total"), money(sale.totals.total)],
    ...sale.payments.map((p): [string, string] => [t("paidBy", { method: paidBy([p.method], tm) }), money(p.amount)]),
  ]
  return createPortal(
    <div data-print-area="copy" className="hidden w-80 bg-white p-4 text-xs text-black print:block">
      <p className="text-center text-base font-semibold">{named(sale.centre)}</p>
      <p className="text-center">{named(sale.branch)}</p>
      <p className="text-center">{t("vatNo", { no: ltr(sale.centre.vat || "—") })}</p>
      {sale.centre.cr && <p className="text-center">{t("cr", { no: ltr(sale.centre.cr) })}</p>}
      <p className="py-2 text-center text-sm font-semibold">{t("title")}</p>
      {copy && <p className="pb-2 text-center text-sm font-semibold">{copy}</p>}
      <dl className="flex flex-col gap-1 border-t pt-2">
        {facts.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt>{k}</dt>
            <dd className="text-end">{v}</dd>
          </div>
        ))}
      </dl>
      <ul className="my-2 flex flex-col gap-2 border-y py-2">
        {sale.lines.map((l, i) => (
          <li key={i} className="flex flex-col">
            <span className="font-medium">{named(l)}</span>
            <span className="flex justify-between gap-4">
              <bdi>
                {l.qty} × {amount(l.price)}
              </bdi>
              <bdi>{amount(l.total)}</bdi>
            </span>
            <span>{t("rate", { pct: Math.round(l.vat_rate * 100) })}</span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-1">
        {sums.map(([k, v], i) => (
          <div key={i} className="flex justify-between gap-4">
            <dt>{k}</dt>
            <dd className="font-medium">
              <bdi>{v}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      {sale.qr && (
        <div className="flex justify-center pt-3">
          <QrCode value={sale.qr} size={112} quiet={2} label={t("qr")} />
        </div>
      )}
    </div>,
    document.body
  )
}
