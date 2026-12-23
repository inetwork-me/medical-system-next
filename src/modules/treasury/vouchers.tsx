"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TODAY } from "./data"
import { voucherApprover } from "./rules"
import { TreasuryFrame, treasuryCan } from "./frame"
import { CellCode, Card, MobileList, MobileRow, Table, TD, Toolbar, downloadCsv, inPicker, num, useExported, usePicker, useTreasuryText } from "./parts"
import type { Voucher, VoucherStatus } from "./cash-data"
import { usePaidOutToday, useReceivedToday, useVoucherFigures, useVouchers, who } from "./cash-store"
import { NewVoucherDialog, VoucherDialog } from "./cash-dialogs"

type Filter = "all" | "receipts" | "payments" | "toApprove" | "rejected"
const FILTERS: Filter[] = ["all", "receipts", "payments", "toApprove", "rejected"]
const FIRST = 6
const TONE: Record<VoucherStatus, StatusTone> = { toApprove: "warning", paid: "success", done: "success", rejected: "destructive" }

export function VoucherStatusBadge({ status }: { status: VoucherStatus }) {
  const t = useTranslations("treasuryCash.vouchers.status")
  return <StatusBadge tone={TONE[status]}>{t(status)}</StatusBadge>
}

/** The line under a voucher's status: who approves it, "No approval needed", "Approved by Abdullah", or the reject reason. */
function useStatusLine() {
  const t = useTranslations("treasuryCash.vouchers")
  const { b } = useTreasuryText()
  return (v: Voucher) => {
    if (v.status === "toApprove") return t(`approver.${voucherApprover(v.amount)}`)
    if (v.status === "rejected") return v.rejectReason ? b(v.rejectReason) : ""
    if (v.type === "receipt") return t("noApproval")
    return v.approvedBy ? t("approvedBy", { name: b(who(v.approvedBy).first) }) : ""
  }
}

/** Row 1 · Received today · Paid out today · To approve · Rejected this week. */
function Kpis({ list }: { list: Voucher[] }) {
  const t = useTranslations("treasuryCash.vouchers.kpi")
  const { money, b } = useTreasuryText()
  const received = useReceivedToday()
  const paid = usePaidOutToday()
  const wait = useVoucherFigures()
  const rejected = list.filter((v) => v.status === "rejected")
  const rejAmount = rejected.reduce((n, v) => n + v.amount, 0)
  const last = rejected[0]
  return (
    <div data-flow="tr-vo-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
      <StatCard icon="money-recive" label={t("received")} value={money(received.amount, { whole: true })} delta={t("receipts", { n: received.receipts })} deltaTone="success" caption={t("floats")} />
      <StatCard icon="money-send" label={t("paidOut")} value={money(paid.amount, { whole: true })} delta={t("payments", { n: paid.vouchers })} deltaTone="neutral" caption={t("petty")} />
      <StatCard
        icon="clipboard-tick"
        label={t("toApprove")}
        value={num(wait.toApprove)}
        delta={wait.toApprove ? money(wait.amount, { whole: true }) : undefined}
        deltaTone="warning"
        caption={wait.toApprove ? t("oldest", { n: wait.oldestHours }) : t("none")}
      />
      <StatCard
        icon="receipt-minus"
        label={t("rejected")}
        value={num(rejected.length)}
        delta={rejected.length ? money(rejAmount, { whole: true }) : undefined}
        deltaTone="destructive"
        caption={last ? (last.attachment ? (last.rejectReason ? b(last.rejectReason) : undefined) : t("noReceipt")) : undefined}
      />
    </div>
  )
}

/** Treasury · Vouchers: cash in and out that isn't from an invoice (receipts and payments), with approvals. */
export function VouchersTab() {
  const t = useTranslations("treasuryCash.vouchers")
  const ta = useTranslations("treasury.actions")
  const { b, money, treasuryShort, date } = useTreasuryText()
  const exported = useExported()
  const picker = usePicker()
  const all = useVouchers()
  const statusLine = useStatusLine()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [extra, setExtra] = React.useState(0)
  const [dlg, setDlg] = React.useState<{ kind: "new" } | { kind: "voucher"; id: string } | null>(null)
  const scoped = all.filter((v) => inPicker(picker, v.treasury))
  const query = q.trim().toLowerCase()
  const match = (v: Voucher) => !query || [v.id, v.reason.en, v.reason.ar, v.party.en, v.party.ar].some((s) => s.toLowerCase().includes(query))
  const pass = (v: Voucher) =>
    filter === "all" || (filter === "receipts" && v.type === "receipt") || (filter === "payments" && v.type === "payment") || (filter === "toApprove" && v.status === "toApprove") || (filter === "rejected" && v.status === "rejected")
  // Waiting first, then the rest newest first (the design's order).
  const rows = scoped.filter((v) => match(v) && pass(v))
  const shown = Math.min(FIRST + extra, rows.length)
  const list = rows.slice(0, shown)
  const waiting = scoped.filter((v) => v.status === "toApprove").length
  const label = (f: Filter) => (f === "toApprove" ? (waiting ? t("filter.toApprove", { n: waiting }) : t("filter.toApproveNone")) : t(`filter.${f}`))
  const when = (v: Voucher) => (v.day === TODAY ? v.at : date(v.day))
  const typeAt = (v: Voucher) => t("typeAt", { type: t(`type.${v.type}`), time: when(v) })
  const exportCsv = () => {
    downloadCsv("treasury-vouchers", [["Voucher", "Type", "Reason", "Treasury", "Amount", "Asked by", "Status"], ...rows.map((v) => [v.id, v.type, v.reason.en, v.treasury, v.amount, who(v.askedBy).name.en, v.status])])
    exported()
  }
  const action = (v: Voucher) => (v.status === "toApprove" && treasuryCan("approve") ? ta("review") : ta("view"))
  return (
    <TreasuryFrame
      actions={
        <>
          {treasuryCan("export") && (
            <Button variant="outline" onClick={exportCsv}>
              <Icon name="export" size={18} />
              {ta("export")}
            </Button>
          )}
          {treasuryCan("create") && (
            <Button data-flow="tr-vo-new" onClick={() => setDlg({ kind: "new" })}>
              <Icon name="add" size={18} />
              {ta("newVoucher")}
            </Button>
          )}
        </>
      }
    >
      <Toolbar />
      <Kpis list={scoped} />
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} onChange={(e) => (setQ(e.target.value), setExtra(0))} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div data-flow="tr-vo-filters" className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={(v) => (setFilter(v), setExtra(0))} aria-label={t("filterLabel")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: label(f) }))} />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table
              head={[t("col.voucher"), t("col.reason"), t("col.treasury"), t("col.amount"), t("col.askedBy"), t("col.status"), <span key="a" className="sr-only">{ta("open")}</span>]}
              cols={["w-[11%]", undefined, "w-[11%]", "w-[9%]", "w-[14%]", "w-[21%]", "w-[96px]"]}
            >
              {list.map((v) => (
                <tr key={v.id}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <CellCode className="text-sm text-foreground">{v.id}</CellCode>
                      <span className="truncate text-xs text-muted-foreground">{typeAt(v)}</span>
                    </div>
                  </td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-foreground">{b(v.reason)}</span>
                      <span className="truncate text-xs text-muted-foreground">{b(v.partyLine)}</span>
                    </div>
                  </td>
                  <td className={cn(TD, "truncate text-muted-foreground")}>{treasuryShort(v.treasury)}</td>
                  <td className={cn(TD, "whitespace-nowrap text-muted-foreground tabular-nums")}>{money(v.amount, { whole: Number.isInteger(v.amount) })}</td>
                  <td className={cn(TD, "truncate text-muted-foreground")}>{b(who(v.askedBy).name)}</td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col items-start gap-0.5">
                      <VoucherStatusBadge status={v.status} />
                      <span className="max-w-full truncate text-xs text-muted-foreground">{statusLine(v)}</span>
                    </div>
                  </td>
                  <td className={cn(TD, "text-end")}>
                    <Button data-flow={v.status === "toApprove" ? "tr-vo-review" : undefined} variant="outline" size="sm" onClick={() => setDlg({ kind: "voucher", id: v.id })}>
                      {action(v)}
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <MobileList>
              {list.map((v) => (
                <MobileRow
                  key={v.id}
                  icon="receipt-text"
                  title={<bdi dir="ltr">{v.id}</bdi>}
                  sub={`${b(v.reason)} · ${money(v.amount, { whole: Number.isInteger(v.amount) })}`}
                  badge={<VoucherStatusBadge status={v.status} />}
                  onClick={() => setDlg({ kind: "voucher", id: v.id })}
                  label={`${v.id} · ${action(v)}`}
                  flow={v.status === "toApprove" ? "tr-vo-review" : undefined}
                />
              ))}
            </MobileList>
            <footer className="flex items-center gap-3">
              <span className="hidden flex-1 text-xs text-muted-foreground xl:block" aria-live="polite">
                {t("showing", { shown: num(shown), total: num(rows.length) })}
              </span>
              <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={() => setExtra((e) => e + rows.length)} disabled={shown >= rows.length}>
                {ta("showMore")}
              </Button>
            </footer>
          </>
        )}
      </Card>
      {dlg?.kind === "new" && <NewVoucherDialog open onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg?.kind === "voucher" && <VoucherDialog id={dlg.id} open onOpenChange={(o) => !o && setDlg(null)} />}
    </TreasuryFrame>
  )
}
