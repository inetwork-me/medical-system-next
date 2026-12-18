"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { showSecond } from "@/lib/calendar"
import { useDates } from "@/i18n/dates"
import { Link } from "@/i18n/navigation"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useRequests } from "@/modules/treasury/checks-store"
import { BILL_TODAY, CENTER, PATIENTS, STATEMENT_HISTORY, insurerOf, receiptNo, type PatientKey, type StatementEntry } from "./data"
import { INVOICES_HREF, invoiceHref } from "./href"
import { formatMoney, round2, useMoney } from "./money"
import { Latin, ltrRun } from "./parts"
import { totals } from "./rules"
import { useClaims, useInvoices } from "./store"
import { useBillText } from "./text"

export const statementHref = (patient: string) => `/billing/invoices/statement?${new URLSearchParams({ id: patient })}`

type Kind = StatementEntry["kind"]
export type Row = { key: string; at: string; doc: string; link?: string; kind: Kind; what: string; charged?: number; credited?: number; balance: number; detail: string; hint?: string; noDoc?: boolean; cancelled?: boolean }
export type Filter = "all" | "invoices" | "payments" | "insurer"
export const KIND_TONE: Record<Kind, StatusTone> = { invoice: "neutral", insurer: "info", payment: "success" }

/** What the statement screen draws: the mock page and the API page each build one. `onSms` is the sample build's send; the API page leaves it out and the button stays off. */
export type StatementModel = {
  name: string
  mrn: string
  hasMobile: boolean
  since?: string
  /** The real current date (ISO) on the API page; the sample page keeps its design date. */
  today?: string
  rows: Row[]
  /** Entries on the account when the server sent only the latest ones. */
  totalRows?: number
  billed: number
  invoices: number
  paid: number
  payments: number
  methods: string[]
  insurer: number
  insurerName?: string
  cover?: string
  balance: number
  openCount: number
  firstOpenNo?: string
  onSms?: () => void
  onPdf: () => Promise<void>
}

/**
 * The patient's account in date order: each invoice (charged), the insurer's share and the patient's payments (credited),
 * with the running balance. Earlier, settled documents come from the statement history; this month's from Billing's
 * invoices, claims and the requests decided in Treasury (an approved discount credits, a cancelled payment stays listed
 * with nothing credited). The last running balance is the patient's balance on the open invoice.
 */
function useStatement(key: PatientKey) {
  const t = useTranslations("billing.statement")
  const tz = useTranslations("billing.status.zatca")
  const tc = useTranslations("billing.status.claim")
  const tm = useTranslations("billing.method")
  const { b, visitOf, insurerShort } = useBillText()
  const dates = useDates2()
  // The drawn and this session's invoices (the generated rest-of-month rows that pad the Invoices list aren't real visits).
  const invoices = useInvoices()
    .filter((x) => x.patient === key)
    .sort((a, z) => a.issuedAt.localeCompare(z.issuedAt))
  const claims = useClaims()
  const requests = useRequests()
  const hist = STATEMENT_HISTORY[key]
  const rows: Omit<Row, "balance">[] = (hist?.entries ?? []).map((e) => ({ key: e.doc, at: e.at, doc: e.doc, kind: e.kind, what: b(e.what), charged: e.charged, credited: e.credited, detail: b(e.detail) }))
  for (const inv of invoices) {
    const tt = totals(inv)
    const v = visitOf(inv)
    rows.push({ key: inv.no, at: inv.issuedAt, doc: inv.no, link: invoiceHref(inv.no), kind: "invoice", what: `${v.service} · ${v.doctor}`, charged: tt.net.total, detail: tz(inv.zatca.status) })
    if (inv.payer !== "cash" && tt.net.insurer > 0) {
      const claim = claims.find((c) => c.invoiceNo === inv.no)
      rows.push({
        key: `${inv.no}-ins`,
        at: inv.issuedAt,
        doc: claim?.no ?? inv.claimNo ?? "—",
        kind: "insurer",
        what: t("insurerShare", { insurer: insurerShort(inv.payer), pct: ltrRun(`${100 - inv.copay.pct}%`) }),
        credited: tt.net.insurer,
        detail: claim?.paidAt ? t("paidOn", { date: dates(claim.paidAt) }) : claim ? tc(claim.status) : t("notClaimed"),
      })
    }
    const discounts = requests.filter((r) => r.type === "discount" && r.target === inv.no && r.status === "approved")
    for (const d of discounts)
      rows.push({ key: d.id, at: inv.issuedAt, doc: d.id, kind: "payment", what: t("discount"), credited: Math.abs(d.amount ?? 0), detail: t("approvedBy") })
    inv.payments.forEach((p, i) => {
      const rno = receiptNo(inv.no, i)
      const cancelled = requests.some((r) => r.type === "cancelReceipt" && r.target === rno && r.status === "approved")
      rows.push({
        key: rno,
        at: inv.issuedAt,
        doc: rno,
        kind: "payment",
        what: t("patientPayment"),
        credited: cancelled ? undefined : p.amount,
        detail: cancelled ? t("cancelled") : `${tm(p.method)} · ${b(p.byName)}`,
        cancelled,
      })
    })
    if (tt.refunded > 0) rows.push({ key: `${inv.no}-ref`, at: inv.issuedAt, doc: (inv.credits ?? [])[0]?.cn ?? "—", kind: "payment", what: t("refund"), charged: tt.refunded, detail: t("refundSub") })
  }
  rows.sort((x, y) => x.at.slice(0, 10).localeCompare(y.at.slice(0, 10)))
  const withBalance = rows.reduce<Row[]>((out, r) => {
    const prev = out.length ? out[out.length - 1].balance : 0
    return [...out, { ...r, balance: round2(prev + (r.charged ?? 0) - (r.credited ?? 0)) }]
  }, [])
  const run = withBalance.length ? withBalance[withBalance.length - 1].balance : 0
  const billed = round2(rows.filter((r) => r.kind === "invoice").reduce((n, r) => n + (r.charged ?? 0), 0))
  const pays = rows.filter((r) => r.kind === "payment" && r.credited && r.what === t("patientPayment"))
  const paid = round2(pays.reduce((n, r) => n + (r.credited ?? 0), 0))
  const insurer = round2(rows.filter((r) => r.kind === "insurer").reduce((n, r) => n + (r.credited ?? 0), 0))
  const open = invoices.filter((x) => {
    const tt = totals(x)
    return tt.balance > 0
  })
  const insurerId = invoices.find((x) => x.payer !== "cash")?.payer
  const since = hist?.since ?? invoices[0]?.issuedAt
  return { rows: withBalance, billed, paid, payments: pays.length, insurer, balance: run, open, insurerId, since, invoices: rows.filter((r) => r.kind === "invoice").length, methods: [...new Set(pays.map((r) => r.detail.split(" · ")[0]))] }
}

/** "14 Sep 2025" / "2 Nov" in the main calendar (v13.5: "8 Jumada II"); the year only when it isn't this year. */
function useDates2(today: string = BILL_TODAY) {
  const dates = useDates()
  const thisYear = dates.year(today)
  return (iso: string) => `${dates.dayMonth(iso)}${dates.year(iso) !== thisYear ? ` ${dates.year(iso)}` : ""}`
}

/**
 * Patient statement (`/billing/invoices/statement?id=shammari`, v12.1): Back + crumbs Billing / Invoices; Send by SMS ·
 * Download PDF; KPIs billed · patient paid · insurer paid · balance; the account statement with its running balance,
 * filters All · Invoices · Payments · Insurer. Mobile: KPIs one per row, list rows without avatars.
 */
export function StatementPage() {
  const t = useTranslations("billing.statement")
  const tb = useTranslations("billing")
  const { b, ar } = useBillText()
  const fmt = useDates()
  const key = (useSearchParams().get("id") ?? "") as PatientKey
  const p = PATIENTS[key]
  const s = useStatement(key)
  if (!p) return <StatementView model={null} />
  const sms = () => toast.success(t("smsDone"), { description: t("smsDoneText", { mobile: ltrRun(p.mobile ?? "—") }) })
  const pdf = async () => {
    const name = `Statement-${p.mrn}.pdf`
    const loc = ar ? "ar" : "en"
    const blocks: PdfBlock[] = [
      { kind: "brand", title: b(CENTER.name), subtitle: tb("invoice.seller", { vat: CENTER.vatNo, cr: CENTER.cr, city: b(CENTER.city) }) },
      { kind: "title", text: `${t("title")} · ${b(p.name)} · ${p.mrn}` },
      {
        kind: "table",
        head: [t("col.date"), t("col.document"), t("col.charged"), t("col.credited"), t("col.balance"), t("col.type")],
        rows: s.rows.map((r) => [fmt.doc(r.at), `${r.doc} · ${r.what}`, r.charged ? formatMoney(r.charged, loc) : "—", r.credited ? formatMoney(r.credited, loc) : "—", formatMoney(r.balance, loc), t(`kind.${r.kind}`)]),
        weights: [1, 2.4, 1, 1, 1, 0.8],
        endAlign: [2, 3, 4],
      },
    ]
    try {
      saveBlob(await pdfDocument(blocks, { dir: ar ? "rtl" : "ltr", title: name }), name)
      toast.success(tb("pdf.done"), { description: tb("pdf.doneText") })
    } catch {
      toast.error(tb("pdf.failed"), { description: tb("pdf.failedText"), retry: () => void pdf() })
    }
  }
  const ins = s.insurerId ? insurerOf(s.insurerId) : undefined
  const firstOpen = s.open[0]
  const since = s.since
  const model: StatementModel = {
    name: b(p.name),
    mrn: p.mrn,
    hasMobile: Boolean(p.mobile),
    since,
    rows: s.rows,
    billed: s.billed,
    invoices: s.invoices,
    paid: s.paid,
    payments: s.payments,
    methods: s.methods,
    insurer: s.insurer,
    insurerName: ins ? b(ins.name) : undefined,
    cover: ins && firstOpen ? t("cover", { pct: ltrRun(`${100 - firstOpen.copay.pct}%`) }) : undefined,
    balance: s.balance,
    openCount: s.open.length,
    firstOpenNo: firstOpen?.no,
    onSms: sms,
    onPdf: pdf,
  }
  return <StatementView model={model} />
}

/** The statement screen, drawn from a model (the sample page and the API page share it). */
export function StatementView({ model }: { model: StatementModel | null }) {
  const t = useTranslations("billing.statement")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const { ar } = useBillText()
  const money = useMoney()
  const dates = useDates2(model?.today)
  const fmt = useDates()
  const ta = useTranslations("common.availability")
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const crumbs = [
    { label: tn("billing"), href: "/billing" },
    { label: tt("invoices"), href: INVOICES_HREF },
  ]
  if (!model) {
    return (
      <>
        <PageTitle title={t("title")} crumbs={crumbs} back={INVOICES_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState icon="receipt-2" title={t("notFound")} description={t("notFoundText")} className="py-16" />
          </div>
        </PageContainer>
      </>
    )
  }
  const s = model
  const query = q.trim().toLowerCase()
  const rows = s.rows.filter(
    (r) =>
      (filter === "all" || (filter === "invoices" && r.kind === "invoice") || (filter === "payments" && r.kind === "payment") || (filter === "insurer" && r.kind === "insurer")) &&
      (!query || [r.doc, r.what, r.detail].some((x) => x.toLowerCase().includes(query)))
  )
  const sinceText = s.since ? t("since", { date: ar ? fmt.monthLong(s.since) : fmt.monthYear(s.since) }) : ""
  const typeBadge = (r: Row) => <StatusBadge tone={KIND_TONE[r.kind]}>{t(`kind.${r.kind}`)}</StatusBadge>
  const amount = (n?: number) => (n ? money(n) : "—")
  const th = "h-10 px-1.5 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <>
      <PageTitle title={t("title")} crumbs={crumbs} back={INVOICES_HREF} />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={INVOICES_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("title")}</h1>
      </div>
      <PageContainer>
        <PageHeader
          actions={
            <>
              {s.onSms ? (
                <Button variant="outline" onClick={s.onSms} disabled={!s.hasMobile}>
                  <Icon name="export" size={18} />
                  {t("sms")}
                </Button>
              ) : (
                <Unavailable reason="thirdParty" align="start">
                  <Button variant="outline" disabled>
                    <Icon name="export" size={18} />
                    {t("sms")}
                  </Button>
                </Unavailable>
              )}
              <Button onClick={() => void s.onPdf()}>
                <Icon name="receipt-text" size={18} />
                {t("pdf")}
              </Button>
            </>
          }
        />
        <div className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
          <StatCard icon="wallet-money" tile="accent" label={t("kBilled")} value={money(s.billed)} delta={t("kInvoices", { n: s.invoices })} deltaTone="neutral" caption={sinceText} />
          <StatCard icon="receipt-2" tile="success" label={t("kPaid")} value={money(s.paid)} delta={t("kPayments", { n: s.payments })} deltaTone="success" caption={s.methods.join(t("and"))} />
          <StatCard icon="shield-tick" tile="accent" label={t("kInsurer")} value={money(s.insurer)} delta={s.insurerName ?? t("noInsurer")} deltaTone="info" caption={s.cover} />
          <StatCard
            icon="document-text"
            tile={s.balance > 0 ? "warning" : "success"}
            label={t("kBalance")}
            value={money(s.balance)}
            delta={t("kOpen", { n: s.openCount })}
            deltaTone={s.openCount ? "warning" : "success"}
            caption={s.firstOpenNo ? <Latin>{s.firstOpenNo}</Latin> : undefined}
          />
        </div>
        <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
          <header className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold text-foreground">
              <bdi>{t("account", { name: s.name })}</bdi>
            </h2>
            <p className="text-xs text-muted-foreground">
              <bdi>{`${s.mrn} · ${sinceText}`}</bdi>
            </p>
          </header>
          <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
            <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
            <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
              <Segmented
                size="sm"
                value={filter}
                onValueChange={setFilter}
                aria-label={t("filter")}
                className="*:h-6 max-xl:min-w-max"
                options={(["all", "invoices", "payments", "insurer"] as Filter[]).map((f) => ({ value: f, label: t(`f.${f}`) }))}
              />
            </div>
          </div>
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <>
              <div className="hidden overflow-hidden rounded-lg border xl:block">
                <table className="w-full table-fixed border-collapse text-sm">
                  <colgroup>
                    <col className="w-[120px]" />
                    <col />
                    <col className="w-[124px]" />
                    <col className="w-[124px]" />
                    <col className="w-[124px]" />
                    <col className="w-[160px]" />
                  </colgroup>
                  <thead className="bg-muted">
                    <tr>
                      <th className={th}>{t("col.date")}</th>
                      <th className={th}>{t("col.document")}</th>
                      <th className={th}>{t("col.charged")}</th>
                      <th className={th}>{t("col.credited")}</th>
                      <th className={th}>{t("col.balance")}</th>
                      <th className={th}>{t("col.type")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key} className={cn("border-t", r.cancelled && "text-muted-foreground")}>
                        <td className={cn(td, "whitespace-nowrap text-muted-foreground")}>
                          {/* A statement is a document: the other calendar sits under the main date when Settings says so (v13.5). */}
                          <div className="flex flex-col gap-0.5">
                            <span>{dates(r.at)}</span>
                            {showSecond("documents") && <span className="text-xs tabular-nums">{fmt.otherDayMonth(r.at)}</span>}
                          </div>
                        </td>
                        <td className={td}>
                          <div className="flex min-w-0 flex-col gap-0.5">
                            {r.link ? (
                              <Link href={r.link} className="w-fit rounded-sm text-sm text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                                <Latin>{r.doc}</Latin>
                              </Link>
                            ) : r.noDoc ? (
                              <span className="self-start text-sm text-muted-foreground">{ta("notAvailable")}</span>
                            ) : (
                              <Latin className={cn("self-start text-sm text-foreground", r.cancelled && "line-through")}>{r.doc}</Latin>
                            )}
                            <span className="truncate text-xs text-muted-foreground">{r.what}</span>
                          </div>
                        </td>
                        <td className={cn(td, "whitespace-nowrap tabular-nums")}>{amount(r.charged)}</td>
                        <td className={cn(td, "whitespace-nowrap tabular-nums")}>{amount(r.credited)}</td>
                        <td className={cn(td, "whitespace-nowrap font-medium tabular-nums")}>{money(r.balance)}</td>
                        <td className={td}>
                          <div className="flex min-w-0 flex-col items-start gap-0.5">
                            {typeBadge(r)}
                            <span className="max-w-full truncate text-xs text-muted-foreground" title={r.hint}>{r.detail}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="flex flex-col xl:hidden">
                {rows.map((r) => (
                  <li key={r.key} className="flex items-start gap-2.5 border-b py-3 last:border-b-0">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate text-sm text-foreground">
                        <bdi>{r.noDoc ? r.what : ar ? `${r.what} · ${ltrRun(r.doc)}` : `${r.doc} · ${r.what}`}</bdi>
                      </span>
                      <span className="truncate text-xs text-muted-foreground tabular-nums">
                        <bdi>
                          {t("mobileSub", {
                            date: dates(r.at),
                            amount: r.charged ? money(r.charged) : r.credited ? ltrRun(`−${money(r.credited).replace("ر.س", "").trim()}`) + (ar ? " ر.س" : "") : "—",
                            balance: money(r.balance),
                          })}
                        </bdi>
                      </span>
                      {typeBadge(r)}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          <footer className="text-xs text-muted-foreground">
            <bdi>{t("footer", { n: s.totalRows ?? s.rows.length, since: sinceText, balance: money(s.balance) })}</bdi>
          </footer>
        </section>
      </PageContainer>
    </>
  )
}

