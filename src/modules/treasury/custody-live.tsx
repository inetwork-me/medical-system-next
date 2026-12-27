"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import {
  exportTreasuryCustody,
  listTreasuryCustody,
  type ApiTreasuryCustody,
  type ApiTreasuryCustodyFilter,
  type ApiTreasuryCustodyMeta,
  type ApiTreasuryCustodyStatus,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { treasuryCan } from "./frame"
import { riyadhToday, ToolbarLive, TreasuryFrameLive, treasuryHome, useLivePicker, useLiveText, useTreasuryLookups } from "./live-parts"
import { Card, CodeLine, MobileList, MobileRow, num, Table, TD, useExported } from "./parts"

/** The dialogs load when one is opened first. */
const GiveCustodyLive = dynamic(() => import("./custody-dialogs-live").then((m) => m.GiveCustodyLive), { ssr: false })
const CustodyLive = dynamic(() => import("./custody-dialogs-live").then((m) => m.CustodyLive), { ssr: false })

const FILTERS: ApiTreasuryCustodyFilter[] = ["all", "open", "overdue", "settled"]
const TONE: Record<ApiTreasuryCustodyStatus, StatusTone> = { open: "info", due: "warning", overdue: "destructive", settled: "success" }

/* ------------------------------------------------------------------ data */

type View = { rows: ApiTreasuryCustody[]; meta: ApiTreasuryCustodyMeta }
type Phase = "loading" | "ready" | "error"

/** Page 1 for a treasury, a filter and a search (the search waits 250 ms after the last key), then "Show more" adds the next page. A newer request cancels the older one. */
function useCustodyList(treasury: number | null, filter: ApiTreasuryCustodyFilter, q: string) {
  const [view, setView] = React.useState<View | null>(null)
  const [phase, setPhase] = React.useState<Phase>("loading")
  const [more, setMore] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    const timer = window.setTimeout(
      () => {
        setPhase((p) => (p === "ready" ? p : "loading"))
        listTreasuryCustody({ treasury, filter, q }, 1, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView({ rows: res.data, meta: res.meta })
            setMore(false)
            setMoreFailed(false)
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
      ctl.current?.abort()
      c.abort()
    }
  }, [treasury, filter, q, tick])

  const showMore = () => {
    if (!view || more || view.meta.page >= view.meta.last_page) return
    const c = new AbortController()
    ctl.current = c
    setMore(true)
    setMoreFailed(false)
    listTreasuryCustody({ treasury, filter, q }, view.meta.page + 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => ({ rows: [...(v?.rows ?? []), ...res.data.filter((r) => !v?.rows.some((x) => x.id === r.id))], meta: res.meta }))
        setMore(false)
      },
      () => {
        if (c.signal.aborted) return
        setMore(false)
        setMoreFailed(true)
      }
    )
  }

  return { view, phase, more, moreFailed, showMore, reload: () => setTick((n) => n + 1) }
}

/* ------------------------------------------------------------------ tiles */

/** Open custody, Due this week, Overdue and Settled this month, of the picked treasury. */
function KpisLive({ tiles }: { tiles: ApiTreasuryCustodyMeta["tiles"] | null }) {
  const t = useTranslations("treasuryCash.custody.kpi")
  const { sar, named, weekday, ar } = useLiveText()
  const grid = "grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6"
  if (!tiles)
    return (
      <div role="status" aria-busy className={grid}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[166px] w-full rounded-xl" />
        ))}
      </div>
    )
  const { open, due, overdue, settled } = tiles
  return (
    <div className={grid}>
      <StatCard icon="security-user" label={t("open")} value={sar(open.amount)} delta={t("people", { n: open.people })} deltaTone="info" caption={open.roles.map(named).join(ar ? "، " : ", ") || undefined} />
      <StatCard icon="clock" label={t("due")} value={num(due.count)} delta={due.count ? sar(due.amount) : undefined} deltaTone="warning" caption={due.first_on ? t("byDay", { day: weekday(due.first_on) }) : t("none")} />
      <StatCard icon="receipt-minus" label={t("overdue")} value={num(overdue.count)} delta={overdue.count ? sar(overdue.amount) : undefined} deltaTone="destructive" caption={overdue.count ? t("late", { n: overdue.days_late }) : t("onTime")} />
      <StatCard icon="tick-circle" label={t("settled")} value={num(settled.count)} delta={sar(settled.amount)} deltaTone="success" caption={t("checked")} />
    </div>
  )
}

/* ------------------------------------------------------------------ rows */

function CustodyBadge({ c }: { c: ApiTreasuryCustody }) {
  const t = useTranslations("treasuryCash.custody.status")
  const { weekday } = useLiveText()
  return <StatusBadge tone={TONE[c.status]}>{c.status === "due" ? t("due", { day: weekday(c.due_on) }) : t(c.status)}</StatusBadge>
}

function Rows({ rows, onOpen }: { rows: ApiTreasuryCustody[]; onOpen: (c: ApiTreasuryCustody) => void }) {
  const t = useTranslations("treasuryCash.custody")
  const ta = useTranslations("treasury.actions")
  const { sar, money, who, named, date } = useLiveText()
  const today = riyadhToday()
  const line = (c: ApiTreasuryCustody) => {
    if (c.settled_on) return t("line.settledOn", { date: date(c.settled_on) })
    if (c.status === "overdue") return t("line.late", { n: c.days_late })
    if (c.receipts.length) return t("line.receipts", { n: c.receipts.length })
    return c.given_on === today ? t("line.givenToday") : t("line.noReceipts")
  }
  return (
    <>
      <Table
        head={[t("col.person"), t("col.purpose"), t("col.given"), t("col.spent"), t("col.left"), t("col.status"), <span key="a" className="sr-only">{ta("open")}</span>]}
        cols={["w-[17%]", undefined, "w-[10%]", "w-[10%]", "w-[10%]", "w-[19%]", "w-[96px]"]}
      >
        {rows.map((c) => {
          const late = c.status === "overdue"
          return (
            // The button of an overdue row is Remind, which waits for an outside service; the row itself opens the dialog.
            <tr key={c.id} onClick={late ? () => onOpen(c) : undefined} className={cn(late && "cursor-pointer")}>
              <td className={TD}>
                <div className="flex min-w-0 flex-col items-start gap-0.5">
                  {late ? (
                    <button type="button" className="max-w-full truncate rounded-sm text-start text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      <bdi>{who(c.person)}</bdi>
                    </button>
                  ) : (
                    <span className="max-w-full truncate text-sm text-foreground">
                      <bdi>{who(c.person)}</bdi>
                    </span>
                  )}
                  <span className="max-w-full truncate text-xs text-muted-foreground">{c.person.role ? named(c.person.role) : ""}</span>
                </div>
              </td>
              <td className={TD}>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm text-foreground">
                    <bdi>{c.purpose}</bdi>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    <CodeLine code={c.no}>{c.given_on === today ? t("givenToday") : t("givenOn", { date: date(c.given_on) })}</CodeLine>
                  </span>
                </div>
              </td>
              {[c.given, c.spent, c.left].map((n, i) => (
                <td key={i} className={cn(TD, "whitespace-nowrap text-muted-foreground tabular-nums")}>
                  {n ? sar(n) : money(0)}
                </td>
              ))}
              <td className={TD}>
                <div className="flex min-w-0 flex-col items-start gap-0.5">
                  <CustodyBadge c={c} />
                  <span className="max-w-full truncate text-xs text-muted-foreground">{line(c)}</span>
                </div>
              </td>
              <td className={cn(TD, "text-end")} onClick={(e) => e.stopPropagation()}>
                {late ? (
                  <UnavailableTip reason="thirdParty">
                    <Button variant="outline" size="sm" disabled>
                      {t("remind", { g: "other" })}
                    </Button>
                  </UnavailableTip>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => onOpen(c)}>
                    {c.status === "due" && c.can_settle ? t("settle") : ta("view")}
                  </Button>
                )}
              </td>
            </tr>
          )
        })}
      </Table>
      <MobileList>
        {rows.map((c) => (
          <MobileRow
            key={c.id}
            icon="security-user"
            title={<bdi>{who(c.person)}</bdi>}
            sub={[c.person.role ? named(c.person.role) : "", sar(c.left)].filter(Boolean).join(" · ")}
            badge={<CustodyBadge c={c} />}
            onClick={() => onOpen(c)}
            label={c.no}
          />
        ))}
      </MobileList>
    </>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Treasury > Custody on the real API: every open custody and the ones settled this month, their tiles, Export and Give custody. Give shows only to a person
 * with the approve right; Settle only to a person with the edit right who does not hold the cash; everybody else reads it with View.
 */
export function CustodyTabLive() {
  const t = useTranslations("treasuryCash.custody")
  const tv = useTranslations("treasuryCash.custody.live")
  const ta = useTranslations("treasury.actions")
  const tl = useTranslations("treasury.live")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const { locale } = useLiveText()
  const exported = useExported()
  const [filter, setFilter] = React.useState<ApiTreasuryCustodyFilter>("all")
  const { lookups, reloadLookups } = useTreasuryLookups()
  const [treasury, setTreasury] = useLivePicker(lookups)
  const [q, setQ] = React.useState("")
  const [giving, setGiving] = React.useState(false)
  const [shown, setShown] = React.useState<ApiTreasuryCustody | null>(null)
  const [exporting, setExporting] = React.useState(false)
  usePageTitle({ title: tp("custody"), mobileTitle: true, crumbs: [{ label: tn("treasury"), href: treasuryHome() }] })
  const term = q.trim()
  const { view, phase, more, moreFailed, showMore, reload } = useCustodyList(treasury, filter, term)
  const meta = view?.meta ?? null

  const exportCsv = () => {
    if (exporting) return
    setExporting(true)
    exportTreasuryCustody({ treasury, filter, q: term }, locale).then(
      (file) => {
        setExporting(false)
        saveBlob(file, `treasury-custody-${riyadhToday()}.csv`)
        exported()
      },
      () => {
        setExporting(false)
        toast.error(tl("exportFailed"), { description: tl("errorText"), retry: exportCsv })
      }
    )
  }

  const { open = 0, overdue = 0 } = meta?.counts ?? {}
  const label: Record<ApiTreasuryCustodyFilter, string> = {
    all: t("filter.all"),
    open: open ? t("filter.open", { n: open }) : t("filter.openNone"),
    overdue: overdue ? t("filter.overdue", { n: overdue }) : t("filter.overdueNone"),
    settled: t("filter.settled"),
  }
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
          {treasuryCan("approve") && (
            <Button onClick={() => setGiving(true)} disabled={!lookups?.treasuries.length}>
              <Icon name="add" size={18} />
              {t("give")}
            </Button>
          )}
        </>
      }
    >
      <ToolbarLive treasuries={lookups?.treasuries ?? []} value={treasury} onChange={setTreasury} />
      {(meta || phase !== "error") && <KpisLive tiles={meta?.tiles ?? null} />}
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filterLabel")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: label[f] }))} />
          </div>
        </div>
        {phase === "error" ? (
          <EmptyState
            icon="security-user"
            title={tv("errorTitle")}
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
        ) : !view || phase === "loading" ? (
          <div role="status" aria-busy className="flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        ) : view.rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Rows rows={view.rows} onOpen={setShown} />
            <footer className="flex items-center gap-3">
              <span className={cn("flex-1 text-xs text-muted-foreground xl:block", !moreFailed && "hidden")} aria-live="polite">
                {moreFailed ? tv("moreFailed") : t("showing", { shown: num(view.rows.length), total: num(view.meta.total) })}
              </span>
              <Button variant="outline" size="sm" className="w-full max-w-full shrink xl:w-auto" onClick={showMore} disabled={view.meta.page >= view.meta.last_page} loading={more}>
                {ta("showMore")}
              </Button>
            </footer>
          </>
        )}
      </Card>
      {giving && lookups && <GiveCustodyLive treasuries={lookups.treasuries} treasury={treasury} onOpenChange={setGiving} onSaved={reload} />}
      {shown && <CustodyLive key={shown.id} row={shown} onOpenChange={(o) => !o && setShown(null)} onSettled={reload} />}
    </TreasuryFrameLive>
  )
}
