"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import {
  exportTreasuryDeposits,
  listTreasuryDeposits,
  type ApiTreasuryBankAccount,
  type ApiTreasuryDeposit,
  type ApiTreasuryDepositFilter,
  type ApiTreasuryDepositsMeta,
  type ApiTreasuryDepositStatus,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Unavailable } from "@/components/auth/parts"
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
import { clock, riyadhToday, ToolbarLive, TreasuryFrameLive, treasuryHome, useLivePicker, useLiveText, useTreasuryLookups } from "./live-parts"
import { Card, CellCode, MobileList, MobileRow, num, Table, TD, useExported } from "./parts"

/** The dialogs load when one is opened first. */
const RecordDepositLive = dynamic(() => import("./deposit-dialogs-live").then((m) => m.RecordDepositLive), { ssr: false })
const DepositLive = dynamic(() => import("./deposit-dialogs-live").then((m) => m.DepositLive), { ssr: false })

const FILTERS: ApiTreasuryDepositFilter[] = ["all", "due", "in_transit", "confirmed"]
const BADGE: Record<ApiTreasuryDepositStatus, { key: "due" | "inTransit" | "confirmed"; tone: StatusTone }> = {
  due: { key: "due", tone: "warning" },
  in_transit: { key: "inTransit", tone: "info" },
  confirmed: { key: "confirmed", tone: "success" },
}

function DepositBadge({ status }: { status: ApiTreasuryDepositStatus }) {
  const t = useTranslations("treasuryCash.deposits.status")
  return <StatusBadge tone={BADGE[status].tone}>{t(BADGE[status].key)}</StatusBadge>
}

/* ------------------------------------------------------------------ data */

type View = { rows: ApiTreasuryDeposit[]; meta: ApiTreasuryDepositsMeta; searched: boolean }
type Phase = "loading" | "ready" | "error"

/** Page 1 for a treasury, a filter and a search (the search waits 250 ms after the last key), then "Show more" adds the next page. A newer request cancels the older one. */
function useDepositList(treasury: number | null, filter: ApiTreasuryDepositFilter, q: string) {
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
        listTreasuryDeposits({ treasury, filter, q }, 1, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView({ rows: res.data, meta: res.meta, searched: q !== "" })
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
    listTreasuryDeposits({ treasury, filter, q }, view.meta.page + 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => ({ rows: [...(v?.rows ?? []), ...res.data.filter((r) => !v?.rows.some((x) => x.id === r.id))], meta: res.meta, searched: q !== "" }))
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

/** Due today, Deposited this week, In transit (of the picked treasury) and the branch's Bank accounts. */
function KpisLive({ tiles, accounts }: { tiles: ApiTreasuryDepositsMeta["tiles"] | null; accounts: ApiTreasuryBankAccount[] | null }) {
  const t = useTranslations("treasuryCash.deposits.kpi")
  const tm = useTranslations("treasury")
  const { ar, sar, named, time12 } = useLiveText()
  const dates = useDates()
  const grid = "grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-4 xl:gap-6"
  if (!tiles)
    return (
      <div role="status" aria-busy className={grid}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[166px] w-full rounded-xl" />
        ))}
      </div>
    )
  const { due, week, in_transit: transit } = tiles
  const oldest = transit.oldest_at
  const pickedUp = oldest === null ? undefined : t("pickedUp", { date: oldest.slice(0, 10) === riyadhToday() ? time12(clock(oldest)) : dates.dayMonth(oldest) })
  return (
    <div className={grid}>
      <StatCard
        icon="bank"
        label={t("due")}
        value={sar(due?.amount ?? 0)}
        delta={due ? (due.due_at ? t("by", { time: time12(clock(due.due_at)) }) : undefined) : t("noneDue")}
        deltaTone={due ? "warning" : "success"}
        caption={due ? (due.treasury && (due.treasury.kind === "main" ? tm("mainShort") : named(due.treasury))) || undefined : t("allRecorded")}
      />
      <StatCard icon="money-send" label={t("week")} value={sar(week.amount)} delta={t("deposits", { n: week.count })} deltaTone="success" caption={week.in_transit ? t("inTransitN", { n: week.in_transit }) : undefined} />
      <StatCard icon="clock" label={t("transit")} value={sar(transit.amount)} delta={transit.count ? t("waitingBank") : t("noTransit")} deltaTone={transit.count ? "info" : "success"} caption={pickedUp} />
      <StatCard
        icon="wallet-check"
        label={t("accounts")}
        value={accounts ? num(accounts.length) : "—"}
        delta={accounts?.length ? accounts.map((x) => (ar ? x.bank_ar : x.bank_en)).join(" · ") : undefined}
        deltaTone="neutral"
        caption={t("forBranch")}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ rows */

/** The small lines of a row: when it is due or was recorded, and what the status waits for. */
function useDepositText() {
  const t = useTranslations("treasuryCash.deposits")
  const tm = useTranslations("treasury")
  const { ar, named, time12 } = useLiveText()
  const dates = useDates()
  const day = (iso: string | null) => (iso ? `${dates.weekdayShort(iso)} ${dates.dayMonth(iso)}` : "")
  return {
    day: (d: ApiTreasuryDeposit) => (d.status === "due" ? (d.due_at ? t("dueBy", { time: time12(clock(d.due_at)) }) : "") : day(d.recorded_at)),
    place: (d: ApiTreasuryDeposit) => (d.treasury.kind === "main" ? tm("mainShort") : named(d.treasury)),
    bank: (d: ApiTreasuryDeposit) => (d.bank_account ? (ar ? d.bank_account.bank_ar : d.bank_account.bank_en) : "—"),
    status: (d: ApiTreasuryDeposit) => {
      if (d.status === "due") return t("countReady")
      if (d.status === "in_transit") return t("courier", { time: d.recorded_at ? (d.recorded_today ? clock(d.recorded_at) : dates.dayMonth(d.recorded_at)) : "" })
      return t("bankRef", { ref: d.bank_ref ?? "" })
    },
  }
}

/** A due deposit opens to record it, for a person who may. */
const records = (d: ApiTreasuryDeposit) => d.status === "due" && treasuryCan("create")

function Rows({ rows, onOpen }: { rows: ApiTreasuryDeposit[]; onOpen: (d: ApiTreasuryDeposit) => void }) {
  const t = useTranslations("treasuryCash.deposits")
  const ta = useTranslations("treasury.actions")
  const { sar } = useLiveText()
  const text = useDepositText()
  const action = (d: ApiTreasuryDeposit) => (records(d) ? t("deposit") : ta("view"))
  return (
    <>
      <Table
        head={[t("col.deposit"), t("col.account"), t("col.from"), t("col.amount"), t("col.slip"), t("col.status"), <span key="a" className="sr-only">{ta("open")}</span>]}
        cols={["w-[15%]", undefined, "w-[12%]", "w-[11%]", "w-[10%]", "w-[18%]", "w-[96px]"]}
      >
        {rows.map((d) => (
          <tr key={d.id}>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <CellCode className="text-sm text-foreground">{d.no}</CellCode>
                <span className="truncate text-xs text-muted-foreground">{text.day(d)}</span>
              </div>
            </td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-foreground">{text.bank(d)}</span>
                {d.bank_account && <CellCode className="text-xs text-muted-foreground">{`···· ${d.bank_account.iban_last4}`}</CellCode>}
              </div>
            </td>
            <td className={cn(TD, "truncate text-muted-foreground")}>{text.place(d)}</td>
            <td className={cn(TD, "whitespace-nowrap text-muted-foreground tabular-nums")}>{sar(d.amount)}</td>
            <td className={TD}>
              <StatusBadge tone={d.has_slip ? "neutral" : "warning"}>{d.has_slip ? t("slip.attached") : t("slip.notYet")}</StatusBadge>
            </td>
            <td className={TD}>
              <div className="flex min-w-0 flex-col items-start gap-0.5">
                <DepositBadge status={d.status} />
                <span className="max-w-full truncate text-xs text-muted-foreground">{text.status(d)}</span>
              </div>
            </td>
            <td className={cn(TD, "text-end")}>
              <Button variant="outline" size="sm" onClick={() => onOpen(d)}>
                {action(d)}
              </Button>
            </td>
          </tr>
        ))}
      </Table>
      <MobileList>
        {rows.map((d) => (
          <MobileRow key={d.id} icon="bank" title={<bdi dir="ltr">{d.no}</bdi>} sub={`${text.day(d)} · ${sar(d.amount)}`} badge={<DepositBadge status={d.status} />} onClick={() => onOpen(d)} label={`${d.no} · ${action(d)}`} />
        ))}
      </MobileList>
    </>
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Treasury > Deposits on the real API: this month's deposits and every one that is due or in transit, their tiles, New deposit and Export. A search looks
 * in all the branch's deposits. Until the client's main treasury and bank accounts are imported, New
 * deposit is off and says so.
 */
export function DepositsTabLive() {
  const t = useTranslations("treasuryCash.deposits")
  const tv = useTranslations("treasuryCash.deposits.live")
  const tm = useTranslations("treasury")
  const ta = useTranslations("treasury.actions")
  const tl = useTranslations("treasury.live")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("shell.tabs.treasury")
  const { locale } = useLiveText()
  const exported = useExported()
  const [filter, setFilter] = React.useState<ApiTreasuryDepositFilter>("all")
  const { lookups, reloadLookups } = useTreasuryLookups()
  const [treasury, setTreasury] = useLivePicker(lookups)
  const [q, setQ] = React.useState("")
  /** The dialog on screen: a new deposit, or one of the list. */
  const [dlg, setDlg] = React.useState<{ kind: "record"; due: ApiTreasuryDeposit | null } | { kind: "view"; row: ApiTreasuryDeposit } | null>(null)
  const [opening, setOpening] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  usePageTitle({ title: tp("deposits"), mobileTitle: true, crumbs: [{ label: tn("treasury"), href: treasuryHome() }] })
  const term = q.trim()
  const { view, phase, more, moreFailed, showMore, reload } = useDepositList(treasury, filter, term)
  const meta = view?.meta ?? null

  const reloadAll = () => {
    reload()
    reloadLookups()
  }

  const exportCsv = () => {
    if (exporting) return
    setExporting(true)
    exportTreasuryDeposits({ treasury, filter, q: term }, locale).then(
      (file) => {
        setExporting(false)
        saveBlob(file, `treasury-deposits-${riyadhToday()}.csv`)
        exported()
      },
      () => {
        setExporting(false)
        toast.error(tl("exportFailed"), { description: tl("errorText"), retry: exportCsv })
      }
    )
  }

  /** New deposit is the due one of the main treasury when there is one, as the button on its row. */
  const addNew = () => {
    if (opening) return
    setOpening(true)
    listTreasuryDeposits({ treasury: null, filter: "due", q: "" }, 1).then(
      (res) => {
        setOpening(false)
        setDlg({ kind: "record", due: res.data[0] ?? null })
      },
      () => {
        setOpening(false)
        toast.error(tv("openFailed"), { description: tv("failedText"), retry: addNew })
      }
    )
  }

  const label = (f: ApiTreasuryDepositFilter) => {
    const n = meta?.counts[f] ?? 0
    if (f === "due") return n ? t("filter.due", { n }) : t("filter.dueNone")
    if (f === "in_transit") return n ? t("filter.inTransit", { n }) : t("filter.inTransitNone")
    return t(`filter.${f}`)
  }
  const notSetUp = lookups !== null && (!lookups.treasuries.some((x) => x.kind === "main") || lookups.bank_accounts.length === 0)
  const newButton = (
    <Button onClick={addNew} disabled={!lookups || notSetUp} loading={opening}>
      {!opening && <Icon name="add" size={18} />}
      {t("newDeposit")}
    </Button>
  )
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
          {treasuryCan("create") && (notSetUp ? <Unavailable reason="notAvailable">{newButton}</Unavailable> : newButton)}
        </>
      }
    >
      <ToolbarLive treasuries={lookups?.treasuries ?? []} value={treasury} onChange={setTreasury} />
      {(meta || phase !== "error") && <KpisLive tiles={meta?.tiles ?? null} accounts={lookups?.bank_accounts ?? null} />}
      <Card title={t("title")} description={t("sub")}>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filterLabel")} className="*:h-6 max-xl:min-w-max" options={FILTERS.map((f) => ({ value: f, label: label(f) }))} />
          </div>
        </div>
        {phase === "error" ? (
          <EmptyState
            icon="bank"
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
        ) : view.rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            <Rows rows={view.rows} onOpen={(d) => setDlg(records(d) && lookups ? { kind: "record", due: d } : { kind: "view", row: d })} />
            <footer className="flex items-center gap-3">
              <span className={cn("flex-1 text-xs text-muted-foreground xl:block", !moreFailed && "hidden")} aria-live="polite">
                {moreFailed ? tv("moreFailed") : view.searched ? tm("showing", { shown: num(view.rows.length), total: num(view.meta.total) }) : t("showing", { shown: num(view.rows.length), total: num(view.meta.total) })}
              </span>
              <Button variant="outline" size="sm" className="w-full max-w-full shrink xl:w-auto" onClick={showMore} disabled={view.meta.page >= view.meta.last_page} loading={more}>
                {ta("showMore")}
              </Button>
            </footer>
          </>
        )}
      </Card>
      {dlg?.kind === "record" && lookups && <RecordDepositLive lookups={lookups} due={dlg.due} onOpenChange={(o) => !o && setDlg(null)} onSaved={reloadAll} />}
      {dlg?.kind === "view" && <DepositLive row={dlg.row} onOpenChange={(o) => !o && setDlg(null)} onConfirmed={reloadAll} />}
    </TreasuryFrameLive>
  )
}
