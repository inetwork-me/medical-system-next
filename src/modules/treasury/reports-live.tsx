"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import {
  getTreasuryLedgerFile,
  getTreasuryReportFile,
  getTreasuryReportRun,
  listTreasuryReports,
  type ApiTreasuryReportArea,
  type ApiTreasuryReportCopy,
  type ApiTreasuryReportFile,
  type ApiTreasuryReportList,
  type ApiTreasuryReportRow,
} from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { Link, useRouter } from "@/i18n/navigation"
import { saveBlob } from "@/lib/export/files"
import type { Bi } from "@/lib/mock/bi"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { builderHref } from "@/modules/reports/href"
import { weekdayName } from "@/modules/reports/library-live"
import { ledgerHref, treasuryCan } from "./frame"
import { periodText } from "./ledger/format"
import { clock, riyadhToday, TreasuryFrameLive, treasuryHome, useLiveText, useTreasuryLookups } from "./live-parts"
import { Card, MobileList, MobileRow, num, Table, TD } from "./parts"

/** The dialog loads when a report is opened first. */
const RunReportLive = dynamic(() => import("./report-dialog-live").then((m) => m.RunReportLive), { ssr: false })

type Filter = "all" | ApiTreasuryReportArea | "scheduled"
const FILTERS: Filter[] = ["all", "treasury", "bank", "collections", "scheduled"]
const AREA_TONE: Record<ApiTreasuryReportArea, StatusTone> = { treasury: "info", bank: "neutral", collections: "warning" }
/** The account the general ledger opens on: the main treasury. */
const MAIN_TREASURY = "1101"
/** How often a queued report is asked for, and how many times before the page stops asking. */
const POLL_MS = 4000
const POLLS = 90

/** A line of the list, whatever it stands for. `open` is null while the file is still made; `missing` when there is no file to download. */
type Row = { id: string; name: Bi; desc: Bi; area: ApiTreasuryReportArea; at: string | null; schedule: ApiTreasuryReportRow["schedule"]; open: (() => void) | null; missing?: boolean }

function useReports() {
  const [list, setList] = React.useState<ApiTreasuryReportList | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    listTreasuryReports(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setList(res.data)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [tick])
  return {
    list,
    failed: failed && !list,
    reload: () => {
      setFailed(false)
      setTick((n) => n + 1)
    },
  }
}

/** Asks for the oldest queued file until the queue is done with it, then says so. */
function useQueuedFile(files: ApiTreasuryReportFile[] | undefined, onDone: (run: ApiTreasuryReportFile) => void) {
  const waiting = files?.filter((f) => f.status === "queued").at(-1)?.id ?? null
  const done = React.useEffectEvent(onDone)
  React.useEffect(() => {
    if (waiting === null) return
    const c = new AbortController()
    let timer = 0
    let asked = 0
    const ask = () => {
      timer = window.setTimeout(() => {
        asked += 1
        getTreasuryReportRun(waiting, c.signal).then(
          ({ data }) => {
            if (c.signal.aborted) return
            if (data.status !== "queued") done(data)
            else if (asked < POLLS) ask()
          },
          () => {
            if (!c.signal.aborted && asked < POLLS) ask()
          }
        )
      }, POLL_MS)
    }
    ask()
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [waiting])
}

/**
 * Treasury > Reports on the real API. Open asks for the treasury and the days, the queue makes the report and it downloads; a large one joins the list.
 * With the Ledger tab on, the general ledger and its kept exports are in the list as well. Without the Export permission the list only reads.
 */
export function ReportsTabLive() {
  const t = useTranslations("treasuryChecks.rep")
  const tt = useTranslations("treasuryChecks.toast")
  const tg = useTranslations("treasury.ledger.reports")
  const tl = useTranslations("treasury.live")
  const tc = useTranslations("common.availability")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const { ar, b, locale } = useLiveText()
  const dates = useDates()
  const router = useRouter()
  const { lookups, reloadLookups } = useTreasuryLookups()
  const { list, failed, reload } = useReports()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [running, setRunning] = React.useState<ApiTreasuryReportRow | null>(null)
  usePageTitle({ title: tp("reports"), mobileTitle: true, crumbs: [{ label: tn("treasury"), href: treasuryHome() }] })

  const canOpen = treasuryCan("export")
  const canBuild = isModuleEnabled("reports") && isTabEnabled("reports", "library") && holdsPermission("reports.report.create")
  const today = riyadhToday()

  /** "2 Dec", with the year when it is not this one. */
  const day = (iso: string) => `${dates.dayMonth(iso.slice(0, 10))}${dates.year(iso.slice(0, 10)) === dates.year(today) ? "" : ` ${dates.year(iso.slice(0, 10))}`}`
  const span = (f: ApiTreasuryReportFile) => (f.from === f.to ? day(f.from) : `${day(f.from)} – ${day(f.to)}`)
  const byOf = (p: { name_en: string | null; name_ar: string | null }) => (ar ? p.name_ar || p.name_en : p.name_en || p.name_ar) || "—"
  /** A text of the screen as a name in both languages, so it is searched and printed like the others. */
  const own = (s: string): Bi => ({ en: s, ar: s })

  const download = (name: string, files: () => Promise<{ blob: Blob; as: string }[]>) => {
    files().then(
      (got) => {
        for (const f of got) saveBlob(f.blob, f.as)
        toast.success(tt("reportReady"), { description: tt("reportReadyText", { name }) })
      },
      () => {
        toast.error(t("run.downloadFailed"), { description: tl("errorText"), retry: () => download(name, files) })
      }
    )
  }
  const downloadFile = (f: ApiTreasuryReportFile) => download(b(f.name), async () => [{ blob: await getTreasuryReportFile(f.id), as: `${f.key}-${f.from === f.to ? f.from : `${f.from}-${f.to}`}.csv` }])
  const openCopy = (c: ApiTreasuryReportCopy, name: string) =>
    download(name, () => Promise.all(c.languages.map(async (lang) => ({ blob: await getTreasuryLedgerFile(c.code, lang), as: `general-ledger-${c.month}-${c.code}-${lang}.csv` }))))
  const openReport = (r: ApiTreasuryReportRow) => {
    if (!lookups) reloadLookups()
    setRunning(r)
  }

  useQueuedFile(list?.files, (run) => {
    reload()
    if (run.status === "ready") toast.success(tt("reportReady"), { description: `${b(run.name)} · ${span(run)}`, action: { label: t("open"), onClick: () => downloadFile(run) } })
    else toast.error(t("run.failed"), { description: `${b(run.name)} · ${span(run)}`, retry: () => setRunning(list?.reports.find((r) => r.key === run.key) ?? null) })
  })

  const copies = list?.ledger?.exports ?? []
  const all: Row[] = !list
    ? []
    : [
        ...(list.ledger
          ? [{ id: "ledger", name: own(tg("name")), desc: own(tg("desc")), area: "treasury" as const, at: copies[0]?.at ?? null, schedule: null, open: () => router.push(ledgerHref(MAIN_TREASURY, lastMonth(today))) }]
          : []),
        ...copies.map((c): Row => {
          const accounts = c.accounts.length > 3 ? `${c.accounts[0]}–${c.accounts[c.accounts.length - 1]}` : c.accounts.join(", ")
          const name = tg("copy", { accounts, month: periodText(c.month, locale).month })
          // A print is drawn in the browser and its file is not kept, so there is nothing to download again.
          const kept = c.format === "csv"
          return { id: `ledger:${c.code}`, name: own(name), desc: own(tg("copyDesc", { format: c.format.toUpperCase(), code: c.code, by: byOf(c.by) })), area: "treasury", at: c.at, schedule: null, open: kept ? () => openCopy(c, name) : null, missing: !kept }
        }),
        ...list.files.map(
          (f): Row => ({
            id: `file:${f.id}`,
            name: own(`${b(f.name)} · ${span(f)}`),
            desc: own(f.status === "ready" ? `CSV · ${byOf(f.by)}` : t("run.queued")),
            area: list.reports.find((r) => r.key === f.key)?.area ?? "treasury",
            at: f.at,
            schedule: null,
            open: f.status === "ready" ? () => downloadFile(f) : null,
          })
        ),
        ...list.reports.map((r): Row => ({ id: r.key, name: r.name, desc: r.description, area: r.area, at: r.last_run_at, schedule: r.schedule, open: () => openReport(r) })),
      ]
  const query = q.trim().toLowerCase()
  const rows = all.filter(
    (r) =>
      (!query || [r.name.en, r.name.ar, r.desc.en, r.desc.ar].some((v) => v.toLowerCase().includes(query))) &&
      (filter === "all" || (filter === "scheduled" ? r.schedule !== null : r.area === filter))
  )
  const scheduled = all.filter((r) => r.schedule).length

  const lastRun = (r: Row) => (r.at === null ? "—" : r.at.slice(0, 10) === today ? t("todayAt", { time: clock(r.at) }) : day(r.at))
  const at = (s: NonNullable<Row["schedule"]>) => (s.frequency === "daily" ? s.time : s.frequency === "weekly" ? weekdayName(s.day, locale) : t("schedule.dayOfMonth", { n: s.day }))
  const scheduleBadge = (r: Row) => <StatusBadge tone={r.schedule ? "success" : "neutral"}>{r.schedule ? t(`schedule.${r.schedule.frequency}`, { at: at(r.schedule) }) : t("schedule.none")}</StatusBadge>
  const areaBadge = (r: Row) => <StatusBadge tone={AREA_TONE[r.area]}>{t(`area.${r.area}`)}</StatusBadge>
  const head = [t("col.report"), t("col.area"), t("col.lastRun"), t("col.schedule")]

  return (
    <TreasuryFrameLive
      tabs={lookups?.tabs}
      actions={
        canBuild && (
          <Button asChild>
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
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter.label")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: t(`filter.${f}`) }))} />
          </div>
        </div>
        {failed ? (
          <EmptyState
            icon="receipt-text"
            title={t("run.listFailed")}
            description={tl("errorText")}
            className="py-12"
            actions={
              <Button
                variant="outline"
                onClick={() => {
                  reload()
                  reloadLookups()
                }}
              >
                {tl("retry")}
              </Button>
            }
          />
        ) : !list ? (
          <div role="status" aria-busy className="flex flex-col gap-2">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Table
              head={canOpen ? [...head, <span key="a" className="sr-only">{t("open")}</span>] : head}
              cols={canOpen ? [undefined, "w-[13%]", "w-[13%]", "w-[18%]", "w-[96px]"] : [undefined, "w-[13%]", "w-[13%]", "w-[18%]"]}
            >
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
                  {canOpen && (
                    <td className={cn(TD, "text-end")}>
                      {r.missing ? (
                        <UnavailableTip>
                          <Button variant="outline" size="sm" disabled>
                            {t("open")}
                          </Button>
                        </UnavailableTip>
                      ) : (
                        <Button variant="outline" size="sm" onClick={r.open ?? undefined} disabled={!r.open}>
                          {t("open")}
                        </Button>
                      )}
                    </td>
                  )}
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
                      {canOpen && r.missing && <span className="self-center text-xs text-muted-foreground">{tc("notAvailable")}</span>}
                    </span>
                  }
                  onClick={canOpen && r.open ? r.open : undefined}
                  label={b(r.name)}
                />
              ))}
            </MobileList>
            <footer className="text-xs text-muted-foreground">{t("footer", { n: num(all.length), s: num(scheduled) })}</footer>
          </>
        )}
      </Card>
      {running && <RunReportLive key={running.key} report={running} treasuries={lookups?.treasuries ?? []} onOpenChange={(o) => !o && setRunning(null)} onRan={reload} />}
    </TreasuryFrameLive>
  )
}

/** "2026-11" on any day of December 2026: the last full month, as the Ledger tab opens. */
function lastMonth(today: string) {
  const [y, m] = today.split("-").map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`
}
