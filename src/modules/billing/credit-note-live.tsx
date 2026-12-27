"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { ApiError, getBillingCreditNote, type ApiCreditEventKind, type ApiCreditNote } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { QrCode } from "@/components/ds/qr-code"
import { EmptyState, LoadingState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Card, Info, Note, SumRow } from "./credit-note"
import { INVOICES_HREF, claimsHref, invoiceHref } from "./href"
import { useMoney } from "./money"
import { ClaimStatusBadge, Latin, ltrRun } from "./parts"
import { ApproveRefundLive } from "./refund-approval-live"

const timeOf = (iso: string) => iso.slice(11, 16)
const pctRun = (n: number) => ltrRun(`${n}%`)
const n2 = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)

type Loaded = { state: "loading" } | { state: "ready"; cn: ApiCreditNote } | { state: "missing" } | { state: "error" }

/** The credit note from the API: loading, ready, not found (also another branch or tenant) or failed; `set` swaps in a saved copy. */
function useCreditNoteData(no: string) {
  const [data, setData] = React.useState<Loaded>({ state: "loading" })
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (!no) return
    const ctl = new AbortController()
    getBillingCreditNote(no, ctl.signal).then(
      (res) => setData({ state: "ready", cn: res.data }),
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
    set: (cn: ApiCreditNote) => setData({ state: "ready", cn }),
  }
}

/** "The consultation stays on the invoice." / "2 items stay..." / "Nothing is left..." from what the server says is left. */
function useStays() {
  const t = useTranslations("billing.creditNote")
  return (left: ApiCreditNote["invoice"]["left"], no: string, key: "stays" | "after") => {
    if (key === "stays") return left.count === 0 ? t("stays.none") : left.consult_only ? t("stays.consult") : t("stays.items", { n: left.count })
    const n = ltrRun(no)
    return left.count === 0 ? t("after.none", { no: n }) : left.consult_only ? t("after.consult", { no: n }) : t("after.items", { no: n, n: left.count })
  }
}

/** The tax credit note paper, drawn from what the server sent: every amount and the status are the server's. */
function Paper({ cn }: { cn: ApiCreditNote }) {
  const t = useTranslations("billing.creditNote")
  const ti = useTranslations("billing.invoice")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const dates = useDates()
  const money = useMoney()
  const stays = useStays()
  const a = cn.amounts
  const inv = cn.invoice
  const insured = inv.payer.key !== "cash"
  const insurer = named(inv.payer, locale)
  const z = cn.zatca
  const uuid = z.uuid ? `${z.uuid.slice(0, 4)}…${z.uuid.slice(-4)}` : "—"
  const back = cn.refund && cn.refund.state === "paid" ? cn.refund : null
  const vatLabel = (k: "line" | "sum") => (a.vat_rate == null ? t(`${k}.vatMixed`) : t(`${k}.vat`, { rate: pctRun(Math.round(a.vat_rate * 100)) }))
  const city = locale === "ar" ? cn.center.city_ar : cn.center.city_en
  const note = [t(`reasonNote.${cn.reason}`), stays(inv.left, inv.no, "stays")].filter(Boolean).join(" ")
  const tone = cn.status === "approval" ? "warning" : cn.status === "refunded" ? "success" : "neutral"

  return (
    <article data-bill-paper aria-label={t("paper")} className="@container/paper rounded-lg border bg-card shadow-md">
      <div className="flex flex-col gap-5 p-4 @xl/paper:p-9">
        <header className="flex items-start gap-3">
          <span aria-hidden className="inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-accent text-primary">
            <Icon name="receipt-minus" size={20} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-lg font-semibold text-foreground">{named(cn.center, locale)}</p>
            <p className="text-xs text-muted-foreground">
              <bdi>{ti("seller", { vat: ltrRun(cn.center.vat_no || "—"), cr: ltrRun(cn.center.cr || "—"), city: city ?? "—" })}</bdi>
            </p>
          </div>
          <div className="hidden flex-col items-center gap-0.5 @xl/paper:flex">
            {z.qr && (
              <span className="inline-flex rounded-md border bg-white p-1">
                <QrCode value={z.qr} size={88} quiet={2} label={ti("qr")} />
              </span>
            )}
            <span className="text-xs text-muted-foreground">{ti("zatca")}</span>
          </div>
        </header>

        <div aria-hidden className="h-px bg-border" />

        <div className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="text-xl font-semibold text-foreground">{t("paper")}</h2>
            <p className="text-xs text-muted-foreground">
              <bdi>{t("issued", { no: ltrRun(cn.no), date: dates.doc(cn.issued_at), time: timeOf(cn.issued_at) })}</bdi>
            </p>
          </div>
          <StatusBadge tone={tone}>{t(`status.${cn.status}`)}</StatusBadge>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-5 @xl/paper:grid-cols-3">
          <Info label={t("field.patient")}>{named(cn.patient, locale)}</Info>
          <Info label={t("field.mrn")}>
            <Latin>{cn.patient.mrn ?? "—"}</Latin>
          </Info>
          <Info label={t("field.against")}>
            <bdi>{t("against", { no: ltrRun(inv.no), date: dates.dayMonth(inv.issued_at) })}</bdi>
          </Info>
          <Info label={t("field.insurer")}>{insured && !inv.payer.company ? ti("insurerClass", { name: insurer, cls: ltrRun(inv.class ?? "—") }) : insurer}</Info>
          <Info label={t("field.reason")}>{t(`reasonShort.${cn.reason}`)}</Info>
          <Info label={t("field.claim")}>{inv.claim_no ? <Latin>{inv.claim_no}</Latin> : "—"}</Info>
        </div>

        {note && (
          <Note tone="info" icon="info-circle">
            {note}
          </Note>
        )}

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
              {cn.lines.map((l) => (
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
            <SumRow label={t("sum.subtotal")} value={money(a.subtotal)} />
            <SumRow label={vatLabel("sum")} value={money(a.vat)} />
            <SumRow label={t("sum.total")} value={money(a.total)} />
            {insured && (
              <SumRow
                label={a.pct_split ? t("sum.insurerPct", { insurer, pct: pctRun(100 - inv.copay.pct) }) : t("sum.insurer", { insurer })}
                value={money(a.insurer)}
              />
            )}
            <SumRow label={a.pct_split ? t("sum.patientPct", { pct: pctRun(inv.copay.pct) }) : t("sum.patient")} value={money(a.patient)} last={!back} />
            {back && <SumRow label={t(`sum.refunded.${back.method}`)} value={money(back.amount)} tone="success" last />}
          </div>
        </div>

        <footer className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          {/* Reporting is not connected, so a waiting or failed report says so on hover (D49, D119). */}
          <p title={z.status === "reported" || z.status === "cleared" ? undefined : tc("thirdParty")}>
            <bdi>
              {(z.status === "reported" || z.status === "cleared") && z.reported_at
                ? t(`footer.${z.status}`, { date: `${dates.g.dayMonth(z.reported_at)} ${dates.g.year(z.reported_at)}`, time: timeOf(z.reported_at), uuid: ltrRun(uuid) })
                : t(`footer.${z.status}`, { uuid: ltrRun(uuid) })}
            </bdi>
          </p>
          <p>
            <bdi>{t("footer.against", { no: ltrRun(inv.no) })}</bdi>
          </p>
        </footer>
      </div>
    </article>
  )
}

/** A history line worded in the reader's language from the event's kind and facts. */
function useEventText(cn: ApiCreditNote) {
  const t = useTranslations("billing.creditNote.history")
  const tl = useTranslations("billing.creditNote.live")
  const money = useMoney()
  const named_ = cn.approval?.approver_name
  const role = cn.approval?.approver_role ?? "finance"
  return (e: ApiCreditNote["events"][number]) => {
    const name = e.by_name ?? "—"
    const m = e.meta ?? {}
    const kind: ApiCreditEventKind = e.kind
    if (kind === "issued") return t("issuedPending", { name })
    if (kind === "claimAdjusted") return tl("claimAdjusted", { claim: String(m.claim_no ?? cn.claim?.no ?? ""), amount: money(Number(m.amount ?? 0)) })
    if (kind === "approvalRequested") {
      const amount = money(Number(m.amount ?? cn.refund?.amount ?? 0))
      return named_ ? tl("approvalRequestedNamed", { amount, approver: named_, name }) : tl("approvalRequestedAnon", { amount, name, role })
    }
    if (kind === "refundApproved") return t("refundApproved", { name })
    if (kind === "refundRejected") return t("refundRejected", { name })
    const how = ["cash", "transfer", "card", "visitCredit"].includes(String(m.method)) ? t(`how.${String(m.method) as "cash"}`) : ""
    return t("refunded", { amount: money(Number(m.amount ?? 0)), how })
  }
}

function Side({ cn, onChanged }: { cn: ApiCreditNote; onChanged: (cn: ApiCreditNote) => void }) {
  const t = useTranslations("billing.creditNote")
  const tl = useTranslations("billing.creditNote.live")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const dates = useDates()
  const money = useMoney()
  const stays = useStays()
  const eventText = useEventText(cn)
  const [reviewing, setReviewing] = React.useState(false)
  const a = cn.amounts
  const inv = cn.invoice
  const ap = cn.approval
  const refund = cn.refund
  const insured = inv.payer.key !== "cash"
  const insurer = named(inv.payer, locale)
  const events = [...cn.events].sort((x, y) => x.at.localeCompare(y.at))
  const sameDay = (iso: string) => iso.slice(0, 10) === cn.issued_at.slice(0, 10)
  const sex = cn.patient.gender === "female" ? "f" : "m"
  const methodLabel = (m: NonNullable<ApiCreditNote["refund"]>["method"]) =>
    m === "card" ? t("dialog.method.cardTo", { brand: refund?.card_brand ?? "card" }) : t(`dialog.method.${m}`)
  const paidBack = refund && refund.state === "paid"
  const askedAt = ap ? timeOf(ap.asked_at) : ""

  return (
    <div className="flex flex-col gap-4">
      <Card title={t("refund.title")} description={refund ? t("refund.text", { sex }) : t("refund.textNone")}>
        <div className="flex flex-col">
          <SumRow label={t("refund.newShare")} value={money(a.after.patient)} />
          <SumRow label={t("refund.paid")} value={money(a.paid)} />
          {refund && ap && ap.status !== "approved" ? (
            <>
              <SumRow label={t(ap.status === "pending" ? "refund.waiting" : "refund.kept")} value={money(refund.amount)} />
              <SumRow label={t("refund.to")} value={ap.status === "pending" ? methodLabel(refund.method) : t("refund.keptAs")} last />
            </>
          ) : refund ? (
            <>
              <SumRow label={t("refund.refunded")} value={money(refund.amount)} tone="success" />
              <SumRow
                label={t("refund.how")}
                value={t(`refund.method.${refund.method}`, { name: refund.by_name ?? "—", brand: refund.card_brand ?? "card" })}
                last
              />
            </>
          ) : (
            <SumRow label={t("refund.owes")} value={money(a.owes)} tone={a.owes > 0 ? "destructive" : undefined} last />
          )}
        </div>
        {refund?.method === "card" && (
          <p className="text-xs text-muted-foreground">{tc("thirdParty")}</p>
        )}
        {ap && ap.status !== "approved" && (
          <Note tone={ap.status === "pending" ? "warning" : "info"} icon={ap.status === "pending" ? "clock" : "info-circle"}>
            {ap.status === "pending"
              ? ap.approver_name
                ? tl("pendingNamed", { name: ap.approver_name, time: askedAt, role: ap.approver_role ?? "finance" })
                : tl("pendingAnon", { time: askedAt, role: ap.approver_role ?? "finance" })
              : t("refund.rejected", { name: ap.decided_by_name ?? "—", g: "male", note: ap.decision_note ?? "" })}
          </Note>
        )}
        {ap?.status === "pending" && holdsPermission("billing.refunds.approve") && ap.viewer_covers && (
          <Button className="w-full" onClick={() => setReviewing(true)}>
            {t("refund.review")}
          </Button>
        )}
        {paidBack && (
          <Unavailable reason="notAvailable">
            <Button variant="outline" className="w-full" disabled>
              <Icon name="document-download" size={24} />
              {t("refund.receipt")}
            </Button>
          </Unavailable>
        )}
        {reviewing && <ApproveRefundLive cn={cn} onOpenChange={setReviewing} onDecided={onChanged} onStale={() => window.location.reload()} />}
      </Card>

      <Card title={t("after.title")} description={<bdi>{stays(inv.left, inv.no, "after")}</bdi>}>
        <div className="flex flex-col">
          <SumRow label={t("after.total")} value={money(a.after.total)} />
          {insured && <SumRow label={t("after.insurerPays", { insurer })} value={money(a.after.insurer)} />}
          <SumRow label={t("after.patientPays")} value={money(a.after.patient)} />
          <SumRow label={t("after.balance")} value={money(a.balance)} tone={a.balance > 0 ? "destructive" : "success"} last />
        </div>
        <Button variant="outline" size="sm" className="w-full" asChild>
          <Link href={invoiceHref(inv.no)}>{t("after.open")}</Link>
        </Button>
      </Card>

      {cn.claim && insured && (
        <Card title={t("claim.title", { insurer })} description={<span title={tc("thirdParty")}>{tl("claimText")}</span>}>
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <Latin className="text-sm text-foreground">{cn.claim.no}</Latin>
              <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground tabular-nums">
                <bdi>{money(cn.claim.from)}</bdi>
                <span aria-hidden>{locale === "ar" ? "←" : "→"}</span>
                <bdi>{money(cn.claim.to)}</bdi>
              </span>
            </div>
            {cn.claim.status && <ClaimStatusBadge status={cn.claim.status} />}
          </div>
          {isTabEnabled("billing", "claims") && holdsPermission("billing.claims.view") && (
            <Button variant="outline" size="sm" className="w-full" asChild>
              <Link href={claimsHref({ q: cn.claim.no })}>{t("claim.open")}</Link>
            </Button>
          )}
        </Card>
      )}

      <Card title={t("history.title")}>
        <ol className="flex flex-col gap-4">
          {events.map((e) => (
            <li key={e.id} className="flex gap-2.5 text-xs">
              <span className="w-10 shrink-0 text-muted-foreground tabular-nums">{sameDay(e.at) ? timeOf(e.at) : dates.dayMonth(e.at)}</span>
              <span className="min-w-0 flex-1 text-foreground">{eventText(e)}</span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return <PageContainer>{children}</PageContainer>
}

/**
 * Credit note page on the real API (`/billing/invoices/credit-note?no=CN-2611-0012`): the paper beside the side column. Download PDF
 * and the refund receipt are not built yet and stay on screen, switched off and labelled. The decision on a waiting refund opens from
 * Review for the roles that hold billing.refunds.approve.
 */
export function CreditNotePageLive() {
  const t = useTranslations("billing.creditNote")
  const tl = useTranslations("billing.creditNote.live")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const locale = useLocale()
  const no = useSearchParams().get("no") ?? ""
  const { data, retry, set } = useCreditNoteData(no)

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
            icon="receipt-minus"
            title={missing ? t("notFound") : tl("errorTitle")}
            description={missing ? t("notFoundText") : tl("errorText")}
            className="py-16"
            actions={
              <>
                {!missing && <Button onClick={retry}>{tl("retry")}</Button>}
                <Button variant="outline" asChild>
                  <Link href={INVOICES_HREF}>
                    <Icon name="arrow-left" size={16} />
                    {t("backToList")}
                  </Link>
                </Button>
              </>
            }
          />
        </div>
      </Shell>
    )
  }

  const cn = data.cn
  const invoiceLink = invoiceHref(cn.invoice.no)
  return (
    <>
      <PageTitle
        title={t("title", { no: cn.no, name: named(cn.patient, locale) })}
        crumbs={[
          { label: tn("billing"), href: "/billing" },
          { label: tt("invoices"), href: INVOICES_HREF },
        ]}
        back={invoiceLink}
      />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={invoiceLink} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
        <ActionMenu
          title={cn.no}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[[{ key: "print", icon: "printer", label: t("download"), disabled: true, onSelect: () => undefined }]]}
        />
      </div>
      <PageContainer className="@container/cn">
        <PageHeader
          actions={
            <>
              <Unavailable reason="notAvailable" className="max-md:flex-1">
                <Button variant="outline" disabled className="max-md:w-full">
                  <Icon name="document-download" size={24} />
                  {t("download")}
                </Button>
              </Unavailable>
              <Button asChild className="max-md:flex-1">
                <Link href={invoiceLink}>{t("openInvoice")}</Link>
              </Button>
            </>
          }
        />
        <div className="grid gap-4 @[68rem]/cn:grid-cols-[minmax(0,1fr)_360px] @[68rem]/cn:items-start @[68rem]/cn:gap-6">
          <Paper cn={cn} />
          <Side cn={cn} onChanged={set} />
        </div>
      </PageContainer>
    </>
  )
}
