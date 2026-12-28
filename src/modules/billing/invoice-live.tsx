"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { ApiError, getBillingInvoice, type ApiInvoice, type ApiInvoiceEvent, type ApiInvoiceRequestType } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { QrCode } from "@/components/ds/qr-code"
import { EmptyState, LoadingState } from "@/components/ds/states"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { CLAIMS_HREF, INVOICES_HREF, claimsHref } from "./href"
import { useMoney } from "./money"
import { ClaimStatusBadge, InvoiceStatusBadge, Latin, ltrRun } from "./parts"
import { RecordPaymentLive } from "./payment-live"
import { CreditNoteDialogLive } from "./credit-dialog-live"
import { creditedPositions } from "./credit-preview"

/** The three requests load when one is opened first. */
const AskDiscountLive = dynamic(() => import("./request-dialogs-live").then((m) => m.AskDiscountLive), { ssr: false })
const ReprintLive = dynamic(() => import("./request-dialogs-live").then((m) => m.ReprintLive), { ssr: false })
const CancelPaymentLive = dynamic(() => import("./request-dialogs-live").then((m) => m.CancelPaymentLive), { ssr: false })
const CopyReceipt = dynamic(() => import("./copy-receipt").then((m) => m.CopyReceipt), { ssr: false })

/** The Claims role opens this page from a claim and nothing else of Invoices: it goes back to Claims, and has no statement (D247). */
const readsInvoices = () => holdsPermission("billing.invoices.view")

const timeOf = (iso: string) => iso.slice(11, 16)
const pctRun = (n: number) => ltrRun(`${n}%`)
const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)
const KNOWN_METHODS = ["cash", "mada", "card", "applepay", "transfer", "cheque"] as const

type Loaded = { state: "loading" } | { state: "ready"; inv: ApiInvoice } | { state: "missing" } | { state: "error" }

/** The invoice from the API: loading, ready, not found (also another branch or tenant) or failed; `set` swaps in a saved copy. */
function useInvoiceData(no: string) {
  const [data, setData] = React.useState<Loaded>({ state: "loading" })
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (!no) return
    const ctl = new AbortController()
    getBillingInvoice(no, ctl.signal).then(
      (res) => setData({ state: "ready", inv: res.data }),
      (e: unknown) => {
        if (ctl.signal.aborted) return
        setData(e instanceof ApiError && e.status === 404 ? { state: "missing" } : { state: "error" })
      }
    )
    return () => ctl.abort()
  }, [no, tick])
  return {
    data: no ? data : ({ state: "missing" } as Loaded),
    retry: () => {
      setData({ state: "loading" })
      setTick((n) => n + 1)
    },
    /** Read it again behind an open dialog. */
    refresh: () => setTick((n) => n + 1),
    set: (inv: ApiInvoice) => setData({ state: "ready", inv }),
  }
}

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
      <span className={cn("text-sm tabular-nums", tone === "success" ? "text-success" : tone === "destructive" ? "text-destructive" : "text-foreground")}>{value}</span>
    </div>
  )
}

const n2 = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

/** The tax-invoice paper, drawn from what the server sent: every total and the status are the server's. */
function Paper({ inv }: { inv: ApiInvoice }) {
  const t = useTranslations("billing.invoice")
  const tm = useTranslations("billing")
  const tc = useTranslations("common.availability")
  const ts = useTranslations("sales.account")
  const locale = useLocale()
  const dates = useDates()
  const money = useMoney()
  const tt = inv.totals
  const insured = inv.payer.key !== "cash"
  const pct = (rate: number) => pctRun(Math.round(rate * 100))
  const vatLabel = (k: "line" | "sum") => (tt.vat_rate == null ? t(`${k}.vatMixed`) : t(`${k}.vat`, { rate: pct(tt.vat_rate) }))
  const z = inv.zatca
  const uuid = z.uuid ? `${z.uuid.slice(0, 4)}…${z.uuid.slice(-4)}` : "—"
  const methodWord = (m: ApiInvoice["payments"][number]["method"]) => {
    const w = tm(`method.${m}`)
    return m === "cash" || m === "card" || m === "transfer" || m === "cheque" ? w.toLowerCase() : w
  }
  const city = locale === "ar" ? inv.center.city_ar : inv.center.city_en
  const insurer = named(inv.payer, locale)

  return (
    <article data-bill-paper aria-label={t("taxInvoice")} className="@container/paper rounded-lg border bg-card shadow-md">
      <div className="flex flex-col gap-5 p-4 @xl/paper:p-9">
        <header className="flex items-start gap-3">
          <span aria-hidden className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-accent text-primary">
            <Icon name="receipt-2" size={20} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-lg font-semibold text-foreground">{named(inv.center, locale)}</p>
            <p className="text-xs text-muted-foreground">
              <bdi>{t("seller", { vat: ltrRun(inv.center.vat_no || "—"), cr: ltrRun(inv.center.cr || "—"), city: city ?? "—" })}</bdi>
            </p>
          </div>
          <div className="hidden flex-col items-center gap-0.5 @xl/paper:flex">
            {z.qr && (
              <span className="inline-flex rounded-md border bg-white p-1">
                <QrCode value={z.qr} size={88} quiet={2} label={t("qr")} />
              </span>
            )}
            <span className="text-xs text-muted-foreground">{t("zatca")}</span>
          </div>
        </header>

        <div aria-hidden className="h-px bg-border" />

        <div className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="text-xl font-semibold text-foreground">{t("taxInvoice")}</h2>
            <p className="text-xs text-muted-foreground">
              <bdi>{t("issued", { no: ltrRun(inv.no), date: dates.doc(inv.issued_at), time: timeOf(inv.issued_at) })}</bdi>
            </p>
          </div>
          <InvoiceStatusBadge status={inv.status} />
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-5 @xl/paper:grid-cols-3">
          <Info label={t("field.patient")}>{named(inv.patient, locale)}</Info>
          <Info label={t("field.mrn")}>
            <Latin>{inv.patient.mrn ?? "—"}</Latin>
          </Info>
          <Info label={t("field.insurer")}>{insured && !inv.payer.company ? t("insurerClass", { name: insurer, cls: ltrRun(inv.class ?? "—") }) : insurer}</Info>
          {inv.payer.vat_number && (
            <Info label={ts("vat")}>
              <Latin>{inv.payer.vat_number}</Latin>
            </Info>
          )}
          <Info label={t("field.visit")}>
            {inv.visit && inv.visit.at ? t("visit", { date: `${dates.dayMonth(inv.visit.at)} ${dates.year(inv.visit.at)}`, clinic: inv.clinic ? named(inv.clinic, locale) : "—" }) : "—"}
          </Info>
          <Info label={t("field.doctor")}>{inv.doctor ? named(inv.doctor, locale) : "—"}</Info>
          <Info label={t("field.claim")}>{inv.claim ? <Latin>{inv.claim.no}</Latin> : "—"}</Info>
        </div>

        <div className="overflow-hidden rounded-[10px] border">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start font-normal">{t("line.item")}</th>
                <th className="hidden w-12 px-1.5 py-2 text-start font-normal @xl/paper:table-cell">{t("line.qty")}</th>
                <th className="hidden w-[88px] px-1.5 py-2 text-start font-normal @xl/paper:table-cell">{t("line.price")}</th>
                <th className="hidden w-[88px] px-1.5 py-2 text-start font-normal @xl/paper:table-cell">{vatLabel("line")}</th>
                <th className="w-[100px] px-3 py-2 text-start font-normal">{t("line.total")}</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((l) => (
                <tr key={l.position} className="border-t">
                  <td className="px-3 py-2 text-foreground">{named({ name_en: l.item_en, name_ar: l.item_ar }, locale)}</td>
                  <td className="hidden px-1.5 py-2 tabular-nums @xl/paper:table-cell">{l.qty}</td>
                  <td className="hidden px-1.5 py-2 tabular-nums @xl/paper:table-cell">{n2(l.price)}</td>
                  <td className="hidden px-1.5 py-2 tabular-nums @xl/paper:table-cell">{n2(l.vat)}</td>
                  <td className="px-3 py-2 tabular-nums">{n2(l.total)}</td>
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
            {insured && (
              <SumRow
                label={tt.capped ? t("sum.insurerPaysCapped", { insurer }) : t("sum.insurerPays", { insurer, pct: pctRun(100 - inv.copay.pct) })}
                value={money(tt.insurer_share)}
              />
            )}
            <SumRow
              label={
                !insured
                  ? t("sum.patientPaysCash")
                  : inv.copay.cap != null
                    ? t("sum.patientPaysCapped", { pct: pctRun(inv.copay.pct), cap: money(inv.copay.cap, { whole: true }) })
                    : t("sum.patientPays", { pct: pctRun(inv.copay.pct) })
              }
              value={money(tt.patient_share)}
            />
            {inv.payments.filter((pay) => !pay.cancelled).map((pay) => (
              <SumRow key={pay.id} label={t("sum.paid", { method: methodWord(pay.method), date: dates.dayMonth(pay.paid_at) })} value={money(pay.amount)} tone="success" />
            ))}
            {inv.credits.map((c) => (
              <SumRow key={c.cn_no} label={t("sum.credited", { cn: ltrRun(c.cn_no) })} value={money(-c.total)} />
            ))}
            {tt.refunded > 0 && <SumRow label={t("sum.refunded")} value={money(-tt.refunded)} />}
            <SumRow label={t("sum.balance")} value={money(tt.balance)} tone={tt.balance > 0 ? "destructive" : undefined} last />
          </div>
        </div>

        {inv.note && <p className="rounded-lg bg-muted p-3 text-sm text-foreground">{inv.note}</p>}

        <footer className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          {/* Reporting is not connected, so a waiting or failed report says so on hover (D49, D119), as on the list. */}
          <p title={z.status === "reported" || z.status === "cleared" ? undefined : tc("thirdParty")}>
            <bdi>
              {(z.status === "reported" || z.status === "cleared") && z.reported_at
                ? t(`footer.${z.status}`, { date: `${dates.g.dayMonth(z.reported_at)} ${dates.g.year(z.reported_at)}`, time: timeOf(z.reported_at), uuid: ltrRun(uuid) })
                : t(`footer.${z.status === "failed" ? "failed" : "pending"}`, { uuid: ltrRun(uuid) })}
            </bdi>
          </p>
          <p>
            <bdi>
              {inv.credits.length
                ? t("footer.credited", { cn: ltrRun(inv.credits.map((c) => c.cn_no).join(", ")) })
                : t("footer.refund", { days: inv.center.refund_days, email: ltrRun(inv.center.billing_email || "—") })}
            </bdi>
          </p>
        </footer>
      </div>
    </article>
  )
}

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

/** A history line worded in the reader's language from the event's kind and facts. */
function useEventText() {
  const t = useTranslations("billing.invoice.history")
  const tm = useTranslations("billing")
  const money = useMoney()
  return (e: ApiInvoiceEvent) => {
    const name = e.by_name ?? "—"
    if (e.kind === "issued") return t("issued", { name })
    if (e.kind === "paid") {
      const amount = Number(e.meta?.amount ?? 0)
      const method = String(e.meta?.method ?? "")
      const known = KNOWN_METHODS.find((m) => m === method)
      return t("paid", { amount: money(amount, { whole: true }), method: known ? tm(`methodIn.${known}`) : "", name })
    }
    if (e.kind === "cancelled") {
      const known = KNOWN_METHODS.find((m) => m === String(e.meta?.method ?? ""))
      return t("cancelled", { amount: money(Number(e.meta?.amount ?? 0), { whole: true }), method: known ? tm(`methodIn.${known}`) : "", name })
    }
    return t("other", { name })
  }
}

/** What was asked on this invoice and is still open, and the last one of each kind that was refused, with the reason. Nothing changes until it is approved. */
function RequestStrips({ inv }: { inv: ApiInvoice }) {
  const t = useTranslations("billing.req")
  const money = useMoney()
  const strip = "rounded-lg px-3 py-2 text-xs"
  const last = (type: ApiInvoiceRequestType) => inv.requests.filter((r) => r.type === type).reduce<ApiInvoice["requests"][number] | null>((a, r) => (a === null || r.id > a.id ? r : a), null)
  const refused = (["discount", "cancel_receipt", "reprint"] as const).map(last).filter((r) => r?.status === "rejected")
  return (
    <>
      {inv.requests
        .filter((r) => r.status === "waiting" && r.type !== "reprint")
        .map((r) => (
          <p key={r.id} className={cn(strip, "bg-warning-soft text-warning-soft-foreground")}>
            {r.type === "discount" ? t("discountWaiting", { amount: money(r.amount), id: ltrRun(r.no) }) : t("cancelWaiting", { id: ltrRun(r.no) })}
          </p>
        ))}
      {refused.map(
        (r) =>
          r && (
            <p key={r.id} className={cn(strip, "bg-destructive-soft text-destructive-soft-foreground")}>
              <bdi>{t("live.rejected", { type: r.type, id: ltrRun(r.no), why: r.decision_note ?? "—" })}</bdi>
            </p>
          )
      )}
    </>
  )
}

function Side({ inv, onRecord, onAsk }: { inv: ApiInvoice; onRecord: () => void; onAsk: (type: ApiInvoiceRequestType) => void }) {
  const t = useTranslations("billing.invoice")
  const tr = useTranslations("billing.req")
  const locale = useLocale()
  const dates = useDates()
  const money = useMoney()
  const eventText = useEventText()
  const tt = inv.totals
  const payer = named(inv.payer, locale)
  const events = [...inv.events].sort((a, z) => a.at.localeCompare(z.at))
  const sameDay = (iso: string) => iso.slice(0, 10) === inv.issued_at.slice(0, 10)
  const collect = holdsPermission("billing.payments.create") && (inv.status === "unpaid" || inv.status === "part") && tt.balance > 0
  const cls = ltrRun(inv.class ?? "—")
  const claim = inv.claim
  const discount = inv.credits.reduce((n, c) => n + c.discount, 0)
  // Treasury with its Requests tab decides them; without it the three buttons stay off and say so (D120). With it, only who may ask sees them.
  const decided = isTabEnabled("treasury", "requests")
  const asks = decided && inv.request_limits !== null
  const askButtons = !decided || holdsPermission("billing.payments.create")
  const waits = (type: ApiInvoiceRequestType, payment?: number) => inv.requests.some((r) => r.type === type && r.status === "waiting" && (payment === undefined || r.payment_id === payment))
  const paid = inv.payments.filter((p) => !p.cancelled)
  const free: Record<ApiInvoiceRequestType, boolean> = {
    discount: !waits("discount") && tt.balance > 0,
    reprint: paid.length > 0,
    cancel_receipt: paid.some((p) => !waits("cancel_receipt", p.id)),
  }

  return (
    <div className="flex flex-col gap-4">
      <Card
        flow="bl-inv-pay"
        title={t("pay.title")}
        description={
          inv.payer.key === "cash"
            ? t("pay.cash")
            : inv.copay.cap != null
              ? t("pay.copayCapped", { pct: pctRun(inv.copay.pct), cap: money(inv.copay.cap, { whole: true }), insurer: payer, cls })
              : t("pay.copay", { pct: pctRun(inv.copay.pct), insurer: payer, cls })
        }
      >
        <div data-flow="bl-inv-paid" className="flex flex-col">
          <SumRow label={inv.payer.account ? payer : t("pay.patientPays")} value={money((inv.payer.account ? tt.net.total : tt.net.patient) + discount)} />
          {discount > 0 && <SumRow label={tr("discountRow")} value={money(-discount)} tone="success" />}
          <SumRow label={t("pay.paid")} value={money(tt.paid)} tone="success" />
          {tt.refunded > 0 && <SumRow label={t("pay.refunded")} value={money(tt.refunded)} />}
          <SumRow label={t("pay.balance")} value={money(tt.balance)} tone={tt.balance > 0 ? "destructive" : undefined} last />
        </div>
        {collect && (
          <Button data-flow="bl-inv-record" className="w-full" onClick={onRecord}>
            <Icon name="wallet-money" size={24} />
            {t("record")}
          </Button>
        )}
        <RequestStrips inv={inv} />
        <div className="flex flex-col gap-3">
          {askButtons && (
            [
              ["discount", "receipt-discount", tr("askDiscount")],
              ["reprint", "printer", tr("reprintReceipt")],
              ["cancel_receipt", "receipt-minus", tr("cancelPayment")],
            ] as const
          ).map(([type, icon, label]) => {
            const button = (
              <Button key={type} variant="outline" className="w-full" disabled={!asks || !free[type]} onClick={() => onAsk(type)}>
                <Icon name={icon} size={18} />
                {label}
              </Button>
            )
            return asks ? (
              button
            ) : (
              <Unavailable key={type} reason="notAvailable">
                {button}
              </Unavailable>
            )
          })}
          {readsInvoices() && inv.patient.id !== null && (
            <Button variant="outline" className="w-full" asChild>
              <Link href={`/billing/invoices/statement?${new URLSearchParams({ id: String(inv.patient.id) })}`}>
                <Icon name="receipt-text" size={18} />
                {tr("statement")}
              </Link>
            </Button>
          )}
        </div>
      </Card>

      {claim && (
        <Card
          title={t("claim.title")}
          description={claim.sent_at ? t("claim.sent", { insurer: payer }) : t("claim.notSent", { insurer: payer })}
        >
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <Latin className="text-sm text-foreground">{claim.no}</Latin>
              <span className="text-xs text-muted-foreground tabular-nums">
                {claim.sent_at ? t("claim.line", { amount: money(claim.amount), date: dates.dayMonth(claim.sent_at), time: timeOf(claim.sent_at) }) : money(claim.amount)}
              </span>
            </div>
            {claim.status && <ClaimStatusBadge status={claim.status} />}
          </div>
          {isTabEnabled("billing", "claims") && holdsPermission("billing.claims.view") && (
            <Button variant="outline" size="sm" className="w-full" asChild>
              <Link href={claimsHref({ q: claim.no })}>{t("claim.open")}</Link>
            </Button>
          )}
        </Card>
      )}

      {events.length > 0 && (
        <Card title={t("history.title")} flow="bl-inv-history">
          <ol className="flex flex-col gap-4">
            {events.map((e) => (
              <li key={e.id} className="flex gap-2.5 text-xs">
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

function MobileBar({ inv }: { inv: ApiInvoice }) {
  const t = useTranslations("billing.invoice")
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={readsInvoices() ? INVOICES_HREF : CLAIMS_HREF} aria-label={readsInvoices() ? t("back") : t("live.backToClaims")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      <ActionMenu
        title={inv.no}
        trigger={
          <Button variant="ghost" size="icon" aria-label={t("more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[[{ key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() }]]}
      />
    </div>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return <PageContainer>{children}</PageContainer>
}

/**
 * Invoice page on the real API (`/billing/invoices/invoice?no=INV-2611-0241`): the paper beside the side column. Send to patient
 * waits for an outside service and Credit note for its own story; both stay on screen, switched off and labelled.
 */
export function InvoicePageLive() {
  const t = useTranslations("billing.invoice")
  const tl = useTranslations("billing.invoice.live")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const locale = useLocale()
  const no = useSearchParams().get("no") ?? ""
  const { data, retry, refresh, set } = useInvoiceData(no)
  const [paying, setPaying] = React.useState(false)
  const [crediting, setCrediting] = React.useState(false)
  const [asking, setAsking] = React.useState<ApiInvoiceRequestType | null>(null)
  const [printing, setPrinting] = React.useState<{ paymentId: number; copy: number; mark: boolean } | null>(null)

  if (data.state === "loading") {
    return (
      <Shell>
        <LoadingState title={tl("loading")} className="py-16" />
      </Shell>
    )
  }
  if (data.state !== "ready") {
    const missing = data.state === "missing"
    return (
      <Shell>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="receipt-2"
            title={missing ? t("notFound") : tl("errorTitle")}
            description={missing ? t("notFoundText") : tl("errorText")}
            className="py-16"
            actions={
              <>
                {!missing && <Button onClick={retry}>{tl("retry")}</Button>}
                <Button variant="outline" asChild>
                  <Link href={readsInvoices() ? INVOICES_HREF : CLAIMS_HREF}>
                    <Icon name="arrow-left" size={16} />
                    {readsInvoices() ? t("backToList") : tl("backToClaims")}
                  </Link>
                </Button>
              </>
            }
          />
        </div>
      </Shell>
    )
  }

  const inv = data.inv
  const collect = holdsPermission("billing.payments.create") && (inv.status === "unpaid" || inv.status === "part") && inv.totals.balance > 0
  // Credit note: for the roles that hold billing.creditnotes.create, while some line is not credited yet.
  const credit = holdsPermission("billing.creditnotes.create") && creditedPositions(inv).size < inv.lines.length
  const limits = inv.request_limits
  const ask = { inv, onOpenChange: (open: boolean) => !open && setAsking(null), onAsked: (asked: { invoice: ApiInvoice }) => set(asked.invoice), onStale: refresh }
  return (
    <>
      <PageTitle
        title={t("title", { no: inv.no, name: named(inv.patient, locale) })}
        crumbs={
          readsInvoices()
            ? [
                { label: tn("billing"), href: "/billing" },
                { label: tt("invoices"), href: INVOICES_HREF },
              ]
            : [{ label: tt("claims"), href: CLAIMS_HREF }]
        }
        back={readsInvoices() ? INVOICES_HREF : CLAIMS_HREF}
      />
      <MobileBar inv={inv} />
      <PageContainer className="@container/ip">
        <PageHeader
          actions={
            <>
              {credit && (
                <Button variant="outline" className="max-md:hidden" onClick={() => setCrediting(true)}>
                  <Icon name="receipt-minus" size={24} />
                  {t("creditNote")}
                </Button>
              )}
              <Unavailable reason="thirdParty">
                <Button data-flow="bl-inv-send" variant="outline" disabled>
                  <Icon name="send-2" size={24} />
                  {t("send")}
                </Button>
              </Unavailable>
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
          <Paper inv={inv} />
          <Side inv={inv} onRecord={() => setPaying(true)} onAsk={setAsking} />
        </div>
      </PageContainer>
      {paying && <RecordPaymentLive inv={inv} onOpenChange={setPaying} onSaved={set} />}
      {asking === "discount" && limits && <AskDiscountLive {...ask} limit={limits.discount} />}
      {asking === "reprint" && limits && <ReprintLive {...ask} limit={limits.reprint} onPrint={setPrinting} />}
      {asking === "cancel_receipt" && limits && <CancelPaymentLive {...ask} limit={limits.cancel_receipt} />}
      {printing && <CopyReceipt inv={inv} {...printing} onDone={() => setPrinting(null)} />}
      {crediting && <CreditNoteDialogLive inv={inv} onOpenChange={setCrediting} onStale={retry} />}
    </>
  )
}
