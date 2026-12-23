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
import { TreasuryFrame, treasuryCan } from "./frame"
import { CellCode, Card, MobileList, MobileRow, Table, TD, Toolbar, downloadCsv, inPicker, num, useExported, usePicker, useTreasuryText } from "./parts"
import { BANKS, WEEK_START, bank, type Deposit, type DepositStatus } from "./cash-data"
import { useDeposits } from "./cash-store"
import { DepositDialog, RecordDepositDialog } from "./cash-dialogs"

type Filter = "all" | "due" | "inTransit" | "confirmed"
const FILTERS: Filter[] = ["all", "due", "inTransit", "confirmed"]
const FIRST = 6
const TONE: Record<DepositStatus, StatusTone> = { due: "warning", inTransit: "info", confirmed: "success" }

export function DepositStatusBadge({ status }: { status: DepositStatus }) {
  const t = useTranslations("treasuryCash.deposits.status")
  return <StatusBadge tone={TONE[status]}>{t(status)}</StatusBadge>
}

/** Row 1 · Due today · Deposited this week · In transit · Bank accounts. */
function Kpis({ list }: { list: Deposit[] }) {
  const t = useTranslations("treasuryCash.deposits.kpi")
  const { money, b, time12, treasuryShort, date } = useTreasuryText()
  const due = list.find((d) => d.status === "due")
  const week = list.filter((d) => d.status !== "due" && d.day >= WEEK_START)
  const transit = list.filter((d) => d.status === "inTransit")
  const transitAmount = transit.reduce((n, d) => n + d.amount, 0)
  const oldestTransit = transit.reduce<string | undefined>((m, d) => (!m || d.day < m ? d.day : m), undefined)
  return (
    <div data-flow="tr-dp-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
      <StatCard
        icon="bank"
        label={t("due")}
        value={money(due?.amount ?? 0, { whole: true })}
        delta={due ? t("by", { time: time12(due.dueBy ?? "13:00") }) : t("noneDue")}
        deltaTone={due ? "warning" : "success"}
        caption={due ? treasuryShort(due.from) : t("allRecorded")}
      />
      <StatCard icon="money-send" label={t("week")} value={money(week.reduce((n, d) => n + d.amount, 0), { whole: true })} delta={t("deposits", { n: week.length })} deltaTone="success" caption={transit.length ? t("inTransitN", { n: transit.length }) : undefined} />
      <StatCard
        icon="clock"
        label={t("transit")}
        value={money(transitAmount, { whole: true })}
        delta={transit.length ? t("waitingBank") : t("noTransit")}
        deltaTone={transit.length ? "info" : "success"}
        caption={oldestTransit ? t("pickedUp", { date: oldestTransit === TODAY ? time12(transit[0].courierAt ?? "12:00") : date(oldestTransit) }) : undefined}
      />
      <StatCard icon="wallet-check" label={t("accounts")} value={num(BANKS.length)} delta={BANKS.map((x) => b(x.short)).join(" · ")} deltaTone="neutral" caption={t("forBranch")} />
    </div>
  )
}

/** Treasury · Deposits: treasury cash on its way to the bank (due → in transit → confirmed by the bank's reference). */
export function DepositsTab() {
  const t = useTranslations("treasuryCash.deposits")
  const ta = useTranslations("treasury.actions")
  const { b, money, treasuryShort, weekday, time12 } = useTreasuryText()
  const exported = useExported()
  const picker = usePicker()
  const all = useDeposits()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [extra, setExtra] = React.useState(0)
  const [dlg, setDlg] = React.useState<{ kind: "record"; id?: string } | { kind: "view"; id: string } | null>(null)
  const scoped = all.filter((d) => inPicker(picker, d.from))
  const query = q.trim().toLowerCase()
  const match = (d: Deposit) => !query || [d.id, d.slipNo ?? "", d.bankRef ?? "", bank(d.bank).name.en, bank(d.bank).name.ar].some((s) => s.toLowerCase().includes(query))
  const rows = scoped.filter((d) => match(d) && (filter === "all" || d.status === filter)).sort((x, y) => (x.status === "due" ? -1 : y.status === "due" ? 1 : y.day.localeCompare(x.day)))
  const shown = Math.min(FIRST + extra, rows.length)
  const list = rows.slice(0, shown)
  const count = (s: DepositStatus) => scoped.filter((d) => d.status === s).length
  const label = (f: Filter) => {
    if (f === "due") return count("due") ? t("filter.due", { n: count("due") }) : t("filter.dueNone")
    if (f === "inTransit") return count("inTransit") ? t("filter.inTransit", { n: count("inTransit") }) : t("filter.inTransitNone")
    return t(`filter.${f}`)
  }
  const dayLine = (d: Deposit) => (d.status === "due" ? t("dueBy", { time: time12(d.dueBy ?? "13:00") }) : weekday(d.day))
  const statusLine = (d: Deposit) => (d.status === "due" ? t("countReady") : d.status === "inTransit" ? t("courier", { time: d.courierAt ?? "" }) : t("bankRef", { ref: d.bankRef ?? "" }))
  const exportCsv = () => {
    downloadCsv("treasury-deposits", [["Deposit", "Date", "Bank account", "From", "Amount", "Slip", "Status", "Bank ref"], ...rows.map((d) => [d.id, d.day, bank(d.bank).iban, d.from, d.amount, d.slipNo ?? "", d.status, d.bankRef ?? ""])])
    exported()
  }
  const open = (d: Deposit) => setDlg(d.status === "due" ? { kind: "record", id: d.id } : { kind: "view", id: d.id })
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
            <Button data-flow="tr-dp-new" onClick={() => setDlg({ kind: "record" })}>
              <Icon name="add" size={18} />
              {t("newDeposit")}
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
          <div data-flow="tr-dp-filters" className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={(v) => (setFilter(v), setExtra(0))} aria-label={t("filterLabel")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: label(f) }))} />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table
              head={[t("col.deposit"), t("col.account"), t("col.from"), t("col.amount"), t("col.slip"), t("col.status"), <span key="a" className="sr-only">{ta("open")}</span>]}
              cols={["w-[15%]", undefined, "w-[12%]", "w-[11%]", "w-[10%]", "w-[18%]", "w-[96px]"]}
            >
              {list.map((d) => {
                const bk = bank(d.bank)
                return (
                  <tr key={d.id}>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <CellCode className="text-sm text-foreground">{d.id}</CellCode>
                        <span className="truncate text-xs text-muted-foreground">{dayLine(d)}</span>
                      </div>
                    </td>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm text-foreground">{b(bk.name)}</span>
                        <CellCode className="text-xs text-muted-foreground">{bk.iban}</CellCode>
                      </div>
                    </td>
                    <td className={cn(TD, "truncate text-muted-foreground")}>{treasuryShort(d.from)}</td>
                    <td className={cn(TD, "whitespace-nowrap text-muted-foreground tabular-nums")}>{money(d.amount, { whole: true })}</td>
                    <td className={TD}>
                      <StatusBadge tone={d.slipNo ? "neutral" : "warning"}>{d.slipNo ? t("slip.attached") : t("slip.notYet")}</StatusBadge>
                    </td>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col items-start gap-0.5">
                        <DepositStatusBadge status={d.status} />
                        <span className="max-w-full truncate text-xs text-muted-foreground">{statusLine(d)}</span>
                      </div>
                    </td>
                    <td className={cn(TD, "text-end")}>
                      <Button data-flow={d.status === "due" ? "tr-dp-deposit" : d.status === "inTransit" ? "tr-dp-view" : undefined} variant="outline" size="sm" onClick={() => open(d)}>
                        {d.status === "due" ? t("deposit") : ta("view")}
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </Table>
            <MobileList>
              {list.map((d) => (
                <MobileRow
                  key={d.id}
                  icon="bank"
                  title={<bdi dir="ltr">{d.id}</bdi>}
                  sub={`${dayLine(d)} · ${money(d.amount, { whole: true })}`}
                  badge={<DepositStatusBadge status={d.status} />}
                  onClick={() => open(d)}
                  label={d.id}
                  flow={d.status === "due" ? "tr-dp-deposit" : d.status === "inTransit" ? "tr-dp-view" : undefined}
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
      {dlg?.kind === "record" && <RecordDepositDialog depositId={dlg.id} open onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg?.kind === "view" && <DepositDialog id={dlg.id} open onOpenChange={(o) => !o && setDlg(null)} />}
    </TreasuryFrame>
  )
}
