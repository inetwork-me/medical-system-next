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
import { TODAY } from "./data"
import { custodyLeft } from "./rules"
import { TreasuryFrame, treasuryCan } from "./frame"
import { Card, CodeLine, MobileList, MobileRow, Table, TD, Toolbar, downloadCsv, inPicker, num, useExported, usePicker, useTreasuryText } from "./parts"
import type { Custody, CustodyStatus } from "./cash-data"
import { custodyStatus, daysLate, remindCustody, useCustody, who } from "./cash-store"
import { CustodyDialog, GiveCustodyDialog } from "./cash-dialogs"

type Filter = "all" | "open" | "overdue" | "settled"
const FILTERS: Filter[] = ["all", "open", "overdue", "settled"]
const FIRST = 6
const TONE: Record<CustodyStatus, StatusTone> = { open: "info", due: "warning", overdue: "destructive", settled: "success" }
const ORDER: Record<CustodyStatus, number> = { overdue: 0, due: 1, open: 2, settled: 3 }

function CustodyStatusBadge({ c }: { c: Custody }) {
  const t = useTranslations("treasuryCash.custody.status")
  const { weekday } = useTreasuryText()
  const s = custodyStatus(c)
  return <StatusBadge tone={TONE[s]}>{s === "due" ? t("due", { day: weekday(c.due!) }) : t(s)}</StatusBadge>
}

/** Row 1 · Open custody · Due this week · Overdue · Settled this month. */
function Kpis({ list }: { list: Custody[] }) {
  const t = useTranslations("treasuryCash.custody.kpi")
  const { money, weekday } = useTreasuryText()
  const open = list.filter((c) => !c.settled)
  const due = list.filter((c) => custodyStatus(c) === "due")
  const over = list.filter((c) => custodyStatus(c) === "overdue")
  const settled = list.filter((c) => c.settled)
  const sum = (l: Custody[]) => l.reduce((n, c) => n + c.amount, 0)
  const firstDue = due.reduce<string | undefined>((m, c) => (!m || c.due! < m ? c.due : m), undefined)
  const late = over.reduce((m, c) => Math.max(m, daysLate(c)), 0)
  return (
    <div data-flow="tr-cu-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
      <StatCard icon="security-user" label={t("open")} value={money(sum(open), { whole: true })} delta={t("people", { n: new Set(open.map((c) => c.person)).size })} deltaTone="info" caption={t("who")} />
      <StatCard icon="clock" label={t("due")} value={num(due.length)} delta={due.length ? money(sum(due), { whole: true }) : undefined} deltaTone="warning" caption={firstDue ? t("byDay", { day: weekday(firstDue) }) : t("none")} />
      <StatCard icon="receipt-minus" label={t("overdue")} value={num(over.length)} delta={over.length ? money(sum(over), { whole: true }) : undefined} deltaTone="destructive" caption={over.length ? t("late", { n: late }) : t("onTime")} />
      <StatCard icon="tick-circle" label={t("settled")} value={num(settled.length)} delta={money(sum(settled), { whole: true })} deltaTone="success" caption={t("checked")} />
    </div>
  )
}

/** Treasury · Custody: cash held by staff until they settle it with receipts (give, remind, settle). */
export function CustodyTab() {
  const t = useTranslations("treasuryCash.custody")
  const ta = useTranslations("treasury.actions")
  const tt = useTranslations("treasuryCash.toast")
  const { b, money, date } = useTreasuryText()
  const exported = useExported()
  const picker = usePicker()
  const all = useCustody()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [extra, setExtra] = React.useState(0)
  const [dlg, setDlg] = React.useState<{ kind: "give" } | { kind: "custody"; id: string } | null>(null)
  const scoped = all.filter((c) => inPicker(picker, c.from))
  const query = q.trim().toLowerCase()
  const match = (c: Custody) => !query || [c.id, c.purpose.en, c.purpose.ar, who(c.person).name.en, who(c.person).name.ar].some((s) => s.toLowerCase().includes(query))
  const pass = (c: Custody) => {
    const s = custodyStatus(c)
    return filter === "all" || (filter === "open" && s !== "settled") || (filter === "overdue" && s === "overdue") || (filter === "settled" && s === "settled")
  }
  const rows = scoped
    .filter((c) => match(c) && pass(c))
    .sort((x, y) => ORDER[custodyStatus(x)] - ORDER[custodyStatus(y)] || (custodyStatus(x) === "settled" ? (y.settled ?? "").localeCompare(x.settled ?? "") : 0))
  const shown = Math.min(FIRST + extra, rows.length)
  const list = rows.slice(0, shown)
  const openN = scoped.filter((c) => !c.settled).length
  const overN = scoped.filter((c) => custodyStatus(c) === "overdue").length
  const label = (f: Filter) => (f === "open" ? (openN ? t("filter.open", { n: openN }) : t("filter.openNone")) : f === "overdue" ? (overN ? t("filter.overdue", { n: overN }) : t("filter.overdueNone")) : t(`filter.${f}`))
  const givenLine = (c: Custody) => (c.given === TODAY ? t("givenToday") : t("givenOn", { date: date(c.given) }))
  const statusLine = (c: Custody) => {
    const s = custodyStatus(c)
    if (s === "settled") return t("line.settledOn", { date: date(c.settled!) })
    if (s === "overdue") return t("line.late", { n: daysLate(c) })
    if (c.monthly) return t("line.monthly")
    if (c.given === TODAY && !c.receipts) return t("line.givenToday")
    if (c.receiptsUploaded) return t("line.uploaded")
    return c.receipts ? t("line.receipts", { n: c.receipts }) : t("line.noReceipts")
  }
  const remind = (c: Custody) => {
    const p = who(c.person)
    remindCustody(c.id)
    toast.success(tt("reminded", { name: b(p.first) }), { description: tt("remindText", { g: p.f ? "f" : "m", name: b(p.first), id: c.id }) })
  }
  /** Overdue → Remind; due this week → Settle; open and settled → View (the design's actions). */
  const act = (c: Custody) => {
    const s = custodyStatus(c)
    if (s === "overdue") return { label: t("remind", { g: who(c.person).f ? "f" : "m" }), run: () => remind(c) }
    if (s === "due" && treasuryCan("edit")) return { label: t("settle"), run: () => setDlg({ kind: "custody", id: c.id }) }
    return { label: ta("view"), run: () => setDlg({ kind: "custody", id: c.id }) }
  }
  const exportCsv = () => {
    downloadCsv("treasury-custody", [["Custody", "Person", "Purpose", "Given on", "Given", "Spent", "Left", "Status"], ...rows.map((c) => [c.id, who(c.person).name.en, c.purpose.en, c.given, c.amount, c.spent, custodyLeft(c.amount, c.spent), custodyStatus(c)])])
    exported()
  }
  const amt = (n: number) => money(n, { whole: n !== 0 })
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
            <Button data-flow="tr-cu-give" onClick={() => setDlg({ kind: "give" })}>
              <Icon name="add" size={18} />
              {t("give")}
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
          <div data-flow="tr-cu-filters" className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={(v) => (setFilter(v), setExtra(0))} aria-label={t("filterLabel")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: label(f) }))} />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table
              head={[t("col.person"), t("col.purpose"), t("col.given"), t("col.spent"), t("col.left"), t("col.status"), <span key="a" className="sr-only">{ta("open")}</span>]}
              cols={["w-[17%]", undefined, "w-[10%]", "w-[10%]", "w-[10%]", "w-[19%]", "w-[96px]"]}
            >
              {list.map((c) => {
                const p = who(c.person)
                const a = act(c)
                return (
                  <tr key={c.id}>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm text-foreground">{b(p.name)}</span>
                        <span className="truncate text-xs text-muted-foreground">{p.role ? b(p.role) : ""}</span>
                      </div>
                    </td>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm text-foreground">{b(c.purpose)}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          <CodeLine code={c.id}>{givenLine(c)}</CodeLine>
                        </span>
                      </div>
                    </td>
                    <td className={cn(TD, "whitespace-nowrap text-muted-foreground tabular-nums")}>{amt(c.amount)}</td>
                    <td className={cn(TD, "whitespace-nowrap text-muted-foreground tabular-nums")}>{amt(c.spent)}</td>
                    <td className={cn(TD, "whitespace-nowrap text-muted-foreground tabular-nums")}>{amt(custodyLeft(c.amount, c.spent))}</td>
                    <td className={TD}>
                      <div className="flex min-w-0 flex-col items-start gap-0.5">
                        <CustodyStatusBadge c={c} />
                        <span className="max-w-full truncate text-xs text-muted-foreground">{statusLine(c)}</span>
                      </div>
                    </td>
                    <td className={cn(TD, "text-end")}>
                      <Button data-flow={custodyStatus(c) === "due" ? "tr-cu-settle" : custodyStatus(c) === "overdue" ? "tr-cu-remind" : undefined} variant="outline" size="sm" onClick={a.run}>
                        {a.label}
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </Table>
            <MobileList>
              {list.map((c) => {
                const p = who(c.person)
                return (
                  <MobileRow
                    key={c.id}
                    icon="security-user"
                    title={b(p.name)}
                    sub={`${p.role ? b(p.role) : ""} · ${amt(custodyLeft(c.amount, c.spent))}`}
                    badge={<CustodyStatusBadge c={c} />}
                    onClick={() => setDlg({ kind: "custody", id: c.id })}
                    label={c.id}
                    flow={custodyStatus(c) === "due" ? "tr-cu-settle" : custodyStatus(c) === "overdue" ? "tr-cu-remind" : undefined}
                  />
                )
              })}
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
      {dlg?.kind === "give" && <GiveCustodyDialog open onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg?.kind === "custody" && <CustodyDialog id={dlg.id} open onOpenChange={(o) => !o && setDlg(null)} />}
    </TreasuryFrame>
  )
}
