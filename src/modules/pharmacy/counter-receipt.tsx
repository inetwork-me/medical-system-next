"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import type { ApiSaleReceipt } from "@/lib/api"
import { QrCode } from "@/components/ds/qr-code"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { Latin, ltrRun, usePharmacyText } from "./parts"

/** The receipt of a counter sale on paper, in the user's language. It opens the browser's print once and shows on paper only. */
export function CounterReceipt({ sale, onDone }: { sale: ApiSaleReceipt; onDone: () => void }) {
  const t = useTranslations("pharmacy.counter.paper")
  const tm = useTranslations("pharmacy.counter.method")
  const { ar, n2, money, dates, packMonth } = usePharmacyText()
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

  const side = (v: { name_en: string; name_ar: string }) => (ar ? v.name_ar || v.name_en : v.name_en || v.name_ar)
  const soldAt = new Date(sale.sold_at)
  const facts: [string, React.ReactNode][] = [
    [t("invoice"), <Latin key="i">{sale.invoice_no}</Latin>],
    [t("sale"), <Latin key="s">{sale.no}</Latin>],
    [t("date"), `${dates.dayMonth(soldAt)} ${dates.year(soldAt)} · ${riyadhTime(soldAt)}`],
    [t("customer"), sale.patient ? <bdi key="p">{side(sale.patient)}</bdi> : t("walkin")],
    ...(sale.patient ? ([[t("mrn"), <Latin key="m">{sale.patient.mrn}</Latin>]] as [string, React.ReactNode][]) : []),
    ...(sale.seller ? ([[t("seller"), <bdi key="b">{side(sale.seller)}</bdi>]] as [string, React.ReactNode][]) : []),
  ]
  const sums: [string, number][] = [
    [t("subtotal"), sale.totals.subtotal],
    [t("vat"), sale.totals.vat],
    [t("total"), sale.totals.total],
    ...(sale.totals.insurer_share > 0 ? ([[t("insurer"), -sale.totals.insurer_share]] as [string, number][]) : []),
    [t("pays"), sale.totals.patient_pays],
    ...sale.payments.map((p): [string, number] => [t("paidBy", { method: tm(p.method) }), p.amount]),
  ]
  return createPortal(
    <div data-print-area="copy" className="hidden w-80 bg-white p-4 text-xs text-black print:block">
      <p className="text-center text-base font-semibold">{side(sale.centre)}</p>
      <p className="text-center">{side(sale.branch)}</p>
      <p className="text-center">{t("vatNo", { no: ltrRun(sale.centre.vat || "—") })}</p>
      {sale.centre.cr && <p className="text-center">{t("cr", { no: ltrRun(sale.centre.cr) })}</p>}
      <p className="py-2 text-center text-sm font-semibold">{t("title")}</p>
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
            <span className="font-medium">{side(l)}</span>
            <span className="flex justify-between gap-4">
              <bdi>
                {l.qty} × {n2(l.price)}
              </bdi>
              <bdi>{n2(l.total)}</bdi>
            </span>
            <span>
              <Latin>{l.batch_no}</Latin> · {t("exp", { month: packMonth(l.expires_on) })} · {t("rate", { pct: Math.round(l.vat_rate * 100) })}
            </span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-1">
        {sums.map(([k, v], i) => (
          <div key={i} className="flex justify-between gap-4">
            <dt>{k}</dt>
            <dd className="font-medium">
              <bdi>{money(v)}</bdi>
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
