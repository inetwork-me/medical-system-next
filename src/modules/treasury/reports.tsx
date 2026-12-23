"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link, useRouter } from "@/i18n/navigation"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { builderHref } from "@/modules/reports/href"
import { TODAY } from "./data"
import { REPORTS, type ReportArea, type TreasuryReport } from "./checks-data"
import { TreasuryFrame, ledgerHref } from "./frame"
import { personOf, useAllExports } from "./ledger/store"
import { defaultPeriod, periodText } from "./ledger/format"
import { Card, MobileList, MobileRow, TD, Table, downloadCsv, num, useTreasuryText } from "./parts"

type Filter = "all" | ReportArea | "scheduled"
const AREA_TONE: Record<ReportArea, StatusTone> = { treasury: "info", bank: "neutral", collections: "warning" }

/**
 * Reports library: 12 treasury reports. Open runs the report for today and downloads it (the same run the Reports
 * module schedules); New report opens the Reports module's builder. Both builder links hide when the branch has no
 * Reports module.
 */
export function ReportsTab() {
  const t = useTranslations("treasuryChecks.rep")
  const tt = useTranslations("treasuryChecks.toast")
  const { b, date, locale } = useTreasuryText()
  const tl = useTranslations("treasury.ledger.reports")
  const router = useRouter()
  // v15.1: with the Ledger on, the general ledger is a report (scheduled monthly), and every ledger export is kept here.
  const ledgerOn = isTabEnabled("treasury", "ledger")
  const exportsList = useAllExports()
  const ledgerReports: TreasuryReport[] = ledgerOn
    ? [
        { id: "ledger", name: { en: tl("name"), ar: tl("name") }, desc: { en: tl("desc"), ar: tl("desc") }, area: "treasury", lastRun: { date: TODAY }, schedule: { freq: "monthly", at: { en: "1st", ar: "يوم 1" } } },
        ...exportsList.map((x): TreasuryReport => {
          const v = { accounts: x.accounts.length > 3 ? `${x.accounts[0]}–${x.accounts[x.accounts.length - 1]}` : x.accounts.join(", "), month: periodText(x.period, locale).month }
          const d = { format: x.format.toUpperCase(), code: x.code, by: b(personOf(x.by).name) }
          return { id: `ledger:${x.code}`, name: { en: tl("copy", v), ar: tl("copy", v) }, desc: { en: tl("copyDesc", d), ar: tl("copyDesc", d) }, area: "treasury", lastRun: x.at.slice(0, 10) === TODAY ? { today: x.at.slice(11) } : { date: x.at.slice(0, 10) }, schedule: null }
        }),
      ]
    : []
  const periodOfCopy = (id: string) => exportsList.find((x) => `ledger:${x.code}` === id)
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const reportsOn = isModuleEnabled("reports")
  const query = q.trim().toLowerCase()
  const all = [...ledgerReports, ...REPORTS]
  const rows = all.filter(
    (r) =>
      (!query || [r.name.en, r.name.ar, r.desc.en, r.desc.ar].some((v) => v.toLowerCase().includes(query))) &&
      (filter === "all" || (filter === "scheduled" ? !!r.schedule : r.area === filter))
  )
  const scheduled = all.filter((r) => r.schedule).length
  const lastRun = (r: TreasuryReport) => (r.lastRun.today ? t("todayAt", { time: r.lastRun.today }) : date(r.lastRun.date ?? TODAY))
  const scheduleBadge = (r: TreasuryReport) => (
    <StatusBadge tone={r.schedule ? "success" : "neutral"}>{r.schedule ? t(`schedule.${r.schedule.freq}`, { at: b(r.schedule.at) }) : t("schedule.none")}</StatusBadge>
  )
  const areaBadge = (r: TreasuryReport) => <StatusBadge tone={AREA_TONE[r.area]}>{t(`area.${r.area}`)}</StatusBadge>
  const open = (r: TreasuryReport) => {
    if (r.id.startsWith("ledger")) {
      const copy = periodOfCopy(r.id)
      return router.push(ledgerHref(copy?.accounts[0] ?? "1101", copy?.period ?? defaultPeriod()))
    }
    downloadCsv(`${r.id}-${TODAY}.csv`, [["Report", "Area", "Date"], [r.name.en, r.area, TODAY]])
    toast.success(tt("reportReady"), { description: tt("reportReadyText", { name: b(r.name) }) })
  }

  return (
    <TreasuryFrame
      actions={
        reportsOn && (
          <Button data-flow="tr-rp-new" asChild>
            <Link href={builderHref()}>
              <Icon name="add" size={18} />
              {t("newReport")}
            </Link>
          </Button>
        )
      }
    >
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input data-flow="tr-rp-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented
              size="sm"
              value={filter}
              onValueChange={setFilter}
              aria-label={t("filter.label")}
              className="*:h-6 max-xl:min-w-max"
              options={(["all", "treasury", "bank", "collections", "scheduled"] as Filter[]).map((f) => ({ value: f, label: t(`filter.${f}`) }))}
            />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table head={[t("col.report"), t("col.area"), t("col.lastRun"), t("col.schedule"), <span key="a" className="sr-only">{t("open")}</span>]} cols={[undefined, "w-[13%]", "w-[13%]", "w-[18%]", "w-[96px]"]}>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-foreground">{b(r.name)}</span>
                      <span className="truncate text-xs text-muted-foreground">{b(r.desc)}</span>
                    </div>
                  </td>
                  <td className={TD}>{areaBadge(r)}</td>
                  <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{lastRun(r)}</td>
                  <td className={TD}>{scheduleBadge(r)}</td>
                  <td className={cn(TD, "text-end")}>
                    <Button data-flow="tr-rp-open" variant="outline" size="sm" onClick={() => open(r)}>
                      {t("open")}
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <MobileList>
              {rows.map((r) => (
                <MobileRow
                  key={r.id}
                  icon="receipt-text"
                  title={b(r.name)}
                  sub={b(r.desc)}
                  badge={
                    <span className="flex flex-wrap gap-1.5">
                      {areaBadge(r)}
                      {scheduleBadge(r)}
                    </span>
                  }
                  onClick={() => open(r)}
                  label={b(r.name)}
                  flow="tr-rp-open"
                />
              ))}
            </MobileList>
            <footer className="text-xs text-muted-foreground">{t("footer", { n: num(all.length), s: num(scheduled) })}</footer>
          </>
        )}
      </Card>
    </TreasuryFrame>
  )
}
