"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isTabEnabled } from "@/lib/modules"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { SendToPatientDialog, useSendWords } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { reachOf } from "@/lib/patient-reach"
import { sendEvent, sendNote, type SendChoice } from "@/lib/patient-send"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { BILL_NOW, CENTER, insurerOf, type Invoice, type InvoiceEvent } from "./data"
import { claimsHref, creditNoteHref, INVOICES_HREF } from "./href"
import { CreditNoteDialog } from "./credit-note"
import { useMoney } from "./money"
import { ClaimStatusBadge, InvoiceStatusBadge, Latin, ltrRun } from "./parts"
import { RecordPaymentDialog } from "./payment-dialog"
import { zatcaQrPayload } from "./zatca"
import { QrCode } from "@/components/ds/qr-code"
import { billCan } from "./roles"
import { canCollect, creditedLines, invoiceStatus, lineTotal, lineVat, lineNet, sendInvoice, totals } from "./rules"
import { getInvoice, saveInvoice, useBillRole, useClaim, useInvoice } from "./store"
import { useBillText } from "./text"
import { AskDiscountDialog, CancelPaymentDialog, ReprintDialog, useInvoiceRequests } from "./requests"
import { statementHref } from "./statement"

const timeOf = (iso: string) => iso.slice(11, 16)
/** "15%" as a Latin run, so it never reads "%15" inside Arabic. */
const pctRun = (n: number) => ltrRun(`${n}%`)
const pct = (rate: number) => pctRun(Math.round(rate * 100))

/* ------------------------------------------------------------------ paper */

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm text-foreground">{children}</span>
    </div>
  )
}

function SumRow({ label, value, tone, last }: { label: string; value: string; tone?: "success" | "destructive"; last?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3 py-2.5", !last && "border-b")}>
      <span className="w-[140px] shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className={cn("text-sm tabular-nums", tone === "success" ? "text-success" : tone === "destructive" ? "text-destructive" : "text-foreground")}>
        {value}
      </span>
    </div>
  )
}

/**
 * Widget / Bill Invoice — the tax-invoice paper (A4-like, 736; prints on A4). Letterhead (VAT no., CR, ZATCA QR),
 * "Tax invoice" + no. and issue time + status, patient / MRN / insurer + class / visit / doctor / claim, the lines
 * (item, qty, price, VAT, total — compact: item and total), the totals (subtotal, VAT, total, insurer share, patient
 * share, each payment, balance in red) and the footer (ZATCA reporting time + UUID, refund note).
 */
export function InvoicePaper({ inv, className }: { inv: Invoice; className?: string }) {
  const t = useTranslations("billing.invoice")
  const tm = useTranslations("billing")
  const { b, patient, payerName, insurerShort, doctorName, date, docDate } = useBillText()
  const dates = useDates()
  const money = useMoney()
  const p = patient(inv.patient)
  const tt = totals(inv)
  const ins = inv.payer === "cash" ? undefined : insurerOf(inv.payer)
  const vatLabel = (k: "line" | "sum") => (tt.vatRate == null ? t(`${k}.vatMixed`) : t(`${k}.vat`, { rate: pct(tt.vatRate) }))
  const n2 = (n: number) =>
    new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n)
  const uuid = `${inv.zatca.uuid.slice(0, 4)}…${inv.zatca.uuid.slice(-4)}`
  // "Paid · cash 19 Nov": common nouns lower-case inside the label, brand names (mada, Apple Pay) as they are.
  const methodWord = (m: Invoice["payments"][number]["method"]) => {
    const w = tm(`method.${m}`)
    return m === "cash" || m === "card" || m === "transfer" ? w.toLowerCase() : w
  }
  const z = inv.zatca

  return (
    <article data-bill-paper aria-label={t("taxInvoice")} className={cn("@container/paper rounded-lg border bg-card shadow-md", className)}>
      <div className="flex flex-col gap-5 p-4 @xl/paper:p-9">
        <header className="flex items-start gap-3">
          <span aria-hidden className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-accent text-primary">
            <Icon name="receipt-2" size={20} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-lg font-semibold text-foreground">{b(CENTER.name)}</p>
            <p className="text-xs text-muted-foreground">
              <bdi>
                {t("seller", {
                  vat: ltrRun(CENTER.vatNo),
                  cr: ltrRun(CENTER.cr),
                  city: b(CENTER.city),
                })}
              </bdi>
            </p>
          </div>
          {/* ZATCA QR: the TLV payload (seller, VAT no., time, total, VAT, hash), encoded as a real QR code. */}
        <div className="hidden flex-col items-center gap-0.5 @xl/paper:flex">
          <span className="inline-flex rounded-md border bg-white p-1">
            <QrCode value={zatcaQrPayload(inv)} size={88} quiet={2} label={t("qr")} />
          </span>
          <span className="text-xs text-muted-foreground">{t("zatca")}</span>
        </div>
      </header>

        <div aria-hidden className="h-px bg-border" />

        <div className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="text-xl font-semibold text-foreground">{t("taxInvoice")}</h2>
            <p className="text-xs text-muted-foreground">
              <bdi>
                {t("issued", {
                  no: ltrRun(inv.no),
                  // A tax invoice is a document: the main date (Hijri by default) and the Gregorian date after it (v13.5).
                  date: docDate(inv.issuedAt),
                  time: timeOf(inv.issuedAt),
                })}
              </bdi>
            </p>
          </div>
          <InvoiceStatusBadge status={invoiceStatus(inv)} />
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-5 @xl/paper:grid-cols-3">
          <Info label={t("field.patient")}>{b(p.name)}</Info>
          <Info label={t("field.mrn")}>
            <Latin>{p.mrn}</Latin>
          </Info>
          <Info label={t("field.insurer")}>
            {ins
              ? t("insurerClass", {
                  name: b(ins.name),
                  cls: ltrRun(inv.class ?? "—"),
                })
              : payerName(inv)}
          </Info>
          <Info label={t("field.visit")}>
            {inv.visitId
              ? t("visit", {
                  date: date(inv.visitAt),
                  clinic: b(inv.clinic),
                })
              : "—"}
          </Info>
          <Info label={t("field.doctor")}>{inv.doctor ? doctorName(inv.doctor) : "—"}</Info>
          <Info label={t("field.claim")}>{inv.claimNo ? <Latin>{inv.claimNo}</Latin> : "—"}</Info>
        </div>

        <div className="overflow-hidden rounded-[10px] border">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start font-normal">{t("line.item")}</th>
                <th className="hidden w-12 px-1.5 py-2 text-start font-normal @xl/paper:table-cell">{t("line.qty")}</th>
                <th className="hidden w-[88px] px-1.5 py-2 text-start font-normal @xl/paper:table-cell">{t("line.price")}</th>
                <th className="hidden w-[88px] px-1.5 py-2 text-start font-normal @xl/paper:table-cell">{vatLabel("line")}</th>
                <th className="w-[100px] px-3 py-2 text-start font-normal @xl/paper:w-[100px]">{t("line.total")}</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((l, i) => (
                <tr key={i} className="border-t">
                  <td className="px-3 py-2 text-foreground">{b(l.item)}</td>
                  <td className="hidden px-1.5 py-2 tabular-nums @xl/paper:table-cell">{l.qty}</td>
                  <td className="hidden px-1.5 py-2 tabular-nums @xl/paper:table-cell">{n2(lineNet(l) / l.qty)}</td>
                  <td className="hidden px-1.5 py-2 tabular-nums @xl/paper:table-cell">{n2(lineVat(l))}</td>
                  <td className="px-3 py-2 tabular-nums">{n2(lineTotal(l))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end">
          <div className="flex w-full flex-col @xl/paper:w-80">
            <SumRow label={t("sum.subtotal")} value={money(tt.subtotal)} />
            <SumRow label={vatLabel("sum")} value={money(tt.vat)} />
            <SumRow label={t("sum.total")} value={money(tt.total)} />
            {ins && (
              <SumRow
                label={
                  tt.capped
                    ? t("sum.insurerPaysCapped", { insurer: insurerShort(ins.id) })
                    : t("sum.insurerPays", { insurer: insurerShort(ins.id), pct: pctRun(100 - inv.copay.pct) })
                }
                value={money(tt.insurerShare)}
              />
            )}
            <SumRow
              label={
                !ins
                  ? t("sum.patientPaysCash")
                  : inv.copay.cap != null
                    ? t("sum.patientPaysCapped", { pct: pctRun(inv.copay.pct), cap: money(inv.copay.cap, { whole: true }) })
                    : t("sum.patientPays", { pct: pctRun(inv.copay.pct) })
              }
              value={money(tt.patientShare)}
            />
            {inv.payments.map((pay, i) => (
              <SumRow
                key={i}
                label={t("sum.paid", {
                  method: methodWord(pay.method),
                  date: dates.dayMonth(pay.at),
                })}
                value={money(pay.amount)}
                tone="success"
              />
            ))}
            {(inv.credits ?? []).map((c) => (
              <SumRow key={c.cn} label={t("sum.credited", { cn: ltrRun(c.cn) })} value={money(-c.total)} />
            ))}
            {tt.refunded > 0 && <SumRow label={t("sum.refunded")} value={money(-tt.refunded)} />}
            <SumRow label={t("sum.balance")} value={money(tt.balance)} tone={tt.balance > 0 ? "destructive" : undefined} last />
          </div>
        </div>

        {inv.note && (
          // New invoice · Note: printed on the invoice for the patient.
          <p className="rounded-lg bg-muted p-3 text-sm text-foreground">{b(inv.note)}</p>
        )}

        <footer className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          <p>
            <bdi>
              {z.status === "reported" || z.status === "cleared"
                ? t(`footer.${z.status}`, {
                    // ZATCA reporting stays Gregorian whatever the main calendar.
                    date: `${dates.g.dayMonth(z.reportedAt ?? inv.issuedAt)} ${dates.g.year(z.reportedAt ?? inv.issuedAt)}`,
                    time: timeOf(z.reportedAt ?? inv.issuedAt),
                    uuid: ltrRun(uuid),
                  })
                : t(`footer.${z.status}`, { uuid: ltrRun(uuid) })}
            </bdi>
          </p>
          <p>
            <bdi>
              {inv.credits?.length
                ? t("footer.credited", { cn: ltrRun(inv.credits.map((c) => c.cn).join(", ")) })
                : t("footer.refund", {
                    days: CENTER.refundDays,
                    email: ltrRun(CENTER.billingEmail),
                  })}
            </bdi>
          </p>
        </footer>
      </div>
    </article>
  )
}

/* ------------------------------------------------------------------ side column */

function Card({ title, description, children, flow }: { title: string; description?: React.ReactNode; children: React.ReactNode; flow?: string }) {
  return (
    <section data-flow={flow} className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </header>
      {children}
    </section>
  )
}

/** A history line: the design's text, or the session's facts worded in the reader's language. */
function useEventText() {
  const t = useTranslations("billing.invoice.history")
  const tw = useTranslations("billing.invoice.who")
  const tm = useTranslations("billing")
  const { b } = useBillText()
  const money = useMoney()
  return (e: InvoiceEvent) => {
    if (e.text) return b(e.text)
    if (e.paid)
      return t("paid", {
        amount: money(e.paid.amount, { whole: true }),
        method: tm(`methodIn.${e.paid.method}`),
        name: b(e.paid.byName),
      })
    if (e.sent?.note) return t("sentVia", { line: b(e.sent.note) })
    if (e.sent) return t("sent", { who: tw(e.sent.to) })
    if (e.credited) return t("credited", { cn: ltrRun(e.credited.cn), amount: money(e.credited.total), name: b(e.credited.byName) })
    return ""
  }
}

/**
 * Widget / Bill Invoice Side: Patient payment (co-pay rule, patient pays / paid / balance, Record payment),
 * Insurance claim (no., amount + sent time, status, Open claims — off with the Claims tab), History.
 */
export type InvoiceRequestKind = "discount" | "reprint" | "cancel"
export function InvoiceSide({ inv, onRecord, onRequest }: { inv: Invoice; onRecord?: () => void; onRequest?: (k: InvoiceRequestKind) => void }) {
  const t = useTranslations("billing.invoice")
  const { insurerShort } = useBillText()
  const dates = useDates()
  const money = useMoney()
  const role = useBillRole()
  const claim = useClaim(inv.claimNo ?? "")
  const eventText = useEventText()
  const tt = totals(inv)
  const tr = useTranslations("billing.req")
  // v12.1: approved discounts and cancelled payments change what's shown; waiting ones only show as a note.
  const rq = useInvoiceRequests(inv)
  const events = [...inv.events].sort((a, z) => a.at.localeCompare(z.at))
  const sameDay = (iso: string) => iso.slice(0, 10) === inv.issuedAt.slice(0, 10)
  const claimsOn = isTabEnabled("billing", "claims")

  return (
    <div className="flex flex-col gap-4">
      <Card
        flow="bl-inv-pay"
        title={t("pay.title")}
        description={
          inv.payer === "cash"
            ? t("pay.cash")
            : inv.copay.cap != null
              ? t("pay.copayCapped", { pct: pctRun(inv.copay.pct), cap: money(inv.copay.cap, { whole: true }), insurer: insurerShort(inv.payer), cls: ltrRun(inv.class ?? "—") })
              : t("pay.copay", { pct: pctRun(inv.copay.pct), insurer: insurerShort(inv.payer), cls: ltrRun(inv.class ?? "—") })
        }
      >
        <div data-flow="bl-inv-paid" className="flex flex-col">
          <SumRow label={t("pay.patientPays")} value={money(tt.net.patient)} />
          {rq.discountApproved > 0 && <SumRow label={tr("discountRow")} value={`−${money(rq.discountApproved)}`} tone="success" />}
          <SumRow label={t("pay.paid")} value={money(rq.paid)} tone="success" />
          {tt.refunded > 0 && <SumRow label={t("pay.refunded")} value={money(tt.refunded)} />}
          <SumRow label={t("pay.balance")} value={money(rq.balance)} tone={rq.balance > 0 ? "destructive" : undefined} last />
        </div>
        {rq.discountWaiting && (
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">
            <bdi>{tr("discountWaiting", { id: ltrRun(rq.discountWaiting.id), amount: money(Math.abs(rq.discountWaiting.amount ?? 0)) })}</bdi>
          </p>
        )}
        {rq.cancelWaiting.size > 0 && (
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">
            <bdi>{tr("cancelWaiting", { id: ltrRun([...rq.cancelWaiting][0]) })}</bdi>
          </p>
        )}
        {(inv.credits ?? []).map((c) => (
          <Button key={c.cn} variant="outline" size="sm" className="w-full" asChild>
            <Link href={creditNoteHref(c.cn)}>
              <Icon name="receipt-minus" size={18} />
              <bdi>{t("openCredit", { cn: ltrRun(c.cn) })}</bdi>
            </Link>
          </Button>
        ))}
        {onRecord && canCollect(inv) && billCan(role, "collect") && (
          <Button data-flow="bl-inv-record" className="w-full" onClick={onRecord}>
            <Icon name="wallet-money" size={24} />
            {t("record")}
          </Button>
        )}
        {onRequest && (
          <div className="flex flex-col gap-2">
            {billCan(role, "collect") && (
              <>
                <Button data-flow="bl-inv-discount" variant="outline" className="w-full" onClick={() => onRequest("discount")} disabled={!!rq.discountWaiting || rq.patientPays <= 0}>
                  <Icon name="receipt-discount" size={18} />
                  {tr("askDiscount")}
                </Button>
                <Button data-flow="bl-inv-reprint" variant="outline" className="w-full" onClick={() => onRequest("reprint")} disabled={!inv.payments.length}>
                  <Icon name="printer" size={18} />
                  {tr("reprintReceipt")}
                </Button>
                <Button data-flow="bl-inv-cancel-pay" variant="outline" className="w-full" onClick={() => onRequest("cancel")} disabled={!inv.payments.some((_, i) => !rq.cancelledReceipts.has(rq.receipts[i]) && !rq.cancelWaiting.has(rq.receipts[i]))}>
                  <Icon name="receipt-minus" size={18} />
                  {tr("cancelPayment")}
                </Button>
              </>
            )}
            <Button data-flow="bl-inv-statement" variant="outline" className="w-full" asChild>
              <Link href={statementHref(inv.patient)}>
                <Icon name="receipt-text" size={18} />
                {tr("statement")}
              </Link>
            </Button>
          </div>
        )}
      </Card>

      {claim && claimsOn && (
        <Card
          title={t("claim.title")}
          description={
            claim.submittedAt ? t("claim.sent", { insurer: insurerShort(claim.insurer) }) : t("claim.notSent", { insurer: insurerShort(claim.insurer) })
          }
        >
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <Latin className="text-sm text-foreground">{claim.no}</Latin>
              <span className="text-xs text-muted-foreground tabular-nums">
                {claim.submittedAt
                  ? t("claim.line", {
                      amount: money(claim.amount),
                      date: dates.dayMonth(claim.submittedAt),
                      time: timeOf(claim.submittedAt),
                    })
                  : money(claim.amount)}
              </span>
            </div>
            <ClaimStatusBadge status={claim.status} />
          </div>
          <Button variant="outline" size="sm" className="w-full" asChild>
            <Link href={claimsHref({ q: claim.no })}>{t("claim.open")}</Link>
          </Button>
        </Card>
      )}

      {events.length > 0 && (
        <Card title={t("history.title")} flow="bl-inv-history">
          <ol className="flex flex-col gap-4">
            {events.map((e, i) => (
              <li key={i} className="flex gap-2.5 text-xs">
                <span className="w-10 shrink-0 text-muted-foreground tabular-nums">{sameDay(e.at) ? timeOf(e.at) : dates.dayMonth(e.at)}</span>
                <span className="min-w-0 flex-1 text-foreground">{eventText(e)}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Overlay · Send invoice (v15.4): the Summary (Patient pays / Paid / Balance) and the Send to the patient block —
 * Email first when there's one on file, else WhatsApp → SMS → Printed; a child's go to the guardian. Logged in History
 * with the channel used; the toast says what went where ("Email to the father · password by SMS · Nabdi app").
 */
function SendInvoiceDialog({ inv, onOpenChange }: { inv: Invoice; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("send.invoice")
  const tp = useTranslations("billing.invoice.pay")
  const { b, patient } = useBillText()
  const money = useMoney()
  const pt = patient(inv.patient)
  const reach = React.useMemo(() => reachOf(pt), [pt])
  const words = useSendWords(reach)
  const tt = totals(inv)
  const rq = useInvoiceRequests(inv)
  const sent = (c: SendChoice) => {
    const cur = getInvoice(inv.no)
    if (!cur) return
    saveInvoice(sendInvoice(cur, reach.child ? "guardian" : "patient", BILL_NOW, { event: sendEvent(c, BILL_NOW, "reception"), note: sendNote(c, reach) }))
    toast.success(t("toast"), { description: <bdi>{words.line(c)}</bdi> })
  }
  return (
    <SendToPatientDialog title={t("title")} description={<bdi>{`${ltrRun(inv.no)} · ${b(pt.name)}`}</bdi>} reach={reach} doc="invoice" no={inv.no} where="billing" prefer="email" width="sm:max-w-140" onSent={sent} onOpenChange={onOpenChange} flow="bl-send">
      <div data-flow="bl-send-summary" className="flex flex-col rounded-lg border px-3">
        <SumRow label={tp("patientPays")} value={money(tt.net.patient)} />
        <SumRow label={tp("paid")} value={money(rq.paid)} tone="success" />
        <SumRow label={tp("balance")} value={money(rq.balance)} tone={rq.balance > 0 ? "destructive" : undefined} last />
      </div>
    </SendToPatientDialog>
  )
}

function MobileBar({ inv, onCredit }: { inv: Invoice; onCredit?: () => void }) {
  const t = useTranslations("billing.invoice")
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={INVOICES_HREF} aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      <ActionMenu
        title={inv.no}
        trigger={
          <Button data-flow="bl-inv-more" variant="ghost" size="icon" aria-label={t("more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[
          [
            ...(onCredit ? [{ key: "credit", icon: "receipt-minus" as const, label: t("creditNote"), onSelect: onCredit, flow: "bl-inv-credit" }] : []),
            {
              key: "print",
              icon: "printer",
              label: t("print"),
              onSelect: () => window.print(),
            },
          ],
        ]}
      />
    </div>
  )
}

/**
 * Invoice page (`/billing/invoices/invoice?no=INV-2611-0241`): header Back · "Billing / Invoices" over "INV-2611-0241 ·
 * Abdullah Al-Shammari"; actions Send to patient · Record payment; the paper beside the side column (stacked below
 * 1120 px of content). Mobile: Back · "Invoice" · ⋯ replaces the app bar. Printing prints the paper alone on A4.
 */
export function InvoicePage() {
  const t = useTranslations("billing.invoice")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const { b, patient } = useBillText()
  const role = useBillRole()
  const inv = useInvoice(useSearchParams().get("no") ?? "")
  const [sending, setSending] = React.useState(false)
  const [paying, setPaying] = React.useState(false)
  const [crediting, setCrediting] = React.useState(false)
  const [request, setRequest] = React.useState<InvoiceRequestKind | null>(null)

  if (!inv) {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="receipt-2"
            title={t("notFound")}
            description={t("notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href={INVOICES_HREF}>
                  <Icon name="arrow-left" size={16} />
                  {t("backToList")}
                </Link>
              </Button>
            }
          />
        </div>
      </PageContainer>
    )
  }

  const collect = canCollect(inv) && billCan(role, "collect")
  // Credit note: reception / finance, while some line is still on the invoice (credited lines can't be credited twice).
  const credit = billCan(role, "creditNote") && creditedLines(inv).size < inv.lines.length
  return (
    <>
      <PageTitle
        title={t("title", { no: inv.no, name: b(patient(inv.patient).name) })}
        crumbs={[
          { label: tn("billing"), href: "/billing" },
          { label: tt("invoices"), href: INVOICES_HREF },
        ]}
        back={INVOICES_HREF}
      />
      <MobileBar inv={inv} onCredit={credit ? () => setCrediting(true) : undefined} />
      <PageContainer className="@container/ip">
        <PageHeader
          actions={
            <>
              {/* Phones: Credit note sits in the ⋯ menu (MobileBar), so the three actions never run off the screen in Arabic. */}
              {credit && (
                <Button data-flow="bl-inv-credit" variant="outline" className="max-md:hidden" onClick={() => setCrediting(true)}>
                  <Icon name="receipt-minus" size={24} />
                  {t("creditNote")}
                </Button>
              )}
              {billCan(role, "sendInvoice") && (
                <Button data-flow="bl-inv-send" variant="outline" onClick={() => setSending(true)}>
                  <Icon name="send-2" size={24} />
                  {t("send")}
                </Button>
              )}
              {collect && (
                <Button data-flow="bl-inv-record" onClick={() => setPaying(true)}>
                  <Icon name="wallet-money" size={24} />
                  {t("record")}
                </Button>
              )}
            </>
          }
        />
        <div className="grid gap-4 @[68rem]/ip:grid-cols-[minmax(0,1fr)_360px] @[68rem]/ip:items-start @[68rem]/ip:gap-6">
          <InvoicePaper inv={inv} />
          <InvoiceSide inv={inv} onRecord={() => setPaying(true)} onRequest={setRequest} />
        </div>
      </PageContainer>
      {sending && <SendInvoiceDialog inv={inv} onOpenChange={setSending} />}
      {paying && <RecordPaymentDialog invoiceNo={inv.no} onOpenChange={setPaying} />}
      {crediting && <CreditNoteDialog invoiceNo={inv.no} onOpenChange={setCrediting} />}
      {request === "discount" && <AskDiscountDialog inv={inv} onOpenChange={() => setRequest(null)} />}
      {request === "reprint" && <ReprintDialog inv={inv} onOpenChange={() => setRequest(null)} />}
      {request === "cancel" && <CancelPaymentDialog inv={inv} onOpenChange={() => setRequest(null)} />}
    </>
  )
}
