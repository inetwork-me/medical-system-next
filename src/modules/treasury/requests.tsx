"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { REQUEST_FIGURES, REQUESTS_PAGE, type RequestStatus, type TreasuryRequest } from "./checks-data"
import { useRequestKpis, useRequests } from "./checks-store"
import { CancelReceiptDialog, DiscountDialog, RequestViewDialog, useRequestTitle } from "./checks-dialogs"
import { TreasuryFrame, treasuryCan } from "./frame"
import { Card, CodeLine, MobileList, MobileRow, TD, Table, Toolbar, downloadCsv, inPicker, num, useExported, usePicker, useTreasuryText } from "./parts"

type Filter = "all" | "discounts" | "cancellations" | "reprints" | "done"
const STEP = 20

/** Shown status: a cancellation that was approved reads "Cancelled" (the receipt stays in the log, marked cancelled). */
const shown = (r: TreasuryRequest): RequestStatus | "cancelled" => (r.type === "cancelReceipt" && r.status === "approved" ? "cancelled" : r.status)
const TONE: Record<RequestStatus | "cancelled", StatusTone> = { waiting: "warning", approved: "success", rejected: "destructive", logged: "neutral", forwarded: "info", cancelled: "neutral" }
const isDone = (r: TreasuryRequest) => r.status !== "waiting"

function useStatusSub() {
  const t = useTranslations("treasuryChecks.req")
  const { name, first } = useTreasuryText()
  return (r: TreasuryRequest) => {
    if (r.status === "waiting") return t("statusBy", { who: name(r.askedBy), time: r.at })
    if (r.status === "logged") return t("logged", { first: first(r.askedBy), time: r.at, n: r.copy ?? 2 })
    if (r.status === "forwarded") return t("statusBy", { who: r.route === "branchManager" ? t("manager") : t("finance"), time: r.decidedAt ?? r.at })
    return t("statusBy", { who: r.decidedBy === "finance" ? t("finance") : first("abdullah"), time: r.decidedAt ?? r.at })
  }
}

/** Requests: discount, cancel-receipt and reprint requests raised in Billing and Sales, decided here. */
export function RequestsTab() {
  const t = useTranslations("treasuryChecks.req")
  const ta = useTranslations("treasury.actions")
  const tt = useTranslations("sales.toast")
  const { b, money, minus } = useTreasuryText()
  const exported = useExported()
  const picker = usePicker()
  const all = useRequests()
  const k = useRequestKpis()
  const title = useRequestTitle()
  const statusSub = useStatusSub()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [extra, setExtra] = React.useState(0)
  const [open, setOpen] = React.useState<TreasuryRequest | null>(null)

  const picked = all.filter((r) => inPicker(picker, r.treasury))
  const waiting = picked.filter((r) => r.status === "waiting")
  const nDisc = waiting.filter((r) => r.type === "discount").length
  const nCanc = waiting.filter((r) => r.type === "cancelReceipt").length
  const query = q.trim().toLowerCase()
  const match = (r: TreasuryRequest) => !query || [r.id, r.target, r.patient.en, r.patient.ar, r.reason.en, r.reason.ar].some((v) => v.toLowerCase().includes(query))
  const inFilter = (r: TreasuryRequest) =>
    filter === "all" ||
    (filter === "discounts" && r.type === "discount" && !isDone(r)) ||
    (filter === "cancellations" && r.type === "cancelReceipt" && !isDone(r)) ||
    (filter === "reprints" && r.type === "reprint") ||
    (filter === "done" && isDone(r))
  // Waiting first (oldest last, as asked), then the day's done ones.
  const rows = picked.filter((r) => match(r) && inFilter(r)).sort((a, c) => Number(isDone(a)) - Number(isDone(c)))
  const count = Math.min(REQUESTS_PAGE + extra, rows.length)
  const list = rows.slice(0, count)
  const total = q || filter !== "all" || picker !== "all" ? rows.length : Math.max(REQUEST_FIGURES.totalToday, rows.length)
  const more = () => {
    const n = Math.min(STEP, rows.length - count)
    if (n <= 0) return
    setExtra((e) => e + STEP)
    toast.info(tt("moreLoaded", { n }), { description: tt("moreLoadedText") })
  }
  const exportCsv = () => {
    downloadCsv(t("exportName"), [["Request", "Type", "Target", "Patient", "Amount", "Reason", "Status"], ...rows.map((r) => [r.id, r.type, r.target, r.patient.en, r.amount ?? "", r.reason.en, shown(r)])])
    exported()
  }
  const amountText = (r: TreasuryRequest) => (r.amount === undefined ? "—" : r.amount < 0 ? minus(r.amount) : money(r.amount, { whole: true }))
  const badge = (r: TreasuryRequest) => <StatusBadge tone={TONE[shown(r)]}>{r.status === "forwarded" && r.route === "branchManager" ? t("status.withManager") : t(`status.${shown(r)}`)}</StatusBadge>
  const icon = (r: TreasuryRequest) => (r.type === "discount" ? "receipt-discount" : r.type === "cancelReceipt" ? "receipt-minus" : "printer") as "receipt-discount"

  return (
    <TreasuryFrame
      actions={
        treasuryCan("export") && (
          <Button variant="outline" onClick={exportCsv}>
            <Icon name="export" size={18} />
            {ta("export")}
          </Button>
        )
      }
    >
      <Toolbar />
      <div data-flow="tr-rq-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
        <StatCard
          icon="receipt-discount"
          label={t("kpi.discounts")}
          value={num(k.discounts.count)}
          delta={k.discounts.count ? money(k.discounts.amount, { whole: true }) : undefined}
          deltaTone="warning"
          caption={k.discounts.count ? t("kpi.oldest", { n: k.discounts.oldestHours }) : undefined}
        />
        <StatCard
          icon="receipt-minus"
          label={t("kpi.cancellations")}
          value={num(k.cancellations.count)}
          delta={k.cancellations.count ? money(k.cancellations.amount, { whole: true }) : undefined}
          deltaTone="warning"
          caption={k.cancellations.count ? t("kpi.cancelCaption") : undefined}
        />
        <StatCard icon="printer" label={t("kpi.reprints")} value={num(k.reprints)} delta={t("kpi.underLimit")} deltaTone="neutral" caption={t("kpi.loggedNoApproval")} />
        <StatCard icon="tick-circle" label={t("kpi.done")} value={num(k.done)} delta={t("kpi.rejected", { n: k.rejected })} deltaTone="success" caption={t("kpi.byWho")} />
      </div>
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} onChange={(e) => (setQ(e.target.value), setExtra(0))} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div data-flow="tr-rq-filters" className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented
              size="sm"
              value={filter}
              onValueChange={(v) => (setFilter(v), setExtra(0))}
              aria-label={t("filter.label")}
              className="*:h-6 max-xl:min-w-max"
              options={[
                { value: "all", label: waiting.length ? t("filter.all", { n: waiting.length }) : t("filter.allNone") },
                { value: "discounts", label: nDisc ? t("filter.discounts", { n: nDisc }) : t("filter.discountsNone") },
                { value: "cancellations", label: nCanc ? t("filter.cancellations", { n: nCanc }) : t("filter.cancellationsNone") },
                { value: "reprints", label: t("filter.reprints") },
                { value: "done", label: t("filter.done") },
              ]}
            />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table
              head={[t("col.request"), t("col.target"), t("col.amount"), t("col.reason"), t("col.status"), <span key="a" className="sr-only">{ta("review")}</span>]}
              cols={[undefined, "w-[19%]", "w-[9%]", "w-[18%]", "w-[15%]", "w-[96px]"]}
            >
              {list.map((r) => (
                <tr key={r.id}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-foreground">{title(r)}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        <bdi dir="ltr">{r.id}</bdi>
                      </span>
                    </div>
                  </td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-foreground">{b(r.patient)}</span>
                      <span className="truncate text-xs text-muted-foreground">{r.targetTotal ? <CodeLine code={r.target}>{money(r.targetTotal)}</CodeLine> : <bdi dir="ltr">{r.target}</bdi>}</span>
                    </div>
                  </td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>
                    <bdi>{amountText(r)}</bdi>
                  </td>
                  <td className={cn(TD, "truncate text-muted-foreground")}>{b(r.reason)}</td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col items-start gap-0.5">
                      {badge(r)}
                      <span className="max-w-full truncate text-xs text-muted-foreground">{statusSub(r)}</span>
                    </div>
                  </td>
                  <td className={cn(TD, "text-end")}>
                    <Button data-flow={r.status === "waiting" && r.type === "discount" ? "tr-rq-review" : r.status === "waiting" && r.type === "cancelReceipt" ? "tr-rq-cancel" : undefined} variant="outline" size="sm" onClick={() => setOpen(r)}>
                      {r.status === "waiting" ? ta("review") : ta("view")}
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <div data-flow="tr-rq-mlist">
            <MobileList>
              {list.map((r) => (
                <MobileRow
                  key={r.id}
                  icon={icon(r)}
                  title={title(r)}
                  sub={r.amount === undefined ? b(r.patient) : <bdi>{`${b(r.patient)} · ${amountText(r)}`}</bdi>}
                  badge={badge(r)}
                  onClick={() => setOpen(r)}
                  label={r.id}
                />
              ))}
            </MobileList>
            </div>
            <footer className="flex items-center gap-3">
              <span className="hidden flex-1 text-xs text-muted-foreground xl:block" aria-live="polite">
                {t("showing", { shown: num(count), total: num(total) })}
              </span>
              <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={more} disabled={count >= rows.length}>
                {ta("showMore")}
              </Button>
            </footer>
          </>
        )}
      </Card>
      {open && open.status === "waiting" && open.type === "discount" && <DiscountDialog request={open} onOpenChange={(o) => !o && setOpen(null)} />}
      {open && open.status === "waiting" && open.type === "cancelReceipt" && <CancelReceiptDialog request={open} onOpenChange={(o) => !o && setOpen(null)} />}
      {open && (open.status !== "waiting" || open.type === "reprint") && <RequestViewDialog request={open} onOpenChange={(o) => !o && setOpen(null)} />}
    </TreasuryFrame>
  )
}
