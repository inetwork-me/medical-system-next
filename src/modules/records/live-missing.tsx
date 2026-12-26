"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { ApiError, exportMissing, listMissing, sendToReception, type ApiMissingList, type ApiMissingRow, type ApiMissingRule } from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Link, usePathname, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon, type IconName } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useBackToReturn } from "@/modules/reports/return-back"
import { RecordsFrame } from "./frame"
import { VISITS_HREF, receptionHref } from "./href"
import { LiveAddIdDialog, LiveAddNationalityDialog, useNationalities, useNationalityName, type SavedIds } from "./live-missing-dialogs"
import { InitialsAvatar, Latin } from "./parts"
import { useIdText } from "./visit-page"

/* Visits with missing data on the API (REC-04). The screen is the mock page's (missing.tsx): same tiles, rule filter, rows per
 * patient, Add nationality / Add ID number, Send list to reception. What the API has no data for yet is shown switched off with
 * its reason: the diagnosis-code rule (needs the visit notes), Remind (needs the doctors' reminders) and Back to the MOH return
 * (needs that page). */

const PAGE_WIDE = 7
const PAGE_COMPACT = 6
const WIDE_FROM = 896
const SEARCH_WAIT_MS = 150
const RULE_ICON: Record<ApiMissingRule | "diagnosis", IconName> = { nationality: "global", id: "personalcard", diagnosis: "document-text" }

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

type Loaded = { key: string; rows: ApiMissingRow[]; meta: ApiMissingList["meta"]; page: number }

/** The page's data: page 1 for the rule, search and period (a new view drops the old rows), Show more appends the next server pages. */
function useMissing(rule: ApiMissingRule, period: string | undefined, q: string, perPage: number) {
  const tl = useTranslations("records.visits")
  const key = `${rule}|${period ?? ""}|${q}|${perPage}`
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [counts, setCounts] = React.useState<ApiMissingList["meta"] | null>(null)

  React.useEffect(() => {
    const ctl = new AbortController()
    listMissing({ rule, period, q }, 1, perPage, ctl.signal)
      .then((res) => {
        setFailedKey(null)
        setCounts(res.meta)
        setLoaded({ key, rows: res.data, meta: res.meta, page: 1 })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailedKey(key)
      })
    return () => ctl.abort()
  }, [key, attempt, rule, period, q, perPage])

  const more = React.useCallback(function again() {
    if (!loaded || loaded.key !== key || loadingMore) return
    setLoadingMore(true)
    listMissing({ rule, period, q }, loaded.page + 1, perPage)
      .then((res) => setLoaded((cur) => (cur && cur.key === key ? { ...cur, rows: [...cur.rows, ...res.data], meta: res.meta, page: res.meta.page } : cur)))
      .catch(() => toast.error(tl("loadFailed"), { description: tl("loadFailedText"), retry: again }))
      .finally(() => setLoadingMore(false))
  }, [loaded, key, loadingMore, rule, period, q, perPage, tl])

  const current = loaded && loaded.key === key ? loaded : null
  return {
    rows: current?.rows ?? null,
    meta: current?.meta ?? counts,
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

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")

/** "Khaled" / "Nora": the short name of whoever saved it. */
const shortName = (full: string | null) => (full ?? "").replace(/^(Dr\.|د\.)\s*/, "").split(" ")[0] ?? ""

type View = { rule: ApiMissingRule | "diagnosis"; period: string | undefined; from: string | undefined; fixed: string | undefined }

function useView(): View {
  const params = useSearchParams()
  const asked = params.get("rule")
  const rule = asked === "id" ? "id" : asked === "dx" ? "diagnosis" : "nationality"
  const period = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get("period") ?? "") ? params.get("period")! : undefined
  return { rule, period, from: params.get("from") ?? undefined, fixed: params.get("fixed") ?? undefined }
}

/** Send list to reception on the API: the server builds the list from the rule and month; View list opens it. */
function useSend(rule: ApiMissingRule, period: string | undefined, from: string | undefined) {
  const t = useTranslations("records.missingView")
  const tl = useTranslations("records.missingView.live")
  const router = useRouter()
  const [busy, setBusy] = React.useState(false)
  const run = React.useCallback(
    async function again(): Promise<void> {
      setBusy(true)
      try {
        const { id } = (await sendToReception({ rule, period, from_return: from })).data
        toast.success(t("sentToast"), { description: t("sentToastText"), action: { label: t("viewList"), onClick: () => router.push(receptionHref(String(id))) } })
      } catch (e) {
        if (e instanceof ApiError && e.reason === "nothing_to_send") toast.warning(tl("nothingToSend"), { description: tl("nothingToSendText") })
        else if (e instanceof ApiError && e.reason === "list_too_large") toast.warning(tl("tooManyToSend"), { description: tl("tooManyToSendText") })
        else toast.error(tl("sendFailed"), { description: tl("sendFailedText"), retry: () => void again() })
      } finally {
        setBusy(false)
      }
    },
    [rule, period, from, t, tl, router]
  )
  return { busy, run }
}

/** Export the list (mobile ⋯): the server's CSV, logged there. Needs records.visit.export. */
function useExport(rule: ApiMissingRule, period: string | undefined, q: string) {
  const t = useTranslations("records.visits")
  const locale = useLocale()
  return React.useCallback(
    async function again(): Promise<void> {
      try {
        const blob = await exportMissing({ rule, period, q }, locale === "ar" ? "ar" : "en")
        saveBlob(blob, `missing-${rule}-${period ?? "month"}.csv`)
        toast.success(t("exportToast"), { description: t("exportToastText") })
      } catch (e) {
        if (e instanceof ApiError && e.code === "export_too_large") toast.warning(t("exportTooMany"), { description: t("exportTooManyText") })
        else toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void again() })
      }
    },
    [rule, period, q, locale, t]
  )
}

/* ------------------------------------------------------------------ page */

export function LiveMissingPage() {
  const t = useTranslations("records.missingView")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.records")
  const ta = useTranslations("common.availability")
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const view = useView()
  const canFix = useHolds("records.patient_ids.edit")
  const canExport = useHolds("records.visit.export")
  const back = useBackToReturn(view.from)
  const dx = view.rule === "diagnosis"
  // The diagnosis rule has no data yet: the page reads the numbers of the first rule and shows that tab switched off.
  const rule: ApiMissingRule = view.rule === "diagnosis" ? "nationality" : view.rule
  const ref = React.useRef<HTMLElement>(null)
  const wide = useWide(ref)
  const [text, setText] = React.useState("")
  const [q, setQ] = React.useState("")
  React.useEffect(() => {
    const id = window.setTimeout(() => setQ(text.trim()), SEARCH_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [text])
  const perPage = dx ? 1 : wide ? PAGE_WIDE : PAGE_COMPACT
  const data = useMissing(rule, view.period, dx ? "" : q, canFix ? perPage : 1)
  const meta = data.meta
  const period = meta?.period ?? view.period
  const send = useSend(rule, period, view.from)
  const exportList = useExport(rule, period, q)
  const [saved, setSaved] = React.useState<{ id: number; ids: SavedIds; row: ApiMissingRow } | null>(null)
  const [adding, setAdding] = React.useState<ApiMissingRow | null>(null)

  const setRule = (r: ApiMissingRule) => {
    const next = new URLSearchParams(params.toString())
    next.set("rule", r)
    next.delete("fixed")
    router.replace(`${pathname}?${next.toString()}`, { scroll: false })
  }
  const onSaved = (ids: SavedIds, row: ApiMissingRow) => {
    setSaved({ id: row.patient.id, ids, row })
    if (rule === "nationality") {
      const next = new URLSearchParams(params.toString())
      next.set("fixed", String(row.patient.id))
      router.replace(`${pathname}?${next.toString()}`, { scroll: false })
    }
    data.reload()
  }

  const crumbs = [
    { label: tn("records"), href: "/records" },
    { label: tt("visits"), href: VISITS_HREF },
  ]
  const canSend = canFix && !dx && !!data.rows?.length
  const header = canFix && !dx && (
    <Button variant="outline" onClick={() => void send.run()} disabled={!canSend || send.busy}>
      <Icon name="send-2" size={18} />
      {t("send")}
    </Button>
  )

  return (
    <>
      <PageTitle title={t(`title.${view.rule}`)} crumbs={crumbs} back={VISITS_HREF} />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={VISITS_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t(`short.${view.rule}`)}</h1>
        {canFix && (
          <ActionMenu
            title={t(`title.${view.rule}`)}
            trigger={
              <Button variant="ghost" size="icon" aria-label={t("more")}>
                <Icon name="more" size={20} />
              </Button>
            }
            groups={[
              [
                !dx && { key: "send", icon: "send-2", label: t("send"), onSelect: () => void send.run(), disabled: !canSend || send.busy },
                { key: "list", icon: "clipboard-text", label: t("openList"), onSelect: () => router.push(receptionHref()) },
                canExport && !dx && { key: "export", icon: "export", label: t("export"), onSelect: () => void exportList(), disabled: !data.rows?.length },
                !!view.from &&
                  (back !== null
                    ? { key: "ret", icon: "arrow-left", label: t("backToMoh"), onSelect: () => router.push(back) }
                    : { key: "ret", icon: "arrow-left", label: `${t("backToMoh")} · ${ta("notAvailable")}`, disabled: true }),
              ],
            ]}
          />
        )}
      </div>
      <RecordsFrame tab="visits" actions={header || undefined}>
        {!canFix ? (
          <div className="rounded-xl border bg-card">
            <EmptyState icon="lock" title={t("noAccess")} description={t("noAccessText")} className="py-16" />
          </div>
        ) : (
          <MissingList
            sectionRef={ref}
            wide={wide}
            view={view}
            rule={rule}
            data={data}
            text={text}
            onText={setText}
            q={q}
            onRule={setRule}
            onAdd={setAdding}
            saved={saved && view.fixed === String(saved.id) ? saved : null}
          />
        )}
      </RecordsFrame>
      {adding && meta && rule === "nationality" && (
        <LiveAddNationalityDialog row={adding} period={meta.period} today={meta.today} onOpenChange={(o) => !o && setAdding(null)} onSaved={onSaved} onStale={data.reload} />
      )}
      {adding && meta && rule === "id" && <LiveAddIdDialog row={adding} period={meta.period} today={meta.today} onOpenChange={(o) => !o && setAdding(null)} onSaved={onSaved} onStale={data.reload} />}
    </>
  )
}

function MissingList({
  sectionRef,
  wide,
  view,
  rule,
  data,
  text,
  onText,
  q,
  onRule,
  onAdd,
  saved,
}: {
  sectionRef: React.RefObject<HTMLElement | null>
  wide: boolean
  view: View
  rule: ApiMissingRule
  data: ReturnType<typeof useMissing>
  text: string
  onText: (v: string) => void
  q: string
  onRule: (r: ApiMissingRule) => void
  onAdd: (row: ApiMissingRow) => void
  saved: { id: number; ids: SavedIds; row: ApiMissingRow } | null
}) {
  const t = useTranslations("records.missingView")
  const tc = useTranslations("common.actions")
  const tl = useTranslations("records.visits")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const dates = useDates()
  const nationalities = useNationalities()
  const nationalityName = useNationalityName(nationalities)
  const dx = view.rule === "diagnosis"
  const meta = data.meta
  const rows = data.rows
  const shown = rows?.length ?? 0
  const total = rows && meta ? meta.total : null
  const counts = meta?.counts
  const c = counts ? counts[rule] : { visits: 0, patients: 0 }
  const month = meta ? dates.monthName(`${meta.period}-01`) : ""
  const monthLong = meta ? dates.monthLong(`${meta.period}-01`) : ""
  const fixedToday = meta?.fixed_today
  const back = useBackToReturn(view.from)
  const last = fixedToday?.last
  const lastName = last ? (locale === "ar" ? last.patient_name_ar : last.patient_name_en) : ""
  const fixLine = last ? t("fixedLine", { name: lastName, who: shortName(last.by), time: last.time }) : t("tile.nothing")
  const label = (r: ApiMissingRule | "diagnosis", short?: boolean) => t(short ? `filterShort.${r}` : `filter.${r}`, { n: r === "diagnosis" ? "—" : (counts?.[r].patients ?? 0) })

  let fixedStrip: React.ReactNode = null
  if (saved && meta && rule === "nationality") {
    const p = saved.row.patient
    fixedStrip = t(`fixedStrip.${p.gender === "female" ? "f" : "m"}`, {
      name: locale === "ar" ? p.name_ar : p.name_en,
      nationality: nationalityName(saved.ids.nationality),
      how: t("yakeenNot"),
      n: saved.ids.visits_filled,
      month,
      left: saved.ids.left.nationality,
    })
  }

  return (
    <section ref={sectionRef} aria-labelledby="rec-missing" className="@container/mis flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/mis:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rec-missing" className="text-lg font-semibold text-foreground">
          {t(`title.${view.rule}`)}
        </h2>
        {!dx && meta && <p className="text-xs text-muted-foreground">{t("subtitle", { month: monthLong, visits: c.visits, patients: c.patients })}</p>}
      </header>
      <div
        className={cn("flex flex-col gap-3 rounded-lg p-3 @4xl/mis:flex-row @4xl/mis:items-center", fixedStrip ? "bg-success-soft text-success-soft-foreground" : "bg-info-soft text-info-soft-foreground")}
        role={fixedStrip ? "status" : undefined}
      >
        <span className="flex min-w-0 flex-1 items-start gap-2 text-xs">
          <Icon name={fixedStrip ? "tick-circle" : "info-circle"} size={18} className="shrink-0" />
          {fixedStrip ?? t(`info.${view.rule}`)}
        </span>
        {view.from &&
          (back !== null ? (
            <Button size="sm" variant="outline" className="bg-card text-foreground max-@4xl/mis:w-full" asChild>
              <Link href={back}>{t("backToReturn")}</Link>
            </Button>
          ) : (
            <Button size="sm" variant="outline" className="bg-card text-foreground max-@4xl/mis:w-full" disabled>
              {t("backToReturn")} · {ta("notAvailable")}
            </Button>
          ))}
      </div>
      {!dx && (
        <>
          <div className="hidden grid-cols-3 gap-3 @4xl/mis:grid">
            <Tile icon={RULE_ICON[rule]} label={t("tile.missing")} value={String(c.visits)} valueClass={c.visits ? "text-warning" : "text-success"} sub={t("patients", { n: c.patients })} />
            <Tile icon="tick-circle" label={t("tile.fixed")} value={String(fixedToday?.visits ?? 0)} valueClass={fixedToday?.visits ? "text-success" : undefined} sub={fixedToday?.visits ? fixLine : t("tile.nothing")} />
          </div>
          <dl className="flex flex-col @4xl/mis:hidden">
            <Row label={t("tile.missing")} value={t("missingLine", { visits: c.visits, patients: c.patients })} className={c.visits ? "text-warning-soft-foreground" : "text-success"} />
            {!!fixedToday?.visits && <Row label={t("tile.fixed")} value={t("fixedShort", { n: fixedToday.visits, name: lastName })} className="text-success" />}
          </dl>
        </>
      )}
      <div className="flex flex-col gap-2 @4xl/mis:flex-row @4xl/mis:items-center">
        <Input
          type="search"
          value={text}
          onChange={(e) => onText(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/mis:w-70"
          disabled={dx}
        />
        <div className="flex items-center gap-2 @4xl/mis:ms-auto">
          <Segmented
            size="sm"
            value={rule}
            onValueChange={onRule}
            aria-label={t("filter.label")}
            className="*:h-6 max-@4xl/mis:flex-1 [&_label]:text-xs"
            options={(["nationality", "id"] as const).map((r) => ({ value: r, label: wide ? label(r) : label(r, true) }))}
          />
          <span className="flex shrink-0 flex-col items-start text-xs text-muted-foreground" aria-disabled>
            <span className="opacity-60">{label("diagnosis", !wide)}</span>
            <span>{ta("notAvailable")}</span>
          </span>
        </div>
      </div>
      {dx ? (
        <EmptyState icon="lock" title={t("title.diagnosis")} description={ta("notAvailable")} className="py-12" />
      ) : data.failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-sm font-medium">{tl("loadFailed")}</p>
            <p className="text-xs text-muted-foreground">{tl("loadFailedText")}</p>
          </div>
          <Button variant="outline" onClick={data.reload}>
            {tc("tryAgain")}
          </Button>
        </div>
      ) : rows === null ? (
        <div aria-busy aria-live="polite" className="overflow-hidden rounded-lg border">
          {Array.from({ length: wide ? PAGE_WIDE : PAGE_COMPACT }).map((_, i) => (
            <SkeletonRow key={i} className="border-b last:border-0" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={q ? "search-normal-1" : "tick-circle"}
          title={q ? t("noResults") : t(`allDone.${rule}`)}
          description={q ? t("noResultsText") : t("allDoneText")}
          className="py-12"
          actions={
            q ? (
              <Button variant="outline" onClick={() => onText("")}>
                {t("clear")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {wide ? (
            <LiveMissingTable rule={rule} rows={rows} today={meta?.today ?? ""} month={month} onAdd={onAdd} nationalityName={nationalityName} />
          ) : (
            <LiveMissingCards rule={rule} rows={rows} onAdd={onAdd} nationalityName={nationalityName} />
          )}
          {wide ? (
            <footer className={cn("flex items-center gap-3", (total ?? shown) <= PAGE_WIDE && "hidden")}>
              <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
                {t("showing", { shown, total: total ?? shown })}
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

function Row({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className="flex items-start gap-3 border-b py-3 last:border-b-0">
      <dt className="w-[140px] shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("text-sm text-foreground", className)}>{value}</dd>
    </div>
  )
}

function Tile({ icon, label, value, sub, valueClass }: { icon: IconName; label: string; value: string; sub: string; valueClass?: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon name={icon} size={18} />
        {label}
      </span>
      <span className={cn("text-2xl font-semibold text-foreground", valueClass)}>{value}</span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}

/** "4 · last 23 Nov" / "1 · on 9 Nov" / "1 · today". */
function useVisitsText(today: string) {
  const t = useTranslations("records.missingView")
  const dates = useDates()
  return (r: ApiMissingRow) => {
    if (r.visits === 1) return r.last_day === today ? t("onToday", { n: 1 }) : t("onDay", { n: 1, date: dates.dayMonth(r.last_day) })
    return t("lastDay", { n: r.visits, date: dates.dayMonth(r.last_day) })
  }
}

type NameOf = (key: string | null) => string

function LiveMissingTable({ rule, rows, today, month, onAdd, nationalityName }: { rule: ApiMissingRule; rows: ApiMissingRow[]; today: string; month: string; onAdd: (r: ApiMissingRow) => void; nationalityName: NameOf }) {
  const t = useTranslations("records.missingView")
  const locale = useLocale()
  const idText = useIdText()
  const visitsText = useVisitsText(today)
  const th = "h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-3 align-middle first:ps-4 last:pe-4"
  const idRule = rule === "id"
  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className={idRule ? "w-[26%]" : "w-[22%]"} />
          <col className="w-[16%]" />
          <col className="w-[14%]" />
          <col className={idRule ? "w-[14%]" : "w-[18%]"} />
          <col />
          <col className="w-[156px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.visits", { month })}</th>
            <th className={th}>{t("col.clinic")}</th>
            <th className={th}>{idRule ? t("col.nationality") : t("col.idOnFile")}</th>
            <th className={th}>{t(`col.${rule}`)}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const p = r.patient
            const name = locale === "ar" ? p.name_ar : p.name_en
            const none = !p.id_type || !p.id_number
            return (
              <tr key={p.id} className="border-t">
                <td className={td}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <InitialsAvatar initials={initialsOf(p.name_en)} />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-foreground">{name}</span>
                      <Latin className="text-xs text-muted-foreground">{p.mrn}</Latin>
                    </span>
                  </span>
                </td>
                <td className={cn(td, "text-foreground")}>{visitsText(r)}</td>
                <td className={cn(td, "truncate text-muted-foreground")}>{r.clinic ? (locale === "ar" ? r.clinic.name_ar : r.clinic.name_en) : "—"}</td>
                {idRule ? (
                  <td className={cn(td, "text-foreground")}>{nationalityName(p.nationality)}</td>
                ) : (
                  <td className={cn(td, none ? "text-warning-soft-foreground" : "text-muted-foreground")}>{idText({ idType: p.id_type ?? undefined, idNumber: p.id_number ?? undefined })}</td>
                )}
                <td className={td}>
                  <StatusBadge tone="warning">{idRule ? t("missingId") : t("missing")}</StatusBadge>
                </td>
                <td className={cn(td, "text-end")}>
                  <Button size="sm" variant={i === 0 ? "default" : "outline"} onClick={() => onAdd(r)} aria-label={t(`addLabel.${idRule ? "id" : "nationality"}`, { name })}>
                    {t(`addAction.${idRule ? "id" : "nationality"}`)}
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

function LiveMissingCards({ rule, rows, onAdd, nationalityName }: { rule: ApiMissingRule; rows: ApiMissingRow[]; onAdd: (r: ApiMissingRow) => void; nationalityName: NameOf }) {
  const t = useTranslations("records.missingView")
  const locale = useLocale()
  const idText = useIdText()
  return (
    <ul className="flex flex-col">
      {rows.map((r) => {
        const p = r.patient
        const name = locale === "ar" ? p.name_ar : p.name_en
        const second = rule === "id" ? (p.nationality ? nationalityName(p.nationality) : "") : idText({ idType: p.id_type ?? undefined, idNumber: p.id_number ?? undefined })
        const clinic = r.clinic ? (locale === "ar" ? r.clinic.name_ar : r.clinic.name_en) : "—"
        return (
          <li key={p.id} className="flex items-center gap-2.5 border-b py-3 last:border-b-0">
            <InitialsAvatar initials={initialsOf(p.name_en)} className="self-start" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-sm text-foreground">{name}</span>
              <span className="text-xs text-muted-foreground">{t("cardLine", { n: r.visits, clinic, id: second })}</span>
            </div>
            <Button size="sm" variant="outline" onClick={() => onAdd(r)} aria-label={t(`addLabel.${rule === "id" ? "id" : "nationality"}`, { name })}>
              {t("add")}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
