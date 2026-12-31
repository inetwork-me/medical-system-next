"use client"

import { patientHref } from "@/modules/patients/href"
import * as React from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useIsMobile } from "@/hooks/use-media-query"
import { useLongPress } from "@/hooks/use-long-press"
import { useRowSelection } from "@/hooks/use-row-selection"
import { BulkActionBar, SelectionBar, SelectionHeader } from "@/components/ds/selection-bar"
import { Link } from "@/i18n/navigation"
import { bi } from "@/lib/mock/bi"
import { ApiError } from "@/lib/api"
import { BULK_MAX, listPatientIds } from "@/lib/api/patients-list"
import { bareMrn } from "@/lib/mrn"
import { toast } from "@/components/ds/toast"
import { Icon } from "@/components/ds/icon"
import { FilterChip, Pagination } from "@/components/ds/module-controls"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { IfCan } from "@/components/shell/permissions"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useDates } from "@/i18n/dates"
import { REGIONS, type Patient, type Tag } from "../data"
import { BulkActions } from "./bulk-actions"
import { BulkActionsLive } from "./bulk-actions-live"
import { usePatientsStore } from "../store"
import { FiltersPanel } from "./filters-panel"
import { PatientTags } from "./patient-badges"
import { PatientSheet } from "./patient-sheet"
import { RowActions } from "./row-actions"
import { PAGE, toApiQuery, usePatientList, type ListPatient } from "./source"
import { useListQuery } from "./use-list-query"

/**
 * Widget / Patients Table (md+) and Patients List · Compact (mobile).
 * Toolbar: search, filter chips (with counts), Filters panel. Table columns: select · patient · phone · region ·
 * tags · last visit · visits · view (side sheet) · row menu — tablet keeps patient · tags · last visit · actions.
 * Selection (design v9.5): ticking 1+ rows swaps the toolbar for the selection bar (✕ · "3 selected" · Select all ·
 * Send message · Export · ⋯); on mobile a long-press starts selection mode — cards get checkboxes, a tap toggles, the
 * bulk action bar replaces the bottom nav; ✕, Esc, clearing the last one or Back leave it.
 */
export function PatientsList() {
  const t = useTranslations("patients.list")
  const format = useFormatter()
  const { query, page, update, activeFilters, sheetId } = useListQuery()
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const [search, setSearch] = React.useState(query.q ?? "")
  const mobile = useIsMobile()

  // Debounced search → URL
  React.useEffect(() => {
    if ((query.q ?? "") === search) return
    const h = setTimeout(() => update({ q: search }), 250)
    return () => clearTimeout(h)
  }, [search]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = usePatientList(query, page, mobile)
  const { pageRows, cards, total, pageCount, current, state, busy } = list
  const chipCount = (tag: Tag | "all") => list.counts[tag]
  // A page past the last one (a shared link, or files archived meanwhile) goes back to the last page.
  React.useEffect(() => {
    if (list.live && state === "ready" && !busy && total > 0 && page > pageCount) update({ page: pageCount })
  }, [list.live, state, busy, total, page, pageCount]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = (v: number) => format.number(v, "integer")

  const { get } = usePatientsStore()
  const tb = useTranslations("patients.bulk")
  const matching = list.allIds
  const sel = useRowSelection(matching)
  const selecting = sel.count > 0
  const selectedPatients = React.useMemo(() => sel.ids.map((id) => get(id)).filter((p): p is Patient => !!p), [sel.ids, get])
  const pageIds = pageRows.map((p) => p.id)
  // The click that ends a long-press lands on the card it just turned into a checkbox; ignore it.
  const justPressed = React.useRef(false)
  /** Tick or untick rows. On the real session one action takes at most BULK_MAX patients (D109), so ticking stops there. */
  const tick = (ids: string[], on: boolean) => {
    if (on && list.live && sel.count + ids.filter((id) => !sel.has(id)).length > BULK_MAX) {
      toast.warning(tb("max500"))
      return
    }
    sel.togglePage(ids, on)
  }
  const startSelecting = (id: string) => {
    justPressed.current = true
    setTimeout(() => (justPressed.current = false), 600)
    tick([id], true)
  }
  const tapCard = (id: string, on: boolean) => {
    if (justPressed.current) return
    tick([id], on)
  }

  // Select all on the real session: the page holds eight rows, so the ids of everything that matches come from the API.
  const filterKey = JSON.stringify(toApiQuery(query))
  const [pickedFor, setPickedFor] = React.useState<string | null>(null)
  const [selectingAll, setSelectingAll] = React.useState(false)
  const latestFilter = React.useRef(filterKey)
  React.useEffect(() => {
    latestFilter.current = filterKey
  }, [filterKey])
  const selectAllLive = () => {
    setSelectingAll(true)
    listPatientIds(toApiQuery(query))
      .then(
        (res) => {
          // The filters changed while the ids were on their way: this answer is about another list.
          if (latestFilter.current !== filterKey) return
          sel.selectAll(res.data.ids.map(String))
          setPickedFor(filterKey)
        },
        (e: unknown) => {
          if (e instanceof ApiError && e.reason === "too_many_selected") toast.warning(tb("max500"))
          else toast.error(t("loadFailed"), { description: t("loadFailedText"), retry: selectAllLive })
        }
      )
      .finally(() => setSelectingAll(false))
  }

  // Mobile: selection mode sits on its own history entry, so the back gesture leaves it instead of the page.
  const pushed = React.useRef(false)
  React.useEffect(() => {
    if (!mobile) return
    if (selecting && !pushed.current) {
      window.history.pushState({ ...window.history.state, msSelecting: true }, "")
      pushed.current = true
    } else if (!selecting && pushed.current) {
      pushed.current = false
      if (window.history.state?.msSelecting) window.history.back()
    }
  }, [mobile, selecting])
  const clearSel = sel.clear
  React.useEffect(() => {
    const onPop = () => {
      if (!pushed.current) return
      pushed.current = false
      clearSel()
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [clearSel])
  /** After an action: clear; `navigating` (Merge opens its page) keeps the history entry instead of going back. */
  const done = (navigating?: boolean) => {
    if (navigating) pushed.current = false
    sel.clear()
  }
  const selectionProps = list.live
    ? {
        count: sel.count,
        total,
        // "All 120 selected" is about the list on screen: with other filters it is "120 selected" again.
        all: sel.all && pickedFor === filterKey && sel.count > 0,
        onClear: sel.clear,
        onSelectAll: selectAllLive,
        selectingAll,
        selectAllOff: total > BULK_MAX ? tb("max500") : undefined,
      }
    : { count: sel.count, total: matching.length, all: sel.all, onClear: sel.clear, onSelectAll: () => sel.selectAll() }
  const bulkActions = (layout: "bar" | "mobile") =>
    list.live ? (
      <BulkActionsLive layout={layout} ids={sel.ids.map(Number)} onDone={done} onView={(chip) => update({ chip })} />
    ) : (
      <BulkActions layout={layout} patients={selectedPatients} onDone={done} onView={(chip) => update({ chip })} />
    )

  const clearAll = () => {
    setSearch("")
    update({ q: null, chip: null, gender: null, ageFrom: null, ageTo: null, region: null, branch: null, from: null, to: null, tags: null })
  }

  const chips: { key: Tag | "all"; label: string; short?: string }[] = [
    { key: "all", label: t("chips.all") },
    { key: "vip", label: t("chips.vip") },
    { key: "banned", label: t("chips.banned") },
    { key: "incomplete", label: t("chips.incomplete") },
    { key: "duplicate", label: t("chips.duplicate"), short: t("chips.duplicateShort") },
  ]

  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
      {/* Selection bar (md+) replaces the toolbar in place while rows are selected; mobile shows the selection header. */}
      {selecting && (
        <>
          <SelectionBar
            {...selectionProps}
            className="hidden md:flex"
            actions={bulkActions("bar")}
          />
          <div className="md:hidden">
            <SelectionHeader {...selectionProps} hint={tb("hint")} />
          </div>
          <BulkActionBar label={tb("selected", { n: sel.count })}>
            {bulkActions("mobile")}
          </BulkActionBar>
        </>
      )}

      {/* Toolbar */}
      <div className={cn("flex flex-wrap items-center gap-2", selecting && "hidden")}>
        <div className="flex w-full items-center gap-2 md:w-75">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            startIcon={<Icon name="search-normal-1" size={16} />}
            placeholder={mobile ? t("searchShort") : t("search")}
            aria-label={t("search")}
            className="flex-1"
          />
          {/* Mobile has no Filters button in the toolbar design; the panel exists, so it opens from here. */}
          <Button variant="outline" size="icon" className="relative md:hidden" onClick={() => setFiltersOpen(true)} aria-label={t("filters")}>
            <Icon name="filter" size={20} />
            {activeFilters > 0 && <span className="absolute -end-1 -top-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground">{activeFilters}</span>}
          </Button>
        </div>
        {chips.map((c) => (
          <FilterChip key={c.key} data-flow={`pt-chip-${c.key}`} selected={query.chip === c.key} count={n(chipCount(c.key))} onClick={() => update({ chip: c.key })}>
            {c.short ? (
              <>
                <span className="md:hidden">{c.short}</span>
                <span className="hidden md:inline">{c.label}</span>
              </>
            ) : (
              c.label
            )}
          </FilterChip>
        ))}
        <div className="hidden flex-1 md:block" />
        <Button variant="outline" className="hidden md:inline-flex" onClick={() => setFiltersOpen(true)}>
          <Icon name="filter" size={20} />
          {t("filters")}
          {activeFilters > 0 && <span className="inline-flex h-5 items-center rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">{activeFilters}</span>}
        </Button>
      </div>

      {state === "loading" ? (
        <div className="overflow-hidden rounded-lg border" aria-busy="true">
          {Array.from({ length: PAGE }, (_, i) => (
            <SkeletonRow key={i} className="border-b last:border-0" />
          ))}
        </div>
      ) : state === "error" ? (
        <EmptyState
          icon="warning-2"
          title={t("loadFailed")}
          description={t("loadFailedText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={list.reload}>
              <TryAgainLabel />
            </Button>
          }
        />
      ) : total === 0 ? (
        <EmptyState
          icon="search-normal-1"
          title={t("noResultsTitle")}
          description={t("noResultsText")}
          className="py-12"
          actions={
            <>
              <Button variant="outline" onClick={clearAll}>
                <Icon name="close-circle" size={20} />
                <ClearLabel />
              </Button>
              <IfCan module="patients" action="create">
                <Button asChild>
                  <Link href="/patients/new">
                    <Icon name="user-add" size={20} />
                    <AddLabel />
                  </Link>
                </Button>
              </IfCan>
            </>
          }
        />
      ) : (
        <>
          {/* md+: table */}
          <div className={cn("hidden overflow-hidden rounded-lg border md:block", busy && "opacity-60 transition-opacity")} aria-busy={busy}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-4">
                    <Checkbox data-flow="pt-check-all" checked={sel.pageState(pageIds)} onCheckedChange={(v) => tick(pageIds, v === true)} aria-label={t("selectAll")} />
                  </TableHead>
                  <TableHead className="xl:w-58.5">{t("columns.patient")}</TableHead>
                  <TableHead className="hidden w-30 xl:table-cell">{t("columns.phone")}</TableHead>
                  <TableHead className="hidden w-22.5 xl:table-cell">{t("columns.region")}</TableHead>
                  <TableHead>{t("columns.tags")}</TableHead>
                  <TableHead className="w-26">{t("columns.lastVisit")}</TableHead>
                  <TableHead className="hidden w-14 xl:table-cell">{t("columns.visits")}</TableHead>
                  <TableHead className="w-18">
                    <span className="sr-only">{t("columns.actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody data-flow="pt-rows">
                {pageRows.map((p) => (
                  <PatientRow key={p.id} p={p} selected={sel.has(p.id)} onSelect={(on) => tick([p.id], on)} onView={() => update({ patient: p.id })} />
                ))}
              </TableBody>
            </Table>
          </div>

          {/* mobile: cards + load more */}
          <ul data-flow="pt-rows" className="flex flex-col md:hidden">
            {cards.map((p) => (
              <PatientCard key={p.id} p={p} selecting={selecting} selected={sel.has(p.id)} onLongPress={() => startSelecting(p.id)} onToggle={(on) => tapCard(p.id, on)} />
            ))}
          </ul>
          {list.hasMore && (
            <Button variant="outline" className="h-10 md:hidden" onClick={list.loadMore} loading={list.loadingMore}>
              {t("loadMore")}
            </Button>
          )}

          <Pagination
            className="hidden md:flex"
            page={current}
            pageCount={pageCount}
            onPage={(pg) => update({ page: pg })}
            info={<ShowingLine from={(current - 1) * PAGE + 1} to={Math.min(current * PAGE, total)} total={total} />}
          />
        </>
      )}

      <FiltersPanel open={filtersOpen} onOpenChange={setFiltersOpen} />
      <PatientSheet id={sheetId} onOpenChange={(o) => !o && update({ patient: null })} />
    </section>
  )
}

function ShowingLine({ from, to, total }: { from: number; to: number; total: number }) {
  const t = useTranslations("common.pagination")
  const format = useFormatter()
  return <>{t("showing", { from, to, total: format.number(total, "integer") })}</>
}

function ClearLabel() {
  return <>{useTranslations("common.actions")("clearFilters")}</>
}
function TryAgainLabel() {
  return <>{useTranslations("common.actions")("tryAgain")}</>
}
function AddLabel() {
  return <>{useTranslations("patients")("addPatient")}</>
}

function useRowText(p: ListPatient) {
  const t = useTranslations("patients")
  const locale = useLocale()
  const dates = useDates()
  const sex = p.gender === "unset" ? "—" : t(p.gender === "male" ? "gender.short.male" : "gender.short.female")
  return {
    name: bi(p.name, locale),
    mrnLine: p.age === null ? t("list.mrnLineNoAge", { mrn: bareMrn(p.mrn), sex }) : t("list.mrnLine", { mrn: bareMrn(p.mrn), sex, age: p.age }),
    region: bi(p.city ?? REGIONS[p.region].short, locale),
    lastVisit: p.lastVisit ? dates.short(p.lastVisit) : "—",
  }
}

function PatientRow({ p, selected, onSelect, onView }: { p: ListPatient; selected: boolean; onSelect: (on: boolean) => void; onView: () => void }) {
  const t = useTranslations("patients.list")
  const r = useRowText(p)
  return (
    <TableRow data-state={selected ? "selected" : undefined} aria-selected={selected} className="[tbody_&]:h-15 data-[state=selected]:bg-accent">
      <TableCell>
        <Checkbox data-flow="pt-row-check" checked={selected} onCheckedChange={(v) => onSelect(v === true)} aria-label={t("selectRow", { name: r.name })} />
      </TableCell>
      <TableCell className="min-w-48 xl:max-w-0">
        <div className="flex items-center gap-3">
          <Avatar size="sm">
            <AvatarFallback>{p.initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-medium">{r.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              <bdi dir="ltr">MRN {bareMrn(p.mrn)}</bdi>
              {r.mrnLine.slice(r.mrnLine.indexOf(" · "))}
            </p>
          </div>
        </div>
      </TableCell>
      <TableCell className={cn("hidden xl:table-cell", !p.mobile && "text-muted-foreground")}>
        <bdi dir="ltr">{p.mobile ?? "—"}</bdi>
      </TableCell>
      <TableCell className="hidden xl:table-cell">{r.region}</TableCell>
      <TableCell className="whitespace-normal">
        <PatientTags tags={p.tags} />
      </TableCell>
      <TableCell>{r.lastVisit}</TableCell>
      <TableCell className="hidden font-medium xl:table-cell">{p.visits}</TableCell>
      <TableCell>
        <div className="flex items-center gap-1">
          <Button data-flow="pt-row-view" variant="ghost" size="icon-sm" onClick={onView} aria-label={t("viewPatient", { name: r.name })}>
            <Icon name="eye" size={20} />
          </Button>
          <RowActions patient={p} />
        </div>
      </TableCell>
    </TableRow>
  )
}

/**
 * Patient card · Compact (mobile): opens the full patient page; a long-press (500 ms) starts selection mode. In
 * selection mode the card shows a checkbox at the start and a tap toggles it (Patients List · Selecting).
 */
function PatientCard({
  p,
  selecting,
  selected,
  onToggle,
  onLongPress,
}: {
  p: ListPatient
  selecting: boolean
  selected: boolean
  onToggle: (on: boolean) => void
  onLongPress: () => void
}) {
  const t = useTranslations("patients.list")
  const r = useRowText(p)
  const press = useLongPress(onLongPress, { enabled: !selecting })
  const body = (
    <>
      <Avatar>
        <AvatarFallback>{p.initials}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-start">
        <p className="truncate text-sm font-medium">{r.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          <bdi dir="ltr">MRN {bareMrn(p.mrn)}</bdi>
          {r.mrnLine.slice(r.mrnLine.indexOf(" · "))} · {r.region}
        </p>
        {p.tags.length > 0 && <PatientTags tags={p.tags} />}
        {!selecting && <p className="text-xs text-muted-foreground">{t("lastVisitLine", { date: r.lastVisit })}</p>}
      </div>
    </>
  )
  if (selecting)
    return (
      <li className={cn("border-b last:border-0", selected && "border-transparent")}>
        <div
          data-flow="pt-row-check"
          role="checkbox"
          aria-checked={selected}
          aria-label={t("selectRow", { name: r.name })}
          tabIndex={0}
          onClick={() => onToggle(!selected)}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault()
              onToggle(!selected)
            }
          }}
          className={cn(
            "my-0.5 flex cursor-pointer items-start gap-3 rounded-lg px-2 py-3 outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            selected && "bg-accent"
          )}
        >
          <Checkbox checked={selected} tabIndex={-1} aria-hidden className="pointer-events-none mt-3" />
          {body}
        </div>
      </li>
    )
  return (
    <li data-flow="pt-row-check" className="flex items-start gap-1 border-b last:border-0">
      <Link
        data-flow="pt-row-view"
        href={patientHref(p.id)}
        {...press}
        className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-1 py-3 outline-none select-none [-webkit-touch-callout:none] focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {body}
      </Link>
      <div className="pt-2.5">
        <RowActions patient={p} />
      </div>
    </li>
  )
}
