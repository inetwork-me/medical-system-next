"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { ApiError, VISIT_FILTERS, exportVisits, getVisitMissingCounts, listVisits, type ApiVisitFilter, type ApiVisitList, type ApiVisitQuery, type ApiVisitRow } from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Link, usePathname, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { visitHref } from "./href"
import { Latin, InitialsAvatar } from "./parts"
import { LEFT_AFTER_HOURS, PAYERS, type Payer, type VisitStatus } from "./visits-data"

/*
 * Records > Visits on the API (REC-02). The same screen as the sample list in visits.tsx: the server filters, searches, counts
 * and pages. Search waits 150 ms after the last key. "Show more" reads the next server page and adds it below. The sample
 * list stays for the sample build.
 */

const FILTERS_COMPACT: ApiVisitFilter[] = ["today", "here", "open"]
const PAGE_WIDE = 7
const PAGE_COMPACT = 6
/** The list is "wide" (table) from this width of its own card, as the container query of the sample list. */
const WIDE_FROM = 896
const SEARCH_WAIT_MS = 150

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)
const isFilter = (x: string | null): x is ApiVisitFilter => !!x && (VISIT_FILTERS as string[]).includes(x)

const STATUS: Record<ApiVisitRow["status"], VisitStatus> = { waiting: "waiting", with_doctor: "withDoctor", checked_out: "checkedOut", not_checked_out: "notCheckedOut" }
const STATUS_TONE: Record<VisitStatus, StatusTone> = { waiting: "neutral", withDoctor: "info", checkedOut: "success", notCheckedOut: "warning" }
const TYPE_KEY: Record<string, "followUp" | "new" | "urgent" | "procedure" | "labOnly"> = { follow_up: "followUp", new: "new", urgent: "urgent", procedure: "procedure", lab_only: "labOnly" }

const initialsOf = (name: string) => {
  const w = name.replace(/^(Dr\.|د\.)\s*/, "").split(/\s+/).filter(Boolean)
  return `${w[0]?.[0] ?? ""}${w.length > 1 ? (w.at(-1)?.[0] ?? "") : ""}`.toUpperCase()
}

/* ------------------------------------------------------------------ data */

type Loaded = { key: string; rows: ApiVisitRow[]; meta: ApiVisitList["meta"]; page: number }

/**
 * One filter, search and clinic at a time. A change reads page 1 again (the request in flight is aborted); "more" reads the
 * next page and adds its rows. The numbers on the chips and the clinic list come from page 1.
 */
function useVisits(view: ApiVisitQuery, perPage: number) {
  const tl = useTranslations("records.visits")
  const key = `${view.filter}|${view.q}|${view.clinic ?? ""}|${perPage}`
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [clinics, setClinics] = React.useState<ApiVisitList["meta"]["clinics"]>(undefined)

  React.useEffect(() => {
    const ctl = new AbortController()
    listVisits({ filter: view.filter, q: view.q, clinic: view.clinic }, 1, perPage, ctl.signal)
      .then((res) => {
        if (res.meta.clinics) setClinics(res.meta.clinics)
        setFailedKey(null)
        setLoaded({ key, rows: res.data, meta: res.meta, page: 1 })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailedKey(key)
      })
    return () => ctl.abort()
  }, [key, attempt, view.filter, view.q, view.clinic, perPage])

  const more = React.useCallback(function again() {
    if (!loaded || loaded.key !== key || loadingMore) return
    setLoadingMore(true)
    listVisits({ filter: view.filter, q: view.q, clinic: view.clinic }, loaded.page + 1, perPage)
      .then((res) => setLoaded((cur) => (cur && cur.key === key ? { ...cur, rows: [...cur.rows, ...res.data], meta: res.meta, page: res.meta.page } : cur)))
      .catch(() => toast.error(tl("loadFailed"), { description: tl("loadFailedText"), retry: again }))
      .finally(() => setLoadingMore(false))
  }, [loaded, key, loadingMore, view.filter, view.q, view.clinic, perPage, tl])

  const current = loaded && loaded.key === key ? loaded : null
  return {
    rows: current?.rows ?? null,
    meta: current?.meta ?? loaded?.meta ?? null,
    clinics,
    failed: failedKey === key,
    loadingMore,
    more,
    reload: () => {
      setFailedKey(null)
      setAttempt((n) => n + 1)
    },
  }
}

/** True from this card width up (the table); false below it (the cards). */
function useWide(ref: React.RefObject<HTMLElement | null>) {
  const [wide, setWide] = React.useState(true)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => setWide(el.getBoundingClientRect().width >= WIDE_FROM)
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return wide
}

/* ------------------------------------------------------------------ list */

export type VisitsView = ApiVisitQuery & { total: number | null; day: string }

/**
 * The live Visits list. `onView` hands the header's Export the filter, search and clinic in view and how many rows they hold.
 * Without `records.visit.view` the list shows the no-access state (the API refuses the read as well).
 */
export function LiveVisitsList({ onView }: { onView?: (view: VisitsView) => void }) {
  const t = useTranslations("records.visits")
  const ta = useTranslations("common.availability")
  const tf = useTranslations("records.frame")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const canView = useHolds("records.visit.view")
  const canFix = useHolds("records.patient_ids.edit")
  const ref = React.useRef<HTMLElement>(null)
  const wide = useWide(ref)

  const asked = params.get("filter")
  const filter: ApiVisitFilter = isFilter(asked) ? asked : "today"
  const setFilter = (f: ApiVisitFilter) => router.replace(f === "today" ? pathname : `${pathname}?filter=${f}`, { scroll: false })
  const [text, setText] = React.useState("")
  const [q, setQ] = React.useState("")
  const [clinic, setClinic] = React.useState<number | null>(null)
  React.useEffect(() => {
    const id = window.setTimeout(() => setQ(text.trim()), SEARCH_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [text])

  const perPage = wide ? PAGE_WIDE : PAGE_COMPACT
  const view = React.useMemo<ApiVisitQuery>(() => ({ filter, q, clinic }), [filter, q, clinic])
  const data = useVisits(view, canView ? perPage : PAGE_WIDE)
  const meta = data.meta
  const locked = meta?.clinic_locked ?? null
  const total = data.rows && meta ? meta.total : null

  React.useEffect(() => onView?.({ ...view, clinic: locked ? null : clinic, total, day: meta?.today ?? "" }), [onView, view, locked, clinic, total, meta?.today])

  const [nationality, setNationality] = React.useState(0)
  React.useEffect(() => {
    if (!canFix) return
    const ctl = new AbortController()
    getVisitMissingCounts(ctl.signal)
      .then((res) => setNationality(res.data.nationality.visits))
      .catch(() => setNationality(0))
    return () => ctl.abort()
  }, [canFix])

  const counts = meta?.counts
  const label = (f: ApiVisitFilter, short?: boolean) => {
    const n = counts ? counts[f] : 0
    return short && f !== "month" ? t(`filterShort.${f}`, { n }) : t(`filter.${f}`, { n })
  }
  const clear = () => {
    setText("")
    setQ("")
    setClinic(null)
    setFilter("today")
  }

  if (!canView) {
    return (
      <section className="rounded-xl border bg-card">
        <EmptyState icon="lock" title={tf("noAccess")} description={tf("noAccessText")} className="py-16" />
      </section>
    )
  }

  const rows = data.rows
  const shown = rows?.length ?? 0

  return (
    <section ref={ref} aria-labelledby="rec-visits" className="@container/vis flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/vis:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rec-visits" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
      </header>
      {canFix && nationality > 0 && (
        <div role="alert" className="flex flex-col gap-3 rounded-lg bg-warning-soft p-3 text-warning-soft-foreground @4xl/vis:flex-row @4xl/vis:items-center">
          <span className="flex min-w-0 flex-1 items-start gap-2 text-xs">
            <Icon name="warning-2" size={18} className="shrink-0" />
            {t("fixStrip", { n: nationality })}
          </span>
          <span className="flex flex-col items-start gap-1 max-@4xl/vis:w-full">
            <Button size="sm" variant="outline" className="bg-card text-foreground max-@4xl/vis:w-full" disabled>
              {t("fixNow")}
            </Button>
            <span className="text-[11px] leading-none">{ta("notAvailable")}</span>
          </span>
        </div>
      )}
      <div className="flex flex-col gap-2 @4xl/vis:flex-row @4xl/vis:items-center">
        <Input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/vis:w-70"
        />
        <div className="hidden items-center gap-0.5 rounded-md bg-muted p-[3px] @4xl/vis:ms-auto @4xl/vis:flex">
          <Segmented
            size="sm"
            value={filter}
            onValueChange={setFilter}
            aria-label={t("filter.label")}
            className="bg-transparent p-0 *:h-6"
            options={VISIT_FILTERS.map((f) => ({ value: f, label: label(f) }))}
          />
          <Select value={String(locked ?? clinic ?? "all")} onValueChange={(v) => setClinic(v === "all" ? null : Number(v))} disabled={locked !== null}>
            <SelectTrigger size="sm" aria-label={t("clinic")} className="h-6 border-0 bg-transparent px-2.5 text-xs text-muted-foreground shadow-none hover:text-foreground data-[state=open]:bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all">{t("allClinics")}</SelectItem>
              {(data.clinics ?? []).map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {locale === "ar" ? c.name_ar : c.name_en}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "today"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 @4xl/vis:hidden"
          options={FILTERS_COMPACT.map((f) => ({ value: f, label: label(f, true) }))}
        />
      </div>
      {data.failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-sm font-medium">{t("loadFailed")}</p>
            <p className="text-xs text-muted-foreground">{t("loadFailedText")}</p>
          </div>
          <Button variant="outline" onClick={data.reload}>
            {tc("tryAgain")}
          </Button>
        </div>
      ) : rows === null ? (
        <div aria-busy aria-live="polite" className="overflow-hidden rounded-lg border">
          {Array.from({ length: perPage }).map((_, i) => (
            <SkeletonRow key={i} className="border-b last:border-0" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon="calendar-2"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={clear}>
              {t("clear")}
            </Button>
          }
        />
      ) : (
        <>
          {wide ? <LiveVisitsTable rows={rows} today={meta?.today ?? ""} /> : <LiveVisitCards rows={rows} today={meta?.today ?? ""} />}
          {wide ? (
            <footer className="flex items-center gap-3">
              <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
                {t(`showing.${filter}`, { shown, total: total ?? shown })}
              </span>
              {total !== null && shown < total && (
                <Button variant="outline" size="sm" onClick={data.more} disabled={data.loadingMore}>
                  {t("showMore")}
                </Button>
              )}
            </footer>
          ) : (
            total !== null &&
            shown < total && (
              <Button variant="outline" size="sm" className="w-full" onClick={data.more} disabled={data.loadingMore}>
                {t("showMoreN", { n: total - shown })}
              </Button>
            )
          )}
        </>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ rows */

function useRowText(today: string) {
  const t = useTranslations("records.visits")
  const ty = useTranslations("records.visits.type")
  const tn = useTranslations("records.visits.notOut")
  const locale = useLocale()
  const dates = useDates()
  const pick = (en: string, ar: string) => (locale === "ar" && ar ? ar : en)
  return {
    pick,
    time: (v: ApiVisitRow) => (v.day === today ? v.time : `${dates.dayMonth(v.day)} · ${v.time}`),
    type: (v: ApiVisitRow) => {
      const k = v.type ? TYPE_KEY[v.type] : undefined
      return k ? ty(k) : (v.type ?? "")
    },
    payer: (v: ApiVisitRow) => {
      const p = v.payer ? PAYERS[v.payer as Payer] : undefined
      return p ? pick(p.en, p.ar) : (v.payer ?? "")
    },
    reason: (v: ApiVisitRow) =>
      v.not_out?.kind === "doctor" && v.not_out.time ? tn("doctor", { time: v.not_out.time, h: LEFT_AFTER_HOURS }) : tn("endOfDay", { date: dates.dayMonth(v.not_out?.date ?? v.day) }),
    missing: (v: ApiVisitRow) => (v.missing === "nationality" ? t("missing.nationality") : v.missing === "id" ? t("missing.id") : null),
    doctor: (v: ApiVisitRow) => (v.doctor ? pick(v.doctor.name_en, v.doctor.name_ar) : ""),
    clinic: (v: ApiVisitRow) => (v.clinic ? pick(v.clinic.name_en, v.clinic.name_ar) : ""),
    patient: (v: ApiVisitRow) => (v.patient ? pick(v.patient.name_en, v.patient.name_ar) : ""),
  }
}

function Badge({ status }: { status: ApiVisitRow["status"] }) {
  const t = useTranslations("records.visits.status")
  const s = STATUS[status]
  return <StatusBadge tone={STATUS_TONE[s]}>{t(s)}</StatusBadge>
}

function LiveVisitsTable({ rows, today }: { rows: ApiVisitRow[]; today: string }) {
  const t = useTranslations("records.visits")
  const x = useRowText(today)
  const th = "h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-3 align-middle first:ps-4 last:pe-4"
  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[140px]" />
          <col className="w-[20%]" />
          <col className="w-[20%]" />
          <col className="w-[122px]" />
          <col className="w-[132px]" />
          <col className="w-[160px]" />
          <col className="w-[104px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.visit")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.clinicDoctor")}</th>
            <th className={th}>{t("col.type")}</th>
            <th className={th}>{t("col.payer")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => {
            const name = x.patient(v)
            return (
              <tr key={v.id} className={cn("border-t", v.status === "not_checked_out" && "bg-warning-soft/60")}>
                <td className={cn(td, "text-xs")}>
                  <span className="flex flex-col gap-0.5">
                    <Latin className="text-foreground">{v.number}</Latin>
                    <span className="text-muted-foreground">{x.time(v)}</span>
                  </span>
                </td>
                <td className={td}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <InitialsAvatar initials={initialsOf(v.patient?.name_en ?? "")} />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-foreground">{name}</span>
                      <Latin className="text-xs text-muted-foreground">{v.patient?.mrn ?? ""}</Latin>
                    </span>
                  </span>
                </td>
                <td className={td}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-foreground">{x.clinic(v)}</span>
                    <span className="truncate text-xs text-muted-foreground">{x.doctor(v)}</span>
                  </span>
                </td>
                <td className={cn(td, "text-muted-foreground")}>{x.type(v)}</td>
                <td className={cn(td, "truncate text-foreground")}>{x.payer(v)}</td>
                <td className={td}>
                  <span className="flex flex-col items-start gap-1">
                    <Badge status={v.status} />
                    {v.status === "not_checked_out" ? (
                      <span className="text-xs text-muted-foreground">{x.reason(v)}</span>
                    ) : (
                      v.missing && <span className="text-xs text-warning-soft-foreground">{x.missing(v)}</span>
                    )}
                  </span>
                </td>
                <td className={cn(td, "text-end")}>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={visitHref(v.number)} aria-label={t("openLabel", { no: v.number, name })}>
                      {t("open")}
                    </Link>
                  </Button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function LiveVisitCards({ rows, today }: { rows: ApiVisitRow[]; today: string }) {
  const t = useTranslations("records.visits")
  const x = useRowText(today)
  return (
    <ul className="flex flex-col">
      {rows.map((v) => (
        <li key={v.id} className="border-b last:border-b-0">
          <Link
            href={visitHref(v.number)}
            aria-label={t("openLabel", { no: v.number, name: x.patient(v) })}
            className="flex items-center gap-2.5 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <InitialsAvatar initials={initialsOf(v.patient?.name_en ?? "")} className="self-start" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-sm text-foreground">{x.patient(v)}</span>
              <span className="text-xs text-muted-foreground">{t("cardLine", { time: x.time(v), clinic: x.clinic(v), type: x.type(v) })}</span>
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge status={v.status} />
                {v.missing && <StatusBadge tone="warning">{x.missing(v)}</StatusBadge>}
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

/* ------------------------------------------------------------------ export */

/** Export (Visits header): the server's CSV of the rows in view, named with the day the list reports. The server logs it. */
export function useExportLiveVisits() {
  const t = useTranslations("records.visits")
  const locale = useLocale()
  const run = async (view: ApiVisitQuery, day: string): Promise<void> => {
    try {
      const blob = await exportVisits(view, locale === "ar" ? "ar" : "en")
      saveBlob(blob, `visits-${day}.csv`)
      toast.success(t("exportToast"), { description: t("exportToastText") })
    } catch (e) {
      if (e instanceof ApiError && e.code === "export_too_large") toast.warning(t("exportTooMany"), { description: t("exportTooManyText") })
      else toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void run(view, day) })
    }
  }
  return run
}
