"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { dateFormatter } from "@/i18n/dates"
import { useIsMobile } from "@/hooks/use-media-query"
import { holdsPermission } from "@/lib/permissions"
import { CONTRACT_FILTERS, listBillingContracts, type ApiContractFilter, type ApiContractRow } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { appendContractRows, contractAction, mayReadContracts } from "./contracts-rules"
import { ExportListDialog } from "./export-live"
import { BillingFrame } from "./frame"
import { TEMPLATES_HREF, contractHref, newContractHref } from "./href"
import { usePublishListView } from "./list-view"
import { ContractStatusBadge, InitialsAvatar, KindChip, Latin, SignatureDots, ltrRun } from "./parts"
import { contractKinds } from "./templates-rules"

const PAGE_WIDE = 11
const PAGE_COMPACT = 6

type Counts = Record<ApiContractFilter, number>
type View = { rows: ApiContractRow[]; total: number; page: number; lastPage: number; counts: Counts | null }
type Phase = "loading" | "ready" | "error"

/**
 * Page 1 for a filter and a search (the search waits 250 ms after the last key), then "Show more" appends the next page. A newer request cancels the older
 * one, so a slow answer never overwrites a fresh one.
 */
function useContractList(filter: ApiContractFilter, term: string, perPage: number) {
  const [view, setView] = React.useState<View>({ rows: [], total: 0, page: 0, lastPage: 0, counts: null })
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
        listBillingContracts({ filter, q: term, page: 1, perPage }, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            setView({ rows: res.data, total: res.meta.total, page: res.meta.page, lastPage: res.meta.last_page, counts: res.meta.counts })
            setMore(false)
            setMoreFailed(false)
            setPhase("ready")
          },
          () => {
            if (!c.signal.aborted) setPhase("error")
          }
        )
      },
      term ? 250 : 0
    )
    return () => {
      window.clearTimeout(timer)
      ctl.current?.abort()
      c.abort()
    }
  }, [filter, term, perPage, tick])

  const showMore = () => {
    if (more || view.page >= view.lastPage) return
    const c = new AbortController()
    ctl.current = c
    setMore(true)
    setMoreFailed(false)
    listBillingContracts({ filter, q: term, page: view.page + 1, perPage }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => ({ rows: appendContractRows(v.rows, res.data), total: res.meta.total, page: res.meta.page, lastPage: res.meta.last_page, counts: res.meta.counts }))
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

/** The language's side of a two-language text. */
function useSide() {
  const locale = useLocale()
  return (v: { en: string; ar: string }) => (locale === "ar" ? v.ar : v.en)
}

function usePeriod() {
  const dates = dateFormatter(useLocale())
  const date = (iso: string) => `${dates.dayMonth(iso)} ${dates.year(iso)}`
  return (c: ApiContractRow) => `${date(c.start)} – ${date(c.end)}`
}

/** Open leads to the contract page and Renew to New contract. Sign needs Nafath, which is not connected: it is switched off and says so. */
function RowAction({ c }: { c: ApiContractRow }) {
  const t = useTranslations("billing.contracts")
  const action = contractAction(c, holdsPermission)
  if (action !== "sign")
    return (
      <Button size="sm" variant="outline" asChild>
        <Link href={action === "renew" ? newContractHref(c.kind) : contractHref(c.no)}>{t(action)}</Link>
      </Button>
    )
  return (
    <Unavailable reason="thirdParty">
      <Button data-flow={c.kind === "staff" ? "bl-ct-sign" : undefined} size="sm" disabled>
        {t("sign")}
      </Button>
    </Unavailable>
  )
}

function ContractsTableLive({ rows }: { rows: ApiContractRow[] }) {
  const t = useTranslations("billing.contracts")
  const side = useSide()
  const period = usePeriod()
  const th = "h-10 px-1.5 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/ct:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[140px]" />
          <col />
          <col className="w-[100px]" />
          <col className="w-[208px]" />
          <col className="w-[108px]" />
          <col className="w-[162px]" />
          <col className="w-[104px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.contract")}</th>
            <th className={th}>{t("col.party")}</th>
            <th className={th}>{t("col.type")}</th>
            <th className={th}>{t("col.period")}</th>
            <th className={th}>{t("col.signed")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.no} className={cn("border-t", c.status === "awaitingYou" && "bg-warning-soft")}>
              <td className={td}>
                <Link href={contractHref(c.no)} className="rounded-sm text-xs text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <Latin>{c.no}</Latin>
                </Link>
              </td>
              <td className={td}>
                <div className="flex min-w-0 items-center gap-2.5">
                  <InitialsAvatar initials={c.party.initials} />
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm text-foreground">{side(c.party.name)}</span>
                    <span className="truncate text-xs text-muted-foreground">{side(c.party.role)}</span>
                  </div>
                </div>
              </td>
              <td className={td}>
                <KindChip kind={c.kind} />
              </td>
              <td className={cn(td, "text-xs whitespace-nowrap text-muted-foreground")}>{period(c)}</td>
              <td className={td}>
                <SignatureDots signed={c.signed} total={c.signers} />
              </td>
              <td className={td}>
                <ContractStatusBadge status={c.status} days={c.days_left ?? 0} />
              </td>
              <td className={cn(td, "text-end")}>
                <RowAction c={c} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ContractCardsLive({ rows }: { rows: ApiContractRow[] }) {
  const t = useTranslations("billing.contracts")
  const tk = useTranslations("billing.kind")
  const side = useSide()
  return (
    <ul className="flex flex-col @4xl/ct:hidden">
      {rows.map((c) => (
        <li key={c.no} className="flex items-center gap-2.5 border-b py-3 last:border-b-0">
          <InitialsAvatar initials={c.party.initials} className="self-start" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="truncate text-sm text-foreground">{side(c.party.name)}</span>
            <span className="text-xs text-muted-foreground">{t("sub", { no: ltrRun(c.no), type: tk(c.kind), role: side(c.party.role) })}</span>
            <span className="flex flex-wrap items-center gap-2">
              <ContractStatusBadge status={c.status} days={c.days_left ?? 0} />
              <SignatureDots signed={c.signed} total={c.signers} />
            </span>
          </div>
          <Button variant="ghost" size="icon-sm" asChild>
            <Link href={contractHref(c.no)} aria-label={t("openLabel", { no: c.no })}>
              <Icon name="arrow-right-1" size={24} />
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  )
}

/** The contracts of the hospital group, the ones that wait for a signature first; a doctor gets only their own. 11 rows a step, 6 on a phone. */
function ContractsListLive({ onToSign }: { onToSign: (n: number | undefined) => void }) {
  const t = useTranslations("billing.contracts")
  const tl = useTranslations("billing.contracts.live")
  const tc = useTranslations("common.availability")
  const perPage = useIsMobile() ? PAGE_COMPACT : PAGE_WIDE
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<ApiContractFilter>("all")
  const term = query.trim()
  const { view, phase, more, moreFailed, showMore, reload } = useContractList(filter, term, perPage)
  usePublishListView("contracts", { filter, query: term })

  const toSign = view.counts?.toSign
  React.useEffect(() => {
    onToSign(toSign)
  }, [toSign, onToSign])
  const options = CONTRACT_FILTERS.map((f) => ({ value: f, label: t(`filter.${f}`, { n: view.counts?.[f] ?? "–" }) }))
  const left = Math.max(0, view.total - view.rows.length)

  return (
    <section aria-labelledby="bill-contracts" data-flow="bl-contracts" className="@container/ct flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/ct:p-5">
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="bill-contracts" className="text-lg font-semibold text-foreground">
            {t("title")}
          </h2>
          {/* The line names Nafath, so it says that the service is not connected (D49). */}
          <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
          <p className="text-xs text-muted-foreground">{tc("thirdParty")}</p>
        </div>
        {holdsPermission("billing.templates.view") && (
          <Button variant="outline" size="sm" asChild>
            <Link href={TEMPLATES_HREF}>
              <Icon name="note-2" size={24} />
              {t("templates")}
            </Link>
          </Button>
        )}
      </header>

      <div data-flow="bl-ct-filters" className="flex flex-col gap-2 @4xl/ct:flex-row @4xl/ct:items-center">
        <Input
          type="search"
          value={query}
          maxLength={100}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/ct:w-70"
        />
        <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter.label")} className="hidden @4xl/ct:ms-auto @4xl/ct:flex *:h-6" options={options} />
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] @4xl/ct:hidden">
          <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter.label")} className="w-max min-w-full *:h-6 *:flex-1" options={options} />
        </div>
      </div>

      {phase === "loading" ? (
        <div role="status" aria-busy className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : phase === "error" ? (
        <EmptyState
          icon="note-2"
          title={tl("errorTitle")}
          description={tl("errorText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={reload}>
              {tl("retry")}
            </Button>
          }
        />
      ) : view.rows.length === 0 ? (
        <EmptyState
          icon="note-2"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            <Button
              variant="outline"
              onClick={() => {
                setQuery("")
                setFilter("all")
              }}
            >
              {t("clear")}
            </Button>
          }
        />
      ) : (
        <>
          <ContractsTableLive rows={view.rows} />
          <ContractCardsLive rows={view.rows} />
          <footer className="hidden items-center gap-3 @4xl/ct:flex">
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {moreFailed ? tl("moreFailed") : t("showing", { shown: view.rows.length, total: view.total })}
            </span>
            {left > 0 && (
              <Button variant="outline" size="sm" onClick={showMore} disabled={more}>
                {t("showMore")}
              </Button>
            )}
          </footer>
          {moreFailed && (
            <p role="alert" className="text-xs text-muted-foreground @4xl/ct:hidden">
              {tl("moreFailed")}
            </p>
          )}
          {left > 0 && (
            <Button variant="outline" size="sm" className="w-full @4xl/ct:hidden" onClick={showMore} disabled={more}>
              {t("showMoreN", { n: left })}
            </Button>
          )}
        </>
      )}
    </section>
  )
}

/**
 * Billing > Contracts on the real API, for who holds `billing.contracts.view` (or `.own`, a doctor); anyone else sees the no-access state and no request is
 * sent. One request a view: the rows, the filter counts and the tab's count come together. New contract shows to who drafts a type.
 */
export function ContractsTabLive() {
  const t = useTranslations("billing.actions")
  const allowed = mayReadContracts(holdsPermission)
  const [toSign, setToSign] = React.useState<number | undefined>(undefined)
  const [exporting, setExporting] = React.useState(false)
  const kinds = contractKinds(holdsPermission)
  return (
    <BillingFrame
      tab="contracts"
      contractsCount={toSign}
      denied={!allowed}
      actions={
        allowed ? (
          <>
            {holdsPermission("billing.contracts.export") && (
              <Button variant="outline" onClick={() => setExporting(true)}>
                <Icon name="export" size={18} />
                {t("export")}
              </Button>
            )}
            {kinds.length > 0 && (
              <Button asChild className="max-md:flex-1">
                <Link href={newContractHref(kinds.includes("partner") ? "partner" : kinds[0])}>
                  <Icon name="add" size={18} />
                  {t("newContract")}
                </Link>
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {allowed && <ContractsListLive onToSign={setToSign} />}
      {exporting && <ExportListDialog what="contracts" onOpenChange={setExporting} />}
    </BillingFrame>
  )
}
