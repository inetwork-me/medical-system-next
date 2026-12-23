"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LAST_MATCH, type TerminalMatch } from "./checks-data"
import { isMatched, matchNow, termDiff, useLastMatch, useTerminals } from "./checks-store"
import { DiffDialog, terminalNeedsCheck, useTerminalName } from "./checks-dialogs"
import { TreasuryFrame, treasuryCan } from "./frame"
import { round2 } from "./rules"
import { Card, CodeLine, MobileList, MobileRow, TD, Table, Toolbar, downloadCsv, inPicker, num, useExported, usePicker, useTreasuryText } from "./parts"

type Filter = "all" | "diffs" | "matched"

/** "TID 3412 0871" / "Geidea · TID 7720 114" / "Al Rajhi · SA03 ···· 4410". */
function useTerminalSub() {
  const t = useTranslations("treasuryChecks.recon")
  return (m: TerminalMatch) => (m.kind === "transfer" ? `${t("alRajhi")} · ${m.tid}` : m.provider === "Geidea" ? `Geidea · TID ${m.tid}` : `TID ${m.tid}`)
}
/** The sub-line in the table: the bank name stays in the page's direction, codes run left to right. */
function TerminalSub({ m }: { m: TerminalMatch }) {
  const t = useTranslations("treasuryChecks.recon")
  if (m.kind === "transfer")
    return (
      <>
        {t("alRajhi")} · <bdi dir="ltr">{m.tid}</bdi>
      </>
    )
  return <bdi dir="ltr">{m.provider === "Geidea" ? `Geidea · TID ${m.tid}` : `TID ${m.tid}`}</bdi>
}

/** Status: Matched (with the batch close or source), Check (payments not at the bank), Asked the bank. */
function StatusCell({ m }: { m: TerminalMatch }) {
  const t = useTranslations("treasuryChecks.recon")
  const matched = isMatched(m)
  const asked = m.resolution === "askBank"
  const sub = m.resolution
    ? t(`explained.${m.resolution}`)
    : matched
      ? m.closedAt
        ? t("closed", { time: m.closedAt })
        : t("fromBusiness")
      : t("notAtBank", { n: m.system.count - m.bank.count })
  return (
    <div className="flex min-w-0 flex-col items-start gap-0.5">
      <StatusBadge tone={matched ? "success" : asked ? "info" : "destructive"}>{t(`status.${matched ? "matched" : asked ? "askedBank" : "check"}`)}</StatusBadge>
      <span className="max-w-full truncate text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}

/** Difference: "SAR 0.00" in success, "−SAR 120" in destructive. */
function DiffCell({ m }: { m: TerminalMatch }) {
  const { money, signed } = useTreasuryText()
  const d = termDiff(m)
  return (
    <StatusBadge tone={d === 0 ? "success" : "destructive"}>
      <bdi>{d === 0 ? money(0) : signed(d)}</bdi>
    </StatusBadge>
  )
}

/** Reconciliation: each card machine and the bank transfers, system against the bank's settlement file, per day. */
export function ReconciliationTab() {
  const t = useTranslations("treasuryChecks.recon")
  const tt = useTranslations("treasuryChecks.toast")
  const ta = useTranslations("treasury.actions")
  const { money, treasuryShort } = useTreasuryText()
  const exported = useExported()
  const picker = usePicker()
  const all = useTerminals()
  const lastMatch = useLastMatch() ?? LAST_MATCH
  const nameOf = useTerminalName()
  const subOf = useTerminalSub()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [open, setOpen] = React.useState<TerminalMatch | null>(null)

  const picked = all.filter((m) => inPicker(picker, m.treasury))
  const machines = picked.filter((m) => m.kind !== "transfer")
  const matched = picked.filter(isMatched)
  const diffs = picked.filter((m) => !isMatched(m))
  const firstDiff = diffs[0]
  const query = q.trim().toLowerCase()
  const rows = picked.filter(
    (m) => (!query || [nameOf(m), m.tid, subOf(m)].some((v) => v.toLowerCase().includes(query))) && (filter === "all" || (filter === "diffs" ? !isMatched(m) : isMatched(m)))
  )
  const exportCsv = () => {
    downloadCsv(t("exportName"), [["Terminal", "TID", "System", "Bank", "Difference", "Payments"], ...rows.map((m) => [nameOf(m), m.tid, m.system.total, m.bank.total, termDiff(m), m.system.count])])
    exported()
  }
  const match = () => {
    const at = matchNow()
    toast.success(tt("matched"), { description: tt("matchedText", { n: all.length }) })
    return at
  }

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
          <Button data-flow="tr-rc-match" onClick={match}>
            <Icon name="tick-circle" size={18} />
            {t("matchNow")}
          </Button>
        </>
      }
    >
      <Toolbar />
      <div data-flow="tr-rc-kpis" className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6">
        <StatCard
          icon="card-pos"
          label={t("kpi.machines")}
          value={num(machines.length)}
          delta={t("kpi.allOnline")}
          deltaTone="success"
          caption={t("kpi.machinesCaption", { mada: machines.filter((m) => m.provider === "mada").length, geidea: machines.filter((m) => m.provider === "Geidea").length })}
        />
        <StatCard
          icon="tick-circle"
          label={t("kpi.matched")}
          value={num(matched.length)}
          delta={money(round2(matched.reduce((n, m) => n + m.system.total, 0)), { whole: true })}
          deltaTone="success"
          caption={t("kpi.matchedCaption")}
        />
        <StatCard
          icon="receipt-minus"
          label={t("kpi.diffs")}
          value={num(diffs.length)}
          delta={diffs.length ? money(round2(diffs.reduce((n, m) => n + Math.abs(termDiff(m)), 0)), { whole: true }) : undefined}
          deltaTone="destructive"
          caption={firstDiff ? nameOf(firstDiff) : t("kpi.diffsNone")}
        />
        <StatCard
          icon="bank"
          label={t("kpi.settlement")}
          value={t("kpi.tomorrow")}
          delta={t("kpi.madaNext")}
          deltaTone="info"
          caption={t("kpi.expected", { amount: money(round2(machines.reduce((n, m) => n + m.system.total, 0)), { whole: true }) })}
        />
      </div>
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div data-flow="tr-rc-filters" className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented
              size="sm"
              value={filter}
              onValueChange={setFilter}
              aria-label={t("filter.label")}
              className="*:h-6 max-xl:min-w-max"
              options={[
                { value: "all", label: t("filter.all") },
                { value: "diffs", label: diffs.length ? t("filter.diffs", { n: diffs.length }) : t("filter.diffsNone") },
                { value: "matched", label: t("filter.matched") },
              ]}
            />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table
              head={[t("col.terminal"), t("col.system"), t("col.bank"), t("col.difference"), t("col.payments"), t("col.status"), <span key="a" className="sr-only">{ta("view")}</span>]}
              cols={[undefined, "w-[11%]", "w-[11%]", "w-[11%]", "w-[9%]", "w-[19%]", "w-[96px]"]}
            >
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-foreground">{nameOf(m)}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        <TerminalSub m={m} />
                      </span>
                    </div>
                  </td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{money(m.system.total, { whole: true })}</td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{money(m.bank.total, { whole: true })}</td>
                  <td className={TD}>
                    <DiffCell m={m} />
                  </td>
                  <td className={cn(TD, "tabular-nums text-muted-foreground")}>{num(m.system.count)}</td>
                  <td className={TD}>
                    <StatusCell m={m} />
                  </td>
                  <td className={cn(TD, "text-end")}>
                    <Button data-flow={terminalNeedsCheck(m) ? "tr-rc-check" : undefined} variant="outline" size="sm" onClick={() => setOpen(m)}>
                      {terminalNeedsCheck(m) ? t("check") : ta("view")}
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <MobileList>
              {rows.map((m) => (
                <MobileRow
                  key={m.id}
                  icon="card-pos"
                  tone={isMatched(m) ? "accent" : "destructive"}
                  title={nameOf(m)}
                  sub={<CodeLine code={subOf(m)}>{money(m.system.total, { whole: true })}</CodeLine>}
                  badge={
                    <StatusBadge tone={isMatched(m) ? "success" : m.resolution === "askBank" ? "info" : "destructive"}>
                      {t(`status.${isMatched(m) ? "matched" : m.resolution === "askBank" ? "askedBank" : "check"}`)}
                    </StatusBadge>
                  }
                  onClick={() => setOpen(m)}
                  label={`${nameOf(m)} · ${treasuryShort(m.treasury)}`}
                  flow={terminalNeedsCheck(m) ? "tr-rc-check" : undefined}
                />
              ))}
            </MobileList>
            <footer className="text-xs text-muted-foreground" aria-live="polite">
              {t("footer", { n: num(picked.length), time: lastMatch })}
            </footer>
          </>
        )}
      </Card>
      {open && <DiffDialog terminal={open} onOpenChange={(o) => !o && setOpen(null)} />}
    </TreasuryFrame>
  )
}
