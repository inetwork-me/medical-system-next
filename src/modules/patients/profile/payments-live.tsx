"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import {
  ApiError,
  getBillingStatement,
  getPatientReceipt,
  recordBillingPayment,
  recordBillingStatementExport,
  type ApiPatientCollect,
  type ApiPatientInvoiceRow,
  type ApiPatientReceipt,
  type ApiPayMethod,
  type ApiStatement,
} from "@/lib/api"
import { cn } from "@/lib/utils"
import { formatDate, useDates } from "@/i18n/dates"
import { holdsPermission } from "@/lib/permissions"
import { bareMrn } from "@/lib/mrn"
import { Unavailable } from "@/components/auth/parts"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { RadioGroup } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { KV, printArea, useSar, usePdfDownload } from "../payments/overlays"
import { pickName } from "./file-source"
import { useFile } from "./live"
import { usePatientPayments } from "./payments-source"
import { PCard } from "./side"
import { INVOICE_TONE, Sar, Table, TRow } from "./tabs"

/**
 * Patients > Patient file > Payments on the real session (PAT-06). The same screen as the sample tab: four tiles, the due banner
 * with Collect, the invoice table, and the Collect, Payment received, Receipt and Statement dialogs. One request fills the tiles and
 * the page of invoices (GET /api/patients/{id}/billing); a payment is the Billing route and refreshes the tab. What waits for an
 * outside service stays on the screen, switched off and labelled (D49): the receipt SMS. The receipt number is the
 * server's (TRY-03). The screen has no pager: it shows the newest 500 invoices (D164).
 */

const PCOLS = "grid-cols-[7.5rem_minmax(0,1fr)_5.25rem_6rem_5.5rem_2rem]"
const METHODS = ["mada", "cash", "card"] as const satisfies readonly ApiPayMethod[]

type Received = { method: ApiPayMethod; amount: number; balance: number; invoiceNo: string; receiptNo: string }

export function LivePaymentsTab() {
  const file = useFile()
  const t = useTranslations("patients.page")
  const tl = useTranslations("patients.page.payments.live")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const dates = useDates()
  const [page] = React.useState(1)
  const [dialog, setDialog] = React.useState<null | "collect" | "statement">(null)
  const [receiptOf, setReceiptOf] = React.useState<string | null>(null)
  const [received, setReceived] = React.useState<Received | null>(null)
  const [collecting, setCollecting] = React.useState<ApiPatientCollect | null>(null)
  const id = String(file.id)
  const allowed = holdsPermission("billing.invoices.view")
  const pay = usePatientPayments(allowed ? id : "", page)

  if (!allowed || pay.status === "denied") {
    return (
      <PCard className="@min-[45rem]/tab:p-6" title={t("payments.invoices")}>
        <p className="rounded-lg bg-muted p-4 text-center text-sm text-muted-foreground">{tl("noAccess")}</p>
      </PCard>
    )
  }
  if (pay.status === "loading") {
    return (
      <div role="status" aria-busy="true" aria-label={tl("loading")} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 @min-[45rem]/tab:grid-cols-4 @min-[45rem]/tab:gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    )
  }
  if (pay.status === "error" || !pay.data) {
    return (
      <PCard className="@min-[45rem]/tab:p-6" title={t("payments.invoices")}>
        <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
          <p className="text-sm text-muted-foreground">{tl("loadFailed")}</p>
          <Button variant="outline" size="sm" onClick={pay.reload}>
            {tryAgain}
          </Button>
        </div>
      </PCard>
    )
  }

  const { tiles, collect, rows, since } = pay.data.data
  const { total, can_collect: canCollect } = pay.data.meta
  const tileList: [string, number, boolean?][] = [
    [t("payments.billed"), tiles.billed],
    [t("payments.covered"), tiles.covered],
    [t("payments.paid"), tiles.paid],
    [t("payments.due"), tiles.due, true],
  ]
  const service = (r: ApiPatientInvoiceRow) => (r.service_en || r.service_ar ? pickName(locale, r.service_en ?? "", r.service_ar ?? "") : "—")
  const method = (m: ApiPayMethod | null) => (m ? <MethodName method={m} /> : "—")

  return (
    <>
      <div className="grid grid-cols-2 gap-3 @min-[45rem]/tab:grid-cols-4 @min-[45rem]/tab:gap-4">
        {tileList.map(([label, v, warn]) => (
          <div key={label} className="flex flex-col gap-1 rounded-xl border bg-card p-4">
            <span className="text-xs text-muted-foreground">{label}</span>
            <Sar amount={v} className={cn("text-xl font-semibold", warn && v > 0 && "text-warning-soft-foreground")} />
          </div>
        ))}
      </div>
      {collect && tiles.due > 0 && (
        <div className="flex items-center gap-3 rounded-xl bg-warning-soft p-3.5 text-warning-soft-foreground">
          <Icon name="wallet-money" size={20} className="shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-sm font-medium">{t("payments.dueTitle", { amount: tiles.due, date: dates.dayMonth(collect.issued_at) })}</p>
            <p className="text-xs tabular-nums">{t("payments.dueText", { covered: collect.insurance, invoice: collect.no })}</p>
          </div>
          {canCollect && (
            <Button
              size="sm"
              onClick={() => {
                setCollecting(collect)
                setDialog("collect")
              }}
            >
              {t("payments.collect")}
            </Button>
          )}
        </div>
      )}
      <PCard
        className="@min-[45rem]/tab:p-6"
        title={t("payments.invoices")}
        description={since ? t("payments.invoicesCount", { count: total, date: dates.monthYear(since) }) : t("payments.invoicesCount", { count: 0, date: "" })}
        action={
          <Button variant="outline" size="sm" onClick={() => setDialog("statement")}>
            <Icon name="printer" size={16} />
            {t("payments.statement")}
          </Button>
        }
      >
        {rows.length === 0 ? (
          <EmptyState icon="receipt-2" title={t("payments.invoicesCount", { count: 0, date: "" })} />
        ) : (
          <>
            <Table
              cols={PCOLS}
              head={[
                t("payments.dateInvoice"),
                t("payments.service"),
                t("payments.insurance"),
                t("payments.share"),
                t("payments.status"),
                <span key="a" className="sr-only">
                  {t("payments.receipt")}
                </span>,
              ]}
            >
              {rows.map((inv) => (
                <TRow key={inv.no} cols={PCOLS}>
                  <div className="flex flex-col tabular-nums">
                    <span>{dates.short(inv.issued_at)}</span>
                    <bdi dir="ltr" className="text-xs text-muted-foreground rtl:text-right">
                      {inv.no}
                    </bdi>
                  </div>
                  <div className="flex flex-col">
                    <span className="truncate">{service(inv)}</span>
                    <span className="truncate text-xs text-muted-foreground">{method(inv.method)}</span>
                  </div>
                  <Sar amount={inv.insurance} />
                  <Sar amount={inv.share} className="font-medium" />
                  <StatusBadge tone={INVOICE_TONE[inv.status]}>{t(`status.${inv.status}`)}</StatusBadge>
                  <Button variant="ghost" size="icon-sm" aria-label={t("payments.receipt")} onClick={() => setReceiptOf(inv.no)} disabled={inv.status === "void"}>
                    <Icon name="receipt-2" size={16} />
                  </Button>
                </TRow>
              ))}
            </Table>
            <ul className="@min-[45rem]/tab:hidden">
              {rows.map((inv) => (
                <li key={inv.no} className="border-b last:border-0">
                  <button
                    type="button"
                    disabled={inv.status === "void"}
                    onClick={() => setReceiptOf(inv.no)}
                    className="flex w-full cursor-pointer items-start gap-3 py-3 text-start disabled:cursor-default"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium">{service(inv)}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {dates.short(inv.issued_at)} · {method(inv.method)}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">{t("payments.insuranceLine", { invoice: inv.no, amount: inv.insurance })}</span>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <Sar amount={inv.share} className="text-sm font-medium" />
                      <StatusBadge tone={INVOICE_TONE[inv.status]}>{t(`status.${inv.status}`)}</StatusBadge>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </PCard>
      {collecting && (
        <CollectLive
          mobile={file.mobile}
          invoice={collecting}
          open={dialog === "collect"}
          onOpenChange={(o) => setDialog(o ? "collect" : null)}
          onPaid={(r) => {
            setDialog(null)
            setReceived(r)
            pay.reload()
          }}
        />
      )}
      <ReceivedDialog received={received} onClose={() => setReceived(null)} onPrint={(no) => setReceiptOf(no)} />
      {dialog === "statement" && <StatementLive patientId={file.id} open onOpenChange={(o) => !o && setDialog(null)} />}
      {receiptOf && <ReceiptLive patientId={id} invoiceNo={receiptOf} onClose={() => setReceiptOf(null)} />}
    </>
  )
}

function MethodName({ method }: { method: ApiPayMethod }) {
  return <>{useTranslations("billing.method")(method)}</>
}

/* ================================================================== collect */

function CollectLive({
  mobile,
  invoice,
  open,
  onOpenChange,
  onPaid,
}: {
  mobile: string | null
  invoice: ApiPatientCollect
  open: boolean
  onOpenChange: (o: boolean) => void
  onPaid: (r: Received) => void
}) {
  const t = useTranslations("patients.pay")
  const tl = useTranslations("patients.page.payments.live")
  const tr = useTranslations("treasury.pay")
  const cancel = useTranslations("common.actions")("cancel")
  const dates = useDates()
  const sar = useSar()
  const due = invoice.due
  const [amount, setAmount] = React.useState(due.toFixed(2))
  const [method, setMethod] = React.useState<(typeof METHODS)[number]>("mada")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [server, setServer] = React.useState<"more" | "closed" | "noShift" | "failed" | null>(null)

  const value = Number(amount.replace(/,/g, ""))
  const problem = !amount.trim() || !value ? t("collect.errorEmpty") : value > due + 0.001 ? t("collect.errorMore", { due }) : null

  const reset = (o: boolean) => {
    onOpenChange(o)
    if (!o) {
      setAmount(due.toFixed(2))
      setTried(false)
      setServer(null)
    }
  }
  const confirm = async () => {
    setTried(true)
    setServer(null)
    if (problem) return
    setSaving(true)
    try {
      const paid = Math.round(value * 100) / 100
      const res = await recordBillingPayment(invoice.id, { amount: paid, method, sms_receipt: false })
      onPaid({ method, amount: paid, balance: res.data.totals.balance, invoiceNo: invoice.no, receiptNo: res.data.payments.reduce((a, b) => (b.id > a.id ? b : a)).receipt_no })
      setTried(false)
    } catch (e) {
      setServer(e instanceof ApiError && e.code === "invoice_closed" ? "closed" : e instanceof ApiError && e.code === "no_open_shift" ? "noShift" : e instanceof ApiError && e.status === 422 ? "more" : "failed")
    } finally {
      setSaving(false)
    }
  }
  const serverText = server === "closed" ? tl("closed") : server === "noShift" ? tr("noShift") : server === "more" ? t("collect.errorMore", { due }) : server === "failed" ? tl("payFailed") : null

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={reset}
      icon="wallet-money"
      width="sm:max-w-125"
      title={t("collect.title")}
      description={t("collect.text", { invoice: invoice.no, date: dates.dayMonth(invoice.issued_at) })}
      secondary={
        <Button variant="outline" onClick={() => reset(false)} disabled={saving}>
          {cancel}
        </Button>
      }
      primary={
        <Button onClick={() => void confirm()} loading={saving}>
          {!saving && <Icon name="tick-circle" size={20} />}
          {t("collect.confirm", { amount: Number.isFinite(value) && value > 0 ? new Intl.NumberFormat("en-US").format(value) : "0" })}
        </Button>
      }
    >
      <KV rows={[[t("collect.total"), sar(invoice.total, false)], [t("collect.covered"), sar(invoice.insurance, false)], [t("collect.due"), sar(due, false)]]} />
      <Field label={t("collect.amount")} required error={server && server !== "failed" ? (serverText ?? undefined) : tried && problem ? problem : undefined}>
        <Input dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))} onBlur={() => setTried(true)} />
      </Field>
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{t("collect.method")}</p>
        <RadioGroup value={method} onValueChange={(v) => setMethod(v as (typeof METHODS)[number])} className="gap-2" aria-label={t("collect.method")}>
          {METHODS.map((m) => (
            <RadioOption key={m} value={m} title={t(`collect.${m}`)} description={m === "mada" ? t("collect.madaHint") : undefined} />
          ))}
        </RadioGroup>
      </div>
      {mobile && (
        <Unavailable reason="thirdParty" align="start">
          <label className="flex cursor-not-allowed items-center gap-2 text-sm opacity-60">
            <Checkbox checked={false} disabled />
            {t("collect.sms")}
          </label>
        </Unavailable>
      )}
      {server === "failed" && (
        <p role="alert" className="text-sm text-destructive">
          {serverText}
        </p>
      )}
    </ResponsiveDialog>
  )
}

function ReceivedDialog({ received, onClose, onPrint }: { received: Received | null; onClose: () => void; onPrint: (invoiceNo: string) => void }) {
  const t = useTranslations("patients.pay")
  const sar = useSar()
  return (
    <ResponsiveDialog
      open={!!received}
      onOpenChange={(o) => !o && onClose()}
      icon="tick-circle"
      tone="success"
      width="sm:max-w-110"
      title={t("received.title")}
      description={t("received.textNoSms")}
      secondary={
        <Button variant="outline" onClick={() => received && onPrint(received.invoiceNo)}>
          <Icon name="printer" size={20} />
          {t("received.print")}
        </Button>
      }
      primary={<Button onClick={onClose}>{t("received.done")}</Button>}
    >
      {received && (
        <KV
          rows={[
            [t("received.receipt"), <bdi key="n" dir="ltr">{received.receiptNo}</bdi>],
            [t("received.method"), <MethodName key="m" method={received.method} />],
            [t("received.amount"), sar(received.amount)],
            [t("received.balance"), sar(received.balance, false)],
          ]}
        />
      )}
    </ResponsiveDialog>
  )
}

/* ================================================================== receipt */

type Loaded<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "error" }

function useLoaded<T>(load: (signal: AbortSignal) => Promise<T>, deps: React.DependencyList) {
  const [tick, setTick] = React.useState(0)
  const [got, setGot] = React.useState<{ key: string; value: Loaded<T> } | null>(null)
  const key = `${tick}|${deps.join("|")}`
  const loadRef = React.useRef(load)
  React.useEffect(() => {
    loadRef.current = load
  })
  React.useEffect(() => {
    const ctl = new AbortController()
    loadRef.current(ctl.signal).then(
      (data) => setGot({ key, value: { state: "ready", data } }),
      () => {
        if (!ctl.signal.aborted) setGot({ key, value: { state: "error" } })
      },
    )
    return () => ctl.abort()
  }, [key])
  const value: Loaded<T> = got?.key === key ? got.value : { state: "loading" }
  return { value, retry: () => setTick((n) => n + 1) }
}

/** Overlay · Receipt of one invoice from the server: clinic header, patient, service, doctor, subtotal, insurance, VAT, paid, due. */
export function ReceiptLive({ patientId, invoiceNo, onClose }: { patientId: string; invoiceNo: string; onClose: () => void }) {
  const t = useTranslations("patients.pay")
  const tl = useTranslations("patients.page.payments.live")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const tm = useTranslations("billing.method")
  const locale = useLocale()
  const sar = useSar()
  const pdf = usePdfDownload()
  const { value, retry } = useLoaded<ApiPatientReceipt>(async (signal) => (await getPatientReceipt(patientId, invoiceNo, signal)).data, [patientId, invoiceNo])
  const r = value.state === "ready" ? value.data : null

  const name = (en: string | null, ar: string | null) => pickName(locale, en ?? "", ar ?? "")
  const rows: [string, React.ReactNode][] = r
    ? [
        [
          t("receipt.patient"),
          <span key="p">
            {name(r.patient.name_en, r.patient.name_ar)} · <bdi dir="ltr">{r.patient.mrn}</bdi>
          </span>,
        ],
        [t("receipt.service"), name(r.service_en, r.service_ar) || "—"],
        ...(r.doctor_en || r.doctor_ar ? ([[t("receipt.doctor"), name(r.doctor_en, r.doctor_ar)]] as [string, React.ReactNode][]) : []),
        [t("receipt.subtotal"), sar(r.subtotal)],
        ...(r.insurance ? ([[t("receipt.insurance"), `−${sar(r.insurance)}`]] as [string, React.ReactNode][]) : []),
        [tl("vat"), sar(r.vat)],
        [t("receipt.paid"), sar(r.paid)],
        ...(r.due > 0 ? ([[t("receipt.due"), sar(r.due)]] as [string, React.ReactNode][]) : []),
      ]
    : []
  const clinic = r ? name(r.center.name_en, r.center.name_ar) : ""
  const city = r ? name(r.center.city_en, r.center.city_ar) : ""
  const vatLine = r ? tl("vatLine", { vat: r.center.vat_no, city }) : ""
  const text = r
    ? t("receipt.text", {
        status: r.status === "paid" ? t("receipt.paidOn") : t("receipt.issuedOn"),
        date: formatDate(r.at, locale, { withSecond: true }),
        method: r.method ? tm(r.method) : "—",
      })
    : undefined
  const title = t("receipt.title", { no: invoiceNo })

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      icon="receipt-2"
      width="sm:max-w-140"
      title={title}
      description={text}
      secondary={
        <Button
          variant="outline"
          loading={pdf.busy}
          disabled={!r}
          onClick={() =>
            r &&
            pdf.run(`receipt-${invoiceNo}.pdf`, [
              { kind: "brand", title: clinic, subtitle: vatLine },
              { kind: "title", text: title },
              { kind: "meta", text: text ?? "" },
              { kind: "kv", rows: rows.map(([k, v], i) => [k, i === 0 ? `${name(r.patient.name_en, r.patient.name_ar)} · ${r.patient.mrn}` : String(v)]) },
              { kind: "note", text: t("receipt.thanks") },
            ])
          }
        >
          {!pdf.busy && <Icon name="document-download" size={20} />}
          {t("receipt.pdf")}
        </Button>
      }
      primary={
        <Button onClick={printArea} disabled={!r}>
          <Icon name="printer" size={20} />
          {t("receipt.print")}
        </Button>
      }
    >
      {value.state === "loading" && (
        <div role="status" aria-busy="true" aria-label={tl("loading")} className="flex flex-col gap-2">
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-40 w-full rounded-lg" />
        </div>
      )}
      {value.state === "error" && (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
          <p className="text-sm text-muted-foreground">{tl("receiptFailed")}</p>
          <Button variant="outline" size="sm" onClick={retry}>
            {tryAgain}
          </Button>
        </div>
      )}
      {r && (
        <div data-print-area className="flex flex-col gap-3 rounded-lg border bg-background p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Icon name="hospital" size={18} />
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="text-sm font-medium">{clinic}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{vatLine}</span>
            </div>
          </div>
          <KV rows={rows} className="bg-card" />
          <p className="text-center text-xs text-muted-foreground">{t("receipt.thanks")}</p>
        </div>
      )}
    </ResponsiveDialog>
  )
}

/* ================================================================== statement */

type StatementLine = { date: string; item: string; amount: number }

/** Overlay · Account statement (print preview) from the Billing statement route: A4 page, PDF and Print. */
function StatementLive({ patientId, open, onOpenChange }: { patientId: number; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("patients.pay")
  const tl = useTranslations("patients.page.payments.live")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const dates = useDates()
  const pdf = usePdfDownload()
  const n = (v: number) => new Intl.NumberFormat("en-US").format(v)
  const { value, retry } = useLoaded<ApiStatement | null>(
    async (signal) => {
      try {
        return (await getBillingStatement(patientId, signal)).data
      } catch (e) {
        // A patient with no invoice in this branch has no statement yet: it prints as an empty account.
        if (e instanceof ApiError && e.status === 404) return null
        throw e
      }
    },
    [patientId],
  )
  const s = value.state === "ready" ? value.data : null

  const what = (r: ApiStatement["rows"][number]) =>
    r.what === "invoice" ? pickName(locale, r.service_en ?? "", r.service_ar ?? "") || r.invoice_no : r.what === "payment" ? tl("linePayment") : r.what === "refund" ? tl("lineRefund") : tl("lineInsurance")
  const lines: StatementLine[] = s
    ? [
        ...(s.meta.capped ? [{ date: "", item: tl("lineEarlier"), amount: s.meta.earlier_balance }] : []),
        ...s.rows.map((r) => ({ date: dates.short(r.at), item: what(r), amount: r.charged > 0 ? r.charged : -r.credited })),
      ]
    : []
  const balance = s?.kpis.balance.total ?? 0
  const amountText = (v: number) => (v < 0 ? `−${n(-v)}` : n(v))
  const patientName = s ? pickName(locale, s.patient.name_en, s.patient.name_ar) : ""
  const meta = s ? t("statement.meta", { name: patientName, mrn: bareMrn(s.patient.mrn), from: s.since ? dates.short(s.since) : "—", to: dates.short(new Date()) }) : ""
  const loaded = value.state === "ready"

  const download = () => {
    if (!s) return
    void recordBillingStatementExport(s.patient.id).catch(() => undefined)
    void pdf.run(`statement-${s.patient.mrn}.pdf`, [
      { kind: "brand", title: pickName(locale, s.center.name_en, s.center.name_ar), subtitle: tl("vatLine", { vat: s.center.vat_no, city: pickName(locale, s.center.city_en ?? "", s.center.city_ar ?? "") }) },
      { kind: "title", text: t("statement.heading") },
      { kind: "meta", text: meta },
      {
        kind: "table",
        head: [t("statement.date"), t("statement.item"), t("statement.amount")],
        weights: [1.2, 3, 1.2],
        endAlign: [2],
        rows: [...lines.map((l) => [l.date, l.item, amountText(l.amount)]), ["", t("statement.balance"), n(balance)]],
      },
    ])
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="printer"
      width="sm:max-w-180"
      title={t("statement.title")}
      description={t("statement.text")}
      secondary={
        <Button variant="outline" loading={pdf.busy} disabled={!s} onClick={download}>
          {!pdf.busy && <Icon name="document-download" size={20} />}
          {t("statement.pdf")}
        </Button>
      }
      primary={
        <Button onClick={printArea} disabled={!loaded}>
          <Icon name="printer" size={20} />
          {t("statement.print")}
        </Button>
      }
    >
      {value.state === "loading" && (
        <div role="status" aria-busy="true" aria-label={tl("loading")} className="flex flex-col gap-2">
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
      )}
      {value.state === "error" && (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
          <p className="text-sm text-muted-foreground">{tl("statementFailed")}</p>
          <Button variant="outline" size="sm" onClick={retry}>
            {tryAgain}
          </Button>
        </div>
      )}
      {loaded && !s && <p className="rounded-lg bg-muted p-4 text-center text-sm text-muted-foreground">{tl("statementEmpty")}</p>}
      {s && (
        <div className="flex justify-center rounded-lg bg-muted p-3 md:p-5">
          <div data-print-area className="flex w-full max-w-149 flex-col gap-3.5 bg-card p-5 shadow-md md:p-7">
            <h3 className="text-xl font-semibold">{t("statement.heading")}</h3>
            <p className="text-xs text-muted-foreground tabular-nums">{meta}</p>
            <table className="w-full overflow-hidden rounded-md border text-xs">
              <thead className="bg-muted">
                <tr className="text-start">
                  <th className="w-px px-2.5 py-2 text-start font-medium whitespace-nowrap md:w-30">{t("statement.date")}</th>
                  <th className="px-2.5 py-2 text-start font-medium">{t("statement.item")}</th>
                  <th className="px-2.5 py-2 text-end font-medium">{t("statement.amount")}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i} className="border-t">
                    <td className="px-2.5 py-2 whitespace-nowrap tabular-nums">{l.date}</td>
                    <td className="px-2.5 py-2">{l.item}</td>
                    <td className="px-2.5 py-2 text-end whitespace-nowrap tabular-nums">
                      <bdi dir="ltr">{amountText(l.amount)}</bdi>
                    </td>
                  </tr>
                ))}
                <tr className="border-t bg-muted font-medium">
                  <td className="px-2.5 py-2" />
                  <td className="px-2.5 py-2">{t("statement.balance")}</td>
                  <td className="px-2.5 py-2 text-end whitespace-nowrap tabular-nums">{n(balance)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </ResponsiveDialog>
  )
}
