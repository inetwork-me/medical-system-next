"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import type { ApiTreasuryOpenedShift } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { clock, placeOf, useLiveText } from "./live-parts"

/** The float receipt on paper: the shift, the float, who gave it and who took it, and the time. It opens the browser's print once and shows on paper only. */
export function FloatReceipt({ shift, onDone }: { shift: ApiTreasuryOpenedShift; onDone: () => void }) {
  const t = useTranslations("treasury.receipt")
  const { who, place, sar } = useLiveText()
  const dates = useDates()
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

  const rows: [string, React.ReactNode][] = [
    [t("shift"), <bdi key="n" dir="ltr">{shift.no}</bdi>],
    [t("treasury"), place(placeOf(shift))],
    [t("time"), `${dates.dayMonth(shift.opened_at)} ${dates.year(shift.opened_at)} · ${clock(shift.opened_at)}`],
    [t("float"), sar(shift.opening)],
    [t("from"), who(shift.float_from)],
    [t("to"), who(shift.cashier)],
  ]
  return createPortal(
    <div data-print-area className="hidden w-80 bg-white p-4 text-sm text-black print:block">
      <p className="pb-3 text-base font-semibold">{t("title")}</p>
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
