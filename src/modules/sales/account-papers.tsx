"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import type { ApiAccountParty, ApiAccountQuote, ApiAccountStatement } from "@/lib/api"
import { amount } from "@/modules/billing/money"
import { useSalesLive } from "./live"
import { Latin, ltr, num } from "./parts"

/* The papers of a business account: a quote and a statement. Each opens the browser's print once and shows on paper only. */

/** Prints what is on the paper, then says it is done. */
function usePrintOnce(onDone: () => void) {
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
}

/** In the flow of the page, so a long paper goes on to the next sheet. */
const PAPER = "hidden w-full bg-white text-xs text-black print:static! print:block"
const HEAD = "border-b border-black px-1.5 py-1.5 text-start font-semibold"
const CELL = "border-b border-neutral-300 px-1.5 py-1.5 align-top"
const END = "text-end whitespace-nowrap tabular-nums"

function Sums({ rows }: { rows: [React.ReactNode, number][] }) {
  return (
    <dl className="ms-auto flex w-80 break-inside-avoid flex-col gap-1">
      {rows.map(([k, v], i) => (
        <div key={i} className={i === rows.length - 1 ? "flex justify-between gap-4 border-t border-black pt-1 font-semibold" : "flex justify-between gap-4"}>
          <dt>{k}</dt>
          <dd className="tabular-nums">
            <bdi>{amount(v)}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Arabic with English beside it, whatever the language of the person: it goes to the company. */
export function QuotePaper({ quote, onDone }: { quote: ApiAccountQuote; onDone: () => void }) {
  const t = useTranslations("sales.biz.paper.quote")
  const { dates } = useSalesLive()
  usePrintOnce(onDone)
  const party = (p: ApiAccountParty) => (
    <>
      <p className="text-sm font-semibold">{p.name_ar || p.name_en}</p>
      {p.name_en && p.name_en !== p.name_ar && (
        <p>
          <bdi>{p.name_en}</bdi>
        </p>
      )}
      {p.vat_number && <p>{t("vat", { no: ltr(p.vat_number) })}</p>}
      {p.cr_number && <p>{t("cr", { no: ltr(p.cr_number) })}</p>}
    </>
  )
  return createPortal(
    <div data-print-area="copy" dir="rtl" lang="ar" className={PAPER}>
      <header className="flex justify-between gap-6 border-b border-black pb-3">
        <div>{party(quote.seller)}</div>
        <div className="text-end">
          <p className="text-lg font-semibold">{t("title")}</p>
          {quote.status === "cancelled" && <p className="text-sm font-semibold">{t("notValid")}</p>}
          <p>
            {t("no")} <Latin>{quote.no}</Latin>
          </p>
          <p>{t("version", { v: quote.shown_version })}</p>
          {quote.sent_at && (
            <p>
              {t("date")} <bdi>{dates.doc(quote.sent_at)}</bdi>
            </p>
          )}
          {quote.valid_until && (
            <p>
              {t("valid")} <bdi>{dates.doc(quote.valid_until)}</bdi>
            </p>
          )}
        </div>
      </header>
      <section className="py-3">
        <p>{t("to")}</p>
        {party(quote.account)}
      </section>
      <p className="pb-2 text-sm font-semibold">
        <bdi>{quote.name}</bdi>
      </p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={HEAD}>{t("item")}</th>
            {[t("qty"), t("price"), t("lineVat"), t("lineTotal")].map((h) => (
              <th key={h} className={`${HEAD} text-end`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {quote.lines.map((l, i) => (
            <tr key={i} className="break-inside-avoid">
              <td className={CELL}>
                <bdi className="block">{l.name_ar || l.name_en}</bdi>
                {l.name_en && l.name_en !== l.name_ar && <bdi className="block">{l.name_en}</bdi>}
                {l.unit && <span className="block">{t(`units.${l.unit}`)}</span>}
              </td>
              <td className={`${CELL} ${END}`}>{num(l.qty)}</td>
              <td className={`${CELL} ${END}`}>{amount(l.price)}</td>
              <td className={`${CELL} ${END}`}>
                <bdi>{Math.round(l.vat_rate * 100)}%</bdi>
              </td>
              <td className={`${CELL} ${END}`}>{amount(l.price * l.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="py-3">
        <Sums
          rows={[
            [t("subtotal"), quote.totals.subtotal],
            ...(quote.totals.discount > 0 ? ([[t("discount"), -quote.totals.discount]] as [string, number][]) : []),
            [t("vatSum"), quote.totals.vat],
            [t("total"), quote.totals.total],
          ]}
        />
      </div>
      <p>{t("sar")}</p>
      <p>{t("pay", { n: quote.account.pay_days })}</p>
      {quote.notes && (
        <section className="pt-3">
          <p className="font-semibold">{t("notes")}</p>
          <p className="whitespace-pre-wrap">
            <bdi>{quote.notes}</bdi>
          </p>
        </section>
      )}
    </div>,
    document.body
  )
}

/** What the company was billed and paid in the period, with what it owed after each. */
export function StatementPaper({ statement: s, onDone }: { statement: ApiAccountStatement; onDone: () => void }) {
  const t = useTranslations("sales.biz.paper.statement")
  const { named, dates, money } = useSalesLive()
  usePrintOnce(onDone)
  const party = (p: ApiAccountParty) => (
    <>
      <p className="text-sm font-semibold">{named(p)}</p>
      {p.vat_number && <p>{t("vat", { no: ltr(p.vat_number) })}</p>}
      {p.cr_number && <p>{t("cr", { no: ltr(p.cr_number) })}</p>}
    </>
  )
  return createPortal(
    <div data-print-area="copy" className={PAPER}>
      <header className="flex justify-between gap-6 border-b border-black pb-3">
        <div>{party(s.seller)}</div>
        <div className="text-end">
          <p className="text-lg font-semibold">{t("title")}</p>
          <p>
            {t("period")} <bdi>{dates.range(s.from, s.to)}</bdi>
          </p>
        </div>
      </header>
      <section className="py-3">
        <p>{t("to")}</p>
        {party(s.account)}
      </section>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={HEAD}>{t("date")}</th>
            <th className={HEAD}>{t("what")}</th>
            {[t("charged"), t("paid"), t("owed")].map((h) => (
              <th key={h} className={`${HEAD} text-end`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={CELL} colSpan={4}>
              {t("opening")}
            </td>
            <td className={`${CELL} ${END}`}>{amount(s.opening)}</td>
          </tr>
          {s.rows.map((r, i) => (
            <tr key={i} className="break-inside-avoid">
              <td className={`${CELL} whitespace-nowrap`}>{dates.short(r.on)}</td>
              <td className={CELL}>
                {t(`kinds.${r.kind}`)} <Latin>{r.no}</Latin>
                {r.due_on && <span className="block">{t("due", { date: dates.short(r.due_on) })}</span>}
              </td>
              <td className={`${CELL} ${END}`}>{r.charged ? amount(r.charged) : ""}</td>
              <td className={`${CELL} ${END}`}>{r.paid ? amount(r.paid) : ""}</td>
              <td className={`${CELL} ${END}`}>{amount(r.owed)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {s.rows.length === 0 && <p className="py-3">{t("none")}</p>}
      {s.folded > 0 && <p className="pt-2">{t("folded", { n: s.folded })}</p>}
      <p className="pt-3 text-end text-sm font-semibold">
        {t("closing")} <bdi>{money(s.closing)}</bdi>
      </p>
    </div>,
    document.body
  )
}
