"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useLocale, useTranslations } from "next-intl"

import type { ApiInvoice } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { useMoney } from "./money"
import { Latin, ltrRun } from "./parts"

/**
 * A copy of a payment's receipt on paper, with the copy number the server gave it. It opens the browser's print once and shows on paper only; the invoice
 * behind it is kept off this print.
 */
export function CopyReceipt({ inv, paymentId, copy, mark, onDone }: { inv: ApiInvoice; paymentId: number; copy: number; mark: boolean; onDone: () => void }) {
  const t = useTranslations("billing.req.live.paper")
  const tm = useTranslations("billing.method")
  const locale = useLocale()
  const dates = useDates()
  const money = useMoney()
  const done = React.useEffectEvent(onDone)

  React.useEffect(() => {
    const html = document.documentElement
    const clear = () => {
      html.removeAttribute("data-printing")
      done()
    }
    window.addEventListener("afterprint", clear, { once: true })
    // The dialog closes first, so it is not behind the print window.
    const timer = window.setTimeout(() => {
      html.setAttribute("data-printing", "")
      window.print()
    }, 300)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("afterprint", clear)
      html.removeAttribute("data-printing")
    }
  }, [])

  const pay = inv.payments.find((p) => p.id === paymentId)
  if (!pay) return null
  const named = (o: { name_en: string; name_ar: string }) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)
  const rows: [string, React.ReactNode][] = [
    [t("receipt"), <Latin key="r">{pay.receipt_no}</Latin>],
    [t("invoice"), <Latin key="i">{inv.no}</Latin>],
    [t("patient"), <bdi key="p">{named(inv.patient)}</bdi>],
    [t("paid"), money(pay.amount)],
    [t("method"), tm(pay.method)],
    [t("date"), `${dates.dayMonth(pay.paid_at)} ${dates.year(pay.paid_at)} · ${pay.paid_at.slice(11, 16)}`],
    [t("takenBy"), <bdi key="b">{pay.by_name ?? "—"}</bdi>],
  ]
  return createPortal(
    <div data-print-area="copy" className="hidden w-80 bg-white p-4 text-sm text-black print:block">
      {mark && <p className="pb-2 text-center text-xl font-semibold tracking-widest">{t("copy")}</p>}
      <p className="text-base font-semibold">{named(inv.center)}</p>
      <p className="pb-2 text-xs">{t("vat", { no: ltrRun(inv.center.vat_no || "—") })}</p>
      <p className="flex justify-between gap-4 pb-3 font-semibold">
        <span>{t("title")}</span>
        <span>{t("copyNo", { n: copy })}</span>
      </p>
      <dl className="flex flex-col gap-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-t pt-2">
            <dt>{k}</dt>
            <dd className="text-end font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </div>,
    document.body
  )
}
