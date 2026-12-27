"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import {
  exportTreasuryReconciliation,
  listTreasuryReconciliation,
  matchTreasuryReconciliation,
  type ApiTreasuryBankAccount,
  type ApiTreasuryRecon,
  type ApiTreasuryReconFilter,
  type ApiTreasuryReconList,
  type ApiTreasuryReconMeta,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { treasuryCan } from "./frame"
import { clock, riyadhToday, riyals, ToolbarLive, TreasuryFrameLive, treasuryHome, useLivePicker, useLiveText, useTreasuryLookups } from "./live-parts"
import { Card, MobileList, MobileRow, num, Table, TD, useExported } from "./parts"
import { openDiff, settledRow, useReconText } from "./reconciliation-text"

/** The dialog loads when one is opened first. */
const ReconciliationDialogLive = dynamic(() => import("./reconciliation-dialogs-live").then((m) => m.ReconciliationDialogLive), { ssr: false })

const FILTERS: ApiTreasuryReconFilter[] = ["all", "diffs", "matched"]
const NO_ACCOUNTS: ApiTreasuryBankAccount[] = []

/* ------------------------------------------------------------------ data */

type Phase = "loading" | "ready" | "error"

/** The rows for a treasury, a filter and a search (the search waits 250 ms after the last key). A newer request cancels the older one. */
function useRecon(treasury: number | null, filter: ApiTreasuryReconFilter, q: string) {
  const [view, setView] = React.useState<ApiTreasuryReconList | null>(null)
  const [phase, setPhase] = React.useState<Phase>("loading")
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    const timer = window.setTimeout(
      () => {
        setPhase((p) => (p === "ready" ? p : "loading"))
        listTreasuryReconciliation({ treasury, filter, q }, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView(res)
            setPhase("ready")
          },
          () => {
            if (!c.signal.aborted) setPhase("error")
          }
        )
      },
      q ? 250 : 0
    )
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [treasury, filter, q, tick])
  return { view, phase, reload: () => setTick((n) => n + 1) }
}

/* ------------------------------------------------------------------ tiles */

type Names = ReturnType<typeof useReconText>

/** Card machines, Matched today, Differences and Bank settlement. Whether a machine is online and when the bank settles come from outside services, so those say so and show no figure. */
function KpisLive({ tiles, nameOf }: { tiles: ApiTreasuryReconMeta["tiles"] | null; nameOf: Names["nameOf"] }) {
  const t = useTranslations("treasuryChecks.recon")
  const ta = useTranslations("common.availability")
  const { sar } = useLiveText()
  const grid = "grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6"
  if (!tiles)
    return (
      <div role="status" aria-busy className={grid}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[166px] w-full rounded-xl" />
        ))}
      </div>
    )
  const { machines, matched, differences: diffs } = tiles
  const kinds = (["mada", "cards"] as const).filter((k) => machines[k] > 0).map((k) => `${num(machines[k])} ${t(`kind.${k}`)}`)
  return (
    <div className={grid}>
      <StatCard icon="card-pos" label={t("kpi.machines")} value={num(machines.count)} delta={t("kpi.allOnline")} deltaTone="neutral" caption={[...kinds, ta("thirdParty")].join(" · ")} />
      <StatCard icon="tick-circle" label={t("kpi.matched")} value={num(matched.count)} delta={sar(matched.amount)} deltaTone="success" caption={t("kpi.matchedCaption")} />
      <StatCard
        icon="receipt-minus"
        label={t("kpi.diffs")}
        value={num(diffs.count)}
        delta={diffs.count ? sar(diffs.amount) : undefined}
        deltaTone="destructive"
        caption={diffs.first ? nameOf(diffs.first) : t("kpi.diffsNone")}
      />
      <StatCard icon="bank" label={t("kpi.settlement")} value="—" delta={t("kpi.madaNext")} deltaTone="neutral" caption={ta("thirdParty")} />
    </div>
  )
}

/* ------------------------------------------------------------------ rows */

const TONE: Record<"matched" | "check" | "askedBank", StatusTone> = { matched: "success", check: "destructive", askedBank: "info" }
const badgeOf = (r: ApiTreasuryRecon) => (settledRow(r) ? "matched" : r.status === "asked_bank" ? "askedBank" : "check")

function ReconBadge({ row }: { row: ApiTreasuryRecon }) {
  const t = useTranslations("treasuryChecks.recon.status")
  if (!row.status) return <span className="text-sm text-muted-foreground">—</span>
  return <StatusBadge tone={TONE[badgeOf(row)]}>{t(badgeOf(row))}</StatusBadge>
}

/** The line under the status. When a machine closed its batch is not known here. */
function useStatusLine() {
  const t = useTranslations("treasuryChecks.recon")
  const ta = useTranslations("common.availability")
  return (r: ApiTreasuryRecon) => {
    if (r.reason === "declined") return t("explained.declined")
    if (r.reason === "charged_twice") return t("explained.chargedTwice")
    if (r.reason === "ask_bank") return t("explained.askBank")
    if (r.status === "matched") return r.source === "transfer" ? t("fromBusiness") : `${t("closed", { time: "" }).trim()} · ${ta("thirdParty")}`
    const less = r.bank ? r.system.count - r.bank.count : 0
    return r.status === "open" && less > 0 ? t("notAtBank", { n: less }) : null
  }
}

function DiffCell({ row }: { row: ApiTreasuryRecon }) {
  const { money, signed } = useLiveText()
  const d = openDiff(row)
  if (d === null) return <span className="text-sm text-muted-foreground">—</span>
  return (
    <StatusBadge tone={d === 0 ? "success" : "destructive"}>
      <bdi>{d === 0 ? money(0) : signed(riyals(d))}</bdi>
    </StatusBadge>
  )
}

/** Something waits for this person: the bank's figures, or what happened with a difference. */
const needsCheck = (r: ApiTreasuryRecon) => treasuryCan("edit") && r.source !== "no-machine" && (r.status === null || r.status === "open")

function Rows({ rows, names, onOpen }: { rows: ApiTreasuryRecon[]; names: Names; onOpen: (r: ApiTreasuryRecon) => void }) {
  const t = useTranslations("treasuryChecks.recon")
  const ta = useTranslations("treasury.actions")
  const { sar } = useLiveText()
  const line = useStatusLine()
  const action = (r: ApiTreasuryRecon) => (needsCheck(r) ? t("check") : ta("view"))
  const sub = (r: ApiTreasuryRecon) => {
    const { code, text } = names.subOf(r)
    return (
      <>
        {code && <bdi dir="ltr">{code}</bdi>}
        {code && text && " · "}
        {text}
      </>
    )
  }
  return (
    <>
      <Table
        head={[t("col.terminal"), t("col.system"), t("col.bank"), t("col.difference"), t("col.payments"), t("col.status"), <span key="a" className="sr-only">{ta("view")}</span>]}
        cols={[undefined, "w-[11%]", "w-[11%]", "w-[11%]", "w-[9%]", "w-[19%]", "w-[96px]"]}
      >
        {rows.map((r) => (
          <tr key={`${r.source}|${r.day}`}>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{names.nameOf(r)}</span>
                <span className="truncate text-xs text-muted-foreground">{sub(r)}</span>
              </div>
            </td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{sar(r.system.total)}</td>
            <td className={cn(TD, "whitespace-nowrap tabular-nums text-muted-foreground")}>{r.bank ? sar(r.bank.total) : "—"}</td>
            <td className={TD}>
              <DiffCell row={r} />
            </td>
            <td className={cn(TD, "tabular-nums text-muted-foreground")}>{num(r.system.count)}</td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col items-start gap-0.5">
                <ReconBadge row={r} />
                {line(r) && <span className="max-w-full text-xs text-muted-foreground">{line(r)}</span>}
              </div>
            </td>
            <td className={cn(TD, "text-end")}>
              <Button variant="outline" size="sm" onClick={() => onOpen(r)}>
                {action(r)}
              </Button>
            </td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {rows.map((r) => (
          <MobileRow
            key={`${r.source}|${r.day}`}
            icon="card-pos"
            tone={r.status && !settledRow(r) ? "destructive" : "accent"}
            title={names.nameOf(r)}
            sub={
              <>
                {sar(r.system.total)} · {sub(r)}
              </>
            }
            badge={
              <span className="flex flex-col items-end gap-1">
                <ReconBadge row={r} />
                {r.status && !settledRow(r) && <DiffCell row={r} />}
              </span>
            }
            onClick={() => onOpen(r)}
            label={`${names.nameOf(r)} · ${action(r)}`}
          />
        ))}
      </MobileList>
    </>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Treasury > Reconciliation on the real API: today's card machines and transfers, and the differences of earlier days nobody explained yet. The bank's
 * figures are the ones a person typed; no bank and no machine is connected.
 */
export function ReconciliationTabLive() {
  const t = useTranslations("treasuryChecks.recon")
  const tv = useTranslations("treasuryChecks.recon.live")
  const tt = useTranslations("treasuryChecks.toast")
  const ta = useTranslations("treasury.actions")
  const tl = useTranslations("treasury.live")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const tav = useTranslations("common.availability")
  const { locale } = useLiveText()
  const dates = useDates()
  const exported = useExported()
  const { lookups, reloadLookups } = useTreasuryLookups()
  const [treasury, setTreasury] = useLivePicker(lookups)
  const [filter, setFilter] = React.useState<ApiTreasuryReconFilter>("all")
  const [q, setQ] = React.useState("")
  const [opened, setOpened] = React.useState<ApiTreasuryRecon | null>(null)
  const [matching, setMatching] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  usePageTitle({ title: tp("reconciliation"), mobileTitle: true, crumbs: [{ label: tn("treasury"), href: treasuryHome() }] })
  const term = q.trim()
  const { view, phase, reload } = useRecon(treasury, filter, term)
  const meta = view?.meta ?? null
  const names = useReconText(lookups?.bank_accounts ?? NO_ACCOUNTS)

  const reloadAll = () => {
    reload()
    if (!lookups) reloadLookups()
  }

  const match = () => {
    if (matching) return
    setMatching(true)
    matchTreasuryReconciliation().then(
      ({ data }) => {
        setMatching(false)
        if (data.checked === 0) return toast.warning(tv("nothing"), { description: tv("nothingText") })
        toast.success(tt("matched"), { description: `${tt("matchedText", { n: data.checked })} · ${tav("thirdParty")}` })
        reload()
      },
      () => {
        setMatching(false)
        toast.error(tv("matchFailed"), { description: tl("errorText"), retry: match })
      }
    )
  }

  const exportCsv = () => {
    if (exporting) return
    setExporting(true)
    exportTreasuryReconciliation({ treasury, filter, q: term }, locale).then(
      (file) => {
        setExporting(false)
        saveBlob(file, t("exportName"))
        exported()
      },
      () => {
        setExporting(false)
        toast.error(tl("exportFailed"), { description: tl("errorText"), retry: exportCsv })
      }
    )
  }

  const last = meta?.last_match_at ?? null
  const lastTime = last === null ? "—" : last.slice(0, 10) === riyadhToday() ? clock(last) : tl("openedOn", { time: clock(last), date: dates.dayMonth(last) })
  const diffs = meta?.counts.diffs ?? 0
  return (
    <TreasuryFrameLive
      tabs={lookups?.tabs}
      actions={
        <>
          {treasuryCan("export") && (
            <Button variant="outline" onClick={exportCsv} loading={exporting}>
              {!exporting && <Icon name="export" size={18} />}
              {ta("export")}
            </Button>
          )}
          {treasuryCan("edit") && (
            <Button onClick={match} loading={matching}>
              {!matching && <Icon name="tick-circle" size={18} />}
              {t("matchNow")}
            </Button>
          )}
        </>
      }
    >
      <ToolbarLive treasuries={lookups?.treasuries ?? []} value={treasury} onChange={setTreasury} />
      {(meta || phase !== "error") && <KpisLive tiles={meta?.tiles ?? null} nameOf={names.nameOf} />}
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented
              size="sm"
              value={filter}
              onValueChange={setFilter}
              aria-label={t("filter.label")}
              className="*:h-6 max-xl:min-w-max"
              options={FILTERS.map((f) => ({ value: f, label: f === "diffs" ? (diffs ? t("filter.diffs", { n: diffs }) : t("filter.diffsNone")) : t(`filter.${f}`) }))}
            />
          </div>
        </div>
        {phase === "error" ? (
          <EmptyState
            icon="card-pos"
            title={tv("errorTitle")}
            description={tl("errorText")}
            className="py-12"
            actions={
              <Button variant="outline" onClick={reloadAll}>
                {tl("retry")}
              </Button>
            }
          />
        ) : !view || phase === "loading" ? (
          <div role="status" aria-busy className="flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : view.data.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Rows rows={view.data} names={names} onOpen={setOpened} />
            <footer className="text-xs text-muted-foreground" aria-live="polite">
              {t("footer", { n: num(view.meta.counts.all), time: lastTime })}
            </footer>
          </>
        )}
      </Card>
      {opened && <ReconciliationDialogLive key={`${opened.source}|${opened.day}`} row={opened} name={names.nameOf(opened)} onOpenChange={(o) => !o && setOpened(null)} onSaved={reload} />}
    </TreasuryFrameLive>
  )
}
