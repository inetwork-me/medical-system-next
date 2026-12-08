"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ARCHIVE_CONTRACTS } from "./archive"
import { CONTRACTS, type Contract, type ContractKind } from "./data"
import { contractCounts } from "./counts"
import { contractHref, newContractHref, TEMPLATES_HREF } from "./href"
import { ContractStatusBadge, InitialsAvatar, KindChip, Latin, SignatureDots, ltrRun, useShowMore } from "./parts"
import { billCan, canDraft, DEMO_DOCTOR_KEY, type BillRole } from "./roles"
import { contractStatus, daysLeft, signedCount, toSign } from "./rules"
import { useAllContracts, useBillRole, useContracts } from "./store"
import { usePublishListView } from "./list-view"
import { useBillText } from "./text"

export type ContractFilter = "all" | ContractKind | "toSign"
const FILTERS: ContractFilter[] = ["all", "staff", "partner", "insurer", "toSign"]
const PAGE_WIDE = 11
const PAGE_COMPACT = 6

/** Contracts a role may open: doctors only their own (party = their roster key); everyone else all. */
export function visibleContracts(list: Contract[], role: BillRole) {
  return role === "doctor" ? list.filter((c) => c.party.ref === DEMO_DOCTOR_KEY) : list
}

export const inContractFilter = (c: Contract, f: ContractFilter) => f === "all" || (f === "toSign" ? toSign(contractStatus(c)) : c.kind === f)

/** Waiting for you first, then the other signing ones, ending, drafts, signed; newest start first. */
const RANK = { awaitingYou: 0, awaitingThem: 1, draft: 2, ending: 3, signed: 4, ended: 5 } as const
const byStatus = (a: Contract, b: Contract) => RANK[contractStatus(a)] - RANK[contractStatus(b)] || b.start.localeCompare(a.start)
/**
 * List order: contracts made this session first, then the design's rows in their drawn order (Contracts · "Showing 8
 * of 26"), then the older ones from the archive, each group by status.
 */
const SAMPLE = new Map(CONTRACTS.map((c, i) => [c.no, i]))
const ARCHIVED = new Set(ARCHIVE_CONTRACTS.map((c) => c.no))
const group = (c: Contract) => (SAMPLE.has(c.no) ? 1 : ARCHIVED.has(c.no) ? 2 : 0)
const byPriority = (a: Contract, b: Contract) => group(a) - group(b) || (group(a) === 1 ? SAMPLE.get(a.no)! - SAMPLE.get(b.no)! : byStatus(a, b))

/** The row's action: Sign (your turn, signatory) · Renew (ending) · Open. */
function RowAction({ c, onSign }: { c: Contract; onSign: (no: string) => void }) {
  const t = useTranslations("billing.contracts")
  const role = useBillRole()
  const s = contractStatus(c)
  if (s === "awaitingYou" && billCan(role, "sign"))
    return (
      <Button data-flow={c.kind === "staff" ? "bl-ct-sign" : undefined} size="sm" onClick={() => onSign(c.no)}>
        {t("sign")}
      </Button>
    )
  // Renew: New contract with the same type (an ending insurer agreement opens New contract · Insurer).
  if (s === "ending" && canDraft(role, c.kind))
    return (
      <Button size="sm" variant="outline" asChild>
        <Link href={newContractHref(c.kind)}>{t("renew")}</Link>
      </Button>
    )
  return (
    <Button size="sm" variant="outline" asChild>
      <Link href={contractHref(c.no)}>{t("open")}</Link>
    </Button>
  )
}

/**
 * Widget / Bill Contracts: "Contracts" · "Staff, partners and insurers · signed with Nafath" · Templates; search +
 * filter (All 64 · Staff 38 · Partners 17 · Insurers 9 · To sign 4); table Contract · Party (avatar + role) · Type chip
 * (Staff violet) · Period · Signed (dots + "1 of 2") · Status · action (Sign / Open / Renew). "Waiting for you" rows are
 * tinted warning. Compact: card list, the same filters (scrolling), "Show more". Doctors see only their own contract.
 */
export function ContractsList({ onSign }: { onSign: (no: string) => void }) {
  const t = useTranslations("billing.contracts")
  const role = useBillRole()
  const all = visibleContracts(useContracts(), role)
  const listed = visibleContracts(useAllContracts(), role)
  const own = role === "doctor"
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<ContractFilter>("all")
  usePublishListView("contracts", { filter, query: query.trim() })
  const { extra, more } = useShowMore(`${filter}|${query.trim()}`)
  const c = contractCounts(all)
  const count = (f: ContractFilter) => (own ? all.filter((x) => inContractFilter(x, f)).length : f === "all" ? c.all : f === "toSign" ? c.toSign : c[f])
  const q = query.trim().toLowerCase()
  const matches = (x: Contract) => !q || [x.no, x.party.name.en, x.party.role.en].some((v) => v.toLowerCase().includes(q)) || [x.party.name.ar, x.party.role.ar].some((v) => v.includes(query.trim()))
  const rows = listed.filter((x) => matches(x) && inContractFilter(x, filter)).sort(byPriority)
  const wide = Math.min(PAGE_WIDE + extra, rows.length)
  const compact = Math.min(PAGE_COMPACT + extra, rows.length)
  const total = q ? rows.length : count(filter)
  const label = (f: ContractFilter) => t(`filter.${f}`, { n: count(f) })

  return (
    <section aria-labelledby="bill-contracts" data-flow="bl-contracts" className="@container/ct flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/ct:p-5">
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="bill-contracts" className="text-lg font-semibold text-foreground">
            {t("title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
        </div>
        {!own && (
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
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/ct:w-70"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="hidden @4xl/ct:ms-auto @4xl/ct:flex *:h-6"
          options={FILTERS.map((f) => ({ value: f, label: label(f) }))}
        />
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] @4xl/ct:hidden">
          <Segmented
            size="sm"
            value={filter}
            onValueChange={setFilter}
            aria-label={t("filter.label")}
            className="w-max min-w-full *:h-6 *:flex-1"
            options={FILTERS.map((f) => ({ value: f, label: label(f) }))}
          />
        </div>
      </div>

      {rows.length === 0 ? (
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
          <ContractsTable rows={rows.slice(0, wide)} onSign={onSign} />
          <ContractCards rows={rows.slice(0, compact)} />
          <footer className="hidden items-center gap-3 @4xl/ct:flex">
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {t("showing", { shown: wide, total: Math.max(total, wide) })}
            </span>
            {wide < rows.length && (
              <Button variant="outline" size="sm" onClick={() => more(rows.length - wide)}>
                {t("showMore")}
              </Button>
            )}
          </footer>
          {compact < rows.length && (
            <Button variant="outline" size="sm" className="w-full @4xl/ct:hidden" onClick={() => more(rows.length - compact)}>
              {t("showMoreN", { n: rows.length - compact })}
            </Button>
          )}
        </>
      )}
    </section>
  )
}

function usePeriod() {
  const { date } = useBillText()
  return (c: Contract) => `${date(c.start)} – ${date(c.end)}`
}

function ContractsTable({ rows, onSign }: { rows: Contract[]; onSign: (no: string) => void }) {
  const t = useTranslations("billing.contracts")
  const { b } = useBillText()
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
          {rows.map((c) => {
            const s = contractStatus(c)
            return (
              <tr key={c.no} className={cn("border-t", s === "awaitingYou" && "bg-warning-soft")}>
                <td className={td}>
                  <Link href={contractHref(c.no)} className="rounded-sm text-xs text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <Latin>{c.no}</Latin>
                  </Link>
                </td>
                <td className={td}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <InitialsAvatar initials={c.party.initials} />
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-sm text-foreground">{b(c.party.name)}</span>
                      <span className="truncate text-xs text-muted-foreground">{b(c.party.role)}</span>
                    </div>
                  </div>
                </td>
                <td className={td}>
                  <KindChip kind={c.kind} />
                </td>
                <td className={cn(td, "text-xs whitespace-nowrap text-muted-foreground")}>{period(c)}</td>
                <td className={td}>
                  <SignatureDots signed={signedCount(c)} total={c.signers.length} />
                </td>
                <td className={td}>
                  <ContractStatusBadge status={s} days={daysLeft(c.end)} />
                </td>
                <td className={cn(td, "text-end")}>
                  <RowAction c={c} onSign={onSign} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function ContractCards({ rows }: { rows: Contract[] }) {
  const t = useTranslations("billing.contracts")
  const tk = useTranslations("billing.kind")
  const { b } = useBillText()
  const role = useBillRole()
  return (
    <ul className="flex flex-col @4xl/ct:hidden">
      {rows.map((c) => (
        <li key={c.no} className="border-b last:border-b-0">
          <Link
            href={contractHref(c.no)}
            // Phones sign from the contract page: the guide's "Sign" step points at a staff contract waiting for you.
            data-flow={c.kind === "staff" && contractStatus(c) === "awaitingYou" && billCan(role, "sign") ? "bl-ct-sign" : undefined}
            aria-label={t("openLabel", { no: c.no })}
            className="flex items-center gap-2.5 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <InitialsAvatar initials={c.party.initials} className="self-start" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-sm text-foreground">{b(c.party.name)}</span>
              <span className="text-xs text-muted-foreground">{t("sub", { no: ltrRun(c.no), type: tk(c.kind), role: b(c.party.role) })}</span>
              <span className="flex flex-wrap items-center gap-2">
                <ContractStatusBadge status={contractStatus(c)} days={daysLeft(c.end)} />
                <SignatureDots signed={signedCount(c)} total={c.signers.length} />
              </span>
            </div>
            <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center text-foreground">
              <Icon name="arrow-right-1" size={24} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
