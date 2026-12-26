"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import {
  ApiError,
  exportReceptionList,
  getReceptionList,
  logReceptionCallFor,
  printReceptionList,
  type ApiMissingRow,
  type ApiReceptionFilter,
  type ApiReceptionMeta,
  type ApiReceptionRow,
  type ApiReceptionStatus,
  type ApiReceptionTaskHead,
} from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Link, useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { pdfDocument } from "@/lib/export/pdf"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useBackToReturn } from "@/modules/reports/return-back"
import { RecordsFrame } from "./frame"
import { VISITS_HREF, missingHref } from "./href"
import { LiveAddIdDialog, LiveAddNationalityDialog } from "./live-missing-dialogs"
import { InitialsAvatar, Latin } from "./parts"
import { RECEPTION_PAGE, appendRows, localMobile, reloadSize, taskFromParam } from "./reception-rules"

/* Reception list on the API (REC-05). The screen is the mock page's (reception.tsx): the list Send list to reception made (the newest
 * of the branch when the link has no id), its progress, search, status filter, the call button and Add. The status of each patient is
 * the server's. What waits for another page is shown switched off with its reason: Back to the MOH return. The finish-by day stays
 * "—" until the return exists to say it. */

const SEARCH_WAIT_MS = 150

const FILTER_TEXT = { all: "all", to_call: "toCall", next_visit: "nextVisit", no_answer: "noAnswer", done: "done" } as const satisfies Record<ApiReceptionFilter, string>
const FILTERS: ApiReceptionFilter[] = ["all", "to_call", "next_visit", "no_answer", "done"]
const FILTERS_COMPACT: ApiReceptionFilter[] = ["all", "to_call", "done"]
const TONE: Record<ApiReceptionStatus, StatusTone> = { to_call: "neutral", next_visit: "info", no_answer: "warning", done: "success" }

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

type Loaded = { key: string; rows: ApiReceptionRow[]; meta: ApiReceptionMeta }

/**
 * The page's data. A new list, filter or search starts at page 1 and drops the old rows; Show more adds the next server page; a reload
 * (after a call or a save) asks again for as many rows as are on the screen, so nothing jumps.
 */
function useReception(id: number | null, known: boolean, filter: ApiReceptionFilter, q: string) {
  const tl = useTranslations("records.reception.live")
  const key = `${known ? (id ?? "latest") : "none"}|${filter}|${q}`
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [head, setHead] = React.useState<{ id: number | null; meta: ApiReceptionMeta } | null>(null)
  const [none, setNone] = React.useState(false)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [want, setWant] = React.useState({ n: 0, size: RECEPTION_PAGE })

  React.useEffect(() => {
    if (!known) return
    const ctl = new AbortController()
    getReceptionList(id, { filter, q }, 1, want.size, ctl.signal)
      .then((res) => {
        const meta = res.meta
        setFailedKey(null)
        if (meta.task === null) {
          setNone(true)
          return
        }
        setNone(false)
        setHead({ id, meta })
        setLoaded({ key, rows: res.data, meta })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        if (e instanceof ApiError && e.status === 404) setNone(true)
        else setFailedKey(key)
      })
    return () => ctl.abort()
  }, [key, id, known, filter, q, want])

  const current = loaded && loaded.key === key ? loaded : null
  const more = React.useCallback(
    function again() {
      if (!current || loadingMore) return
      setLoadingMore(true)
      getReceptionList(id, { filter, q }, Math.floor(current.rows.length / RECEPTION_PAGE) + 1, RECEPTION_PAGE)
        .then((res) => {
          const meta = res.meta
          if (meta.task === null) return
          setLoaded((cur) => (cur && cur.key === key ? { ...cur, rows: appendRows(cur.rows, res.data), meta } : cur))
        })
        .catch(() => toast.error(tl("loadFailed"), { description: tl("loadFailedText"), retry: again }))
        .finally(() => setLoadingMore(false))
    },
    [current, loadingMore, id, filter, q, key, tl]
  )

  return {
    rows: current?.rows ?? null,
    meta: current?.meta ?? (head && head.id === id ? head.meta : null),
    none: !known || none,
    failed: failedKey === key,
    loadingMore,
    more,
    reload: () => {
      setFailedKey(null)
      setWant((w) => ({ n: w.n + 1, size: reloadSize(current?.rows.length ?? 0) }))
    },
    /** A new filter or search starts with one page again. */
    reset: () => setWant((w) => (w.size === RECEPTION_PAGE ? w : { n: w.n, size: RECEPTION_PAGE })),
  }
}

type Text = { name_en: string; name_ar: string }

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")

/** "Khaled" / "Nora": the short name of whoever saved it. */
const shortName = (full: string) => full.replace(/^(Dr\.|د\.)\s*/, "").split(" ")[0] ?? ""

/** The line under the title: who sent it, when, and the day to finish by. */
function useSentLine() {
  const t = useTranslations("records.reception")
  const dates = useDates()
  return (task: ApiReceptionTaskHead) =>
    t("sent", { who: t(`sender.${task.sender}`), date: dates.dayMonth(task.sent_on), time: task.sent_time, due: task.due ? dates.dayMonth(task.due) : "—" })
}

/** "20 Dec · Dermatology" or "None booked". */
function useNextText() {
  const t = useTranslations("records.reception")
  const locale = useLocale()
  const dates = useDates()
  return (next: ApiReceptionRow["next"]) => {
    if (!next) return t("noneBooked")
    const day = dates.dayMonth(next.date)
    return next.clinic ? `${day} · ${locale === "ar" ? next.clinic.name_ar : next.clinic.name_en}` : day
  }
}

/** Print list: the server gives the whole list and logs it, the browser draws the PDF. */
function usePrint(task: ApiReceptionTaskHead | undefined) {
  const t = useTranslations("records.reception")
  const tl = useTranslations("records.reception.live")
  const locale = useLocale()
  const sent = useSentLine()
  const nextText = useNextText()
  const [busy, setBusy] = React.useState(false)
  const run = async (): Promise<void> => {
    if (!task || busy) return
    setBusy(true)
    const file = `reception-list-${task.period}.pdf`
    try {
      const res = await printReceptionList(task.id)
      saveBlob(
        await pdfDocument(
          [
            { kind: "title", text: t(`title.${task.rule}`) },
            { kind: "meta", text: sent(res.meta.task) },
            {
              kind: "table",
              head: [t("col.patient"), t("col.missing"), t("col.mobile"), t("col.next"), t("col.status")],
              rows: res.data.map((r) => [
                `${locale === "ar" ? r.name_ar : r.name_en} · ${r.mrn}`,
                t(`missing.${r.missing}`),
                localMobile(r.mobile),
                nextText(r.next),
                t(`status.${FILTER_TEXT[r.status]}`, { n: r.calls }),
              ]),
              weights: [3, 2, 2, 2, 2],
            },
          ],
          { dir: locale === "ar" ? "rtl" : "ltr", title: file }
        ),
        file
      )
      toast.success(t("pdfToast"), { description: t("pdfToastText") })
    } catch (e) {
      if (e instanceof ApiError && e.reason === "print_too_large") toast.warning(tl("printTooLong"), { description: tl("printTooLongText") })
      else toast.error(t("pdfFailed"), { description: t("pdfFailedText"), retry: () => void run() })
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

/** Export the list as shown (mobile menu): the server's CSV, logged there. Needs records.visit.export. */
function useExport(task: ApiReceptionTaskHead | undefined, filter: ApiReceptionFilter, q: string) {
  const t = useTranslations("records.visits")
  const locale = useLocale()
  const run = async (): Promise<void> => {
    if (!task) return
    try {
      saveBlob(await exportReceptionList(task.id, { filter, q }, locale === "ar" ? "ar" : "en"), `reception-list-${task.period}.csv`)
      toast.success(t("exportToast"), { description: t("exportToastText") })
    } catch {
      toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void run() })
    }
  }
  return run
}

/* ------------------------------------------------------------------ page */

export function LiveReceptionPage() {
  const t = useTranslations("records.reception")
  const tl = useTranslations("records.reception.live")
  const tm = useTranslations("records.missingView")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.records")
  const ta = useTranslations("common.availability")
  const canFix = useHolds("records.patient_ids.edit")
  const canExport = useHolds("records.visit.export")
  const asked = taskFromParam(useSearchParams().get("task"))
  const id = asked === "bad" ? null : asked
  const [text, setText] = React.useState("")
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<ApiReceptionFilter>("all")
  const [adding, setAdding] = React.useState<ApiReceptionRow | null>(null)
  const [calling, setCalling] = React.useState<number | null>(null)
  const data = useReception(id, canFix && asked !== "bad", filter, q)
  const { reset } = data
  const resetRef = React.useRef(reset)
  React.useEffect(() => {
    resetRef.current = reset
  })
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      resetRef.current()
      setQ(text.trim())
    }, SEARCH_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [text])

  const meta = data.none ? null : data.meta
  const task = meta?.task
  const router = useRouter()
  const back = useBackToReturn(task?.from_return)
  const print = usePrint(task)
  const exportList = useExport(task, filter, q)
  const crumbs = [
    { label: tn("records"), href: "/records" },
    { label: tt("visits"), href: VISITS_HREF },
  ]

  const call = async (row: ApiReceptionRow): Promise<void> => {
    if (!task || calling !== null) return
    setCalling(row.patient.id)
    try {
      await logReceptionCallFor(task.id, row.patient.id)
      toast.success(t("callToast"), { description: t("callToastText") })
      data.reload()
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        toast.warning(tl("alreadyDone"), { description: tl("alreadyDoneText") })
        data.reload()
      } else toast.error(tl("callFailed"), { description: tl("callFailedText"), retry: () => void call(row) })
    } finally {
      setCalling(null)
    }
  }
  const pick = (f: ApiReceptionFilter) => {
    data.reset()
    setFilter(f)
  }

  const showMenu = canExport || !!task?.from_return
  const dialogRow: ApiMissingRow | null = adding && { patient: adding.patient, visits: adding.visits, last_day: adding.last_day ?? "", clinic: adding.clinic }
  const dialog = task && meta && dialogRow && { row: dialogRow, period: task.period, today: meta.today, onOpenChange: (o: boolean) => !o && setAdding(null), onSaved: data.reload, onStale: data.reload }

  return (
    <>
      <PageTitle title={t("pageTitle")} crumbs={crumbs} back={VISITS_HREF} />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={VISITS_HREF} aria-label={tm("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("pageTitle")}</h1>
        {canFix && task && showMenu && (
          <ActionMenu
            title={t("pageTitle")}
            trigger={
              <Button variant="ghost" size="icon" aria-label={tm("more")}>
                <Icon name="more" size={20} />
              </Button>
            }
            groups={[
              [
                canExport && { key: "export", icon: "export", label: tm("export"), onSelect: () => void exportList(), disabled: !data.rows?.length },
                !!task.from_return &&
                  (back !== null
                    ? { key: "ret", icon: "arrow-left", label: tm("backToMoh"), onSelect: () => router.push(back) }
                    : { key: "ret", icon: "arrow-left", label: `${tm("backToMoh")} · ${ta("notAvailable")}`, disabled: true }),
              ],
            ]}
          />
        )}
      </div>
      <RecordsFrame
        tab="visits"
        actions={
          canFix &&
          task && (
            <Button variant="outline" onClick={() => void print.run()} disabled={print.busy}>
              <Icon name="printer" size={18} />
              {t("print")}
            </Button>
          )
        }
      >
        {!canFix ? (
          <div className="rounded-xl border bg-card">
            <EmptyState icon="lock" title={tm("noAccess")} description={tm("noAccessText")} className="py-16" />
          </div>
        ) : data.none ? (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="clipboard-text"
              title={t("empty")}
              description={t("emptyText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={missingHref("nationality", "")}>{t("openMissing")}</Link>
                </Button>
              }
            />
          </div>
        ) : !meta || !task ? (
          <div className="flex flex-col gap-4 rounded-xl border bg-card p-4">{data.failed ? <LoadFailed onRetry={data.reload} /> : <LoadingRows />}</div>
        ) : (
          <ReceptionCard
            meta={meta}
            task={task}
            data={data}
            text={text}
            onText={setText}
            filter={filter}
            onFilter={pick}
            onPrint={() => void print.run()}
            printing={print.busy}
            onCall={(r) => void call(r)}
            calling={calling}
            onAdd={setAdding}
          />
        )}
      </RecordsFrame>
      {/* The nationality dialog also takes the ID, so a file that lacks both is completed there whatever the list was sent for. */}
      {dialog && task && (task.rule === "id" && dialog.row.patient.nationality ? <LiveAddIdDialog {...dialog} /> : <LiveAddNationalityDialog {...dialog} />)}
    </>
  )
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const tl = useTranslations("records.reception.live")
  const tc = useTranslations("common.actions")
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
      <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-sm font-medium">{tl("loadFailed")}</p>
        <p className="text-xs text-muted-foreground">{tl("loadFailedText")}</p>
      </div>
      <Button variant="outline" onClick={onRetry}>
        {tc("tryAgain")}
      </Button>
    </div>
  )
}

function LoadingRows() {
  return (
    <div aria-busy aria-live="polite" className="overflow-hidden rounded-lg border">
      {Array.from({ length: RECEPTION_PAGE }).map((_, i) => (
        <SkeletonRow key={i} className="border-b last:border-0" />
      ))}
    </div>
  )
}

function ReceptionCard({
  meta,
  task,
  data,
  text,
  onText,
  filter,
  onFilter,
  onPrint,
  printing,
  onCall,
  calling,
  onAdd,
}: {
  meta: ApiReceptionMeta
  task: ApiReceptionTaskHead
  data: ReturnType<typeof useReception>
  text: string
  onText: (v: string) => void
  filter: ApiReceptionFilter
  onFilter: (f: ApiReceptionFilter) => void
  onPrint: () => void
  printing: boolean
  onCall: (r: ApiReceptionRow) => void
  calling: number | null
  onAdd: (r: ApiReceptionRow) => void
}) {
  const t = useTranslations("records.reception")
  const tm = useTranslations("records.missingView")
  const sent = useSentLine()
  const { all, done } = meta.counts
  const rows = data.rows
  const shown = rows?.length ?? 0
  const total = meta.total
  const options = (list: ApiReceptionFilter[]) => list.map((f) => ({ value: f, label: t(`filter.${FILTER_TEXT[f]}`, { n: meta.counts[f] }) }))
  return (
    <section aria-labelledby="rec-reception" className="@container/rl flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/rl:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rec-reception" className="text-lg font-semibold text-foreground">
          {t(`title.${task.rule}`)}
        </h2>
        <p className="text-xs text-muted-foreground">{sent(task)}</p>
      </header>
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline gap-3">
          <span className="flex-1 text-sm text-foreground">{t("progress", { done, total: all })}</span>
          <span className="text-xs text-muted-foreground">{t("filled", { n: meta.visits_filled })}</span>
        </div>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={all} aria-valuenow={done} aria-label={t("progress", { done, total: all })} className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-success transition-[width]" style={{ width: `${all ? (done / all) * 100 : 0}%` }} />
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-lg bg-info-soft p-3 text-info-soft-foreground @4xl/rl:flex-row @4xl/rl:items-center">
        <span className="flex min-w-0 flex-1 items-start gap-2 text-xs">
          <Icon name="info-circle" size={18} className="shrink-0" />
          {t("info")}
        </span>
        <Button size="sm" variant="outline" className="bg-card text-foreground max-@4xl/rl:w-full" onClick={onPrint} disabled={printing}>
          {t("print")}
        </Button>
      </div>
      <div className="flex flex-col gap-2 @4xl/rl:flex-row @4xl/rl:items-center">
        <Input
          type="search"
          value={text}
          onChange={(e) => onText(e.target.value)}
          maxLength={100}
          placeholder={tm("search")}
          aria-label={tm("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/rl:w-70"
        />
        <Segmented size="sm" value={filter} onValueChange={onFilter} aria-label={t("filter.label")} className="hidden @4xl/rl:ms-auto @4xl/rl:flex *:h-6" options={options(FILTERS)} />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
          onValueChange={onFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 @4xl/rl:hidden"
          options={options(FILTERS_COMPACT)}
        />
      </div>
      {data.failed ? (
        <LoadFailed onRetry={data.reload} />
      ) : rows === null ? (
        <LoadingRows />
      ) : shown === 0 ? (
        <EmptyState icon="search-normal-1" title={tm("noResults")} description={tm("noResultsText")} className="py-12" />
      ) : (
        <>
          <ReceptionTable rows={rows} onCall={onCall} calling={calling} onAdd={onAdd} />
          <ReceptionCards rows={rows} onAdd={onAdd} />
          <footer className={cn("hidden items-center gap-3", total > RECEPTION_PAGE && "@4xl/rl:flex")}>
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {tm("showing", { shown, total })}
            </span>
            {shown < total && (
              <Button variant="outline" size="sm" onClick={data.more} disabled={data.loadingMore}>
                {tm("showMore")}
              </Button>
            )}
          </footer>
          {shown < total && (
            <Button variant="outline" size="sm" className="w-full @4xl/rl:hidden" onClick={data.more} disabled={data.loadingMore}>
              {tm("showMoreN", { n: total - shown })}
            </Button>
          )}
        </>
      )}
    </section>
  )
}

function StatusCell({ r }: { r: ApiReceptionRow }) {
  const t = useTranslations("records.reception")
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusBadge tone={TONE[r.status]}>{t(`status.${FILTER_TEXT[r.status]}`, { n: r.calls })}</StatusBadge>
      {r.done && <span className="text-xs text-muted-foreground">{t("doneBy", { who: shortName(r.done.by), time: r.done.time })}</span>}
    </span>
  )
}

function ReceptionTable({ rows, onCall, calling, onAdd }: { rows: ApiReceptionRow[]; onCall: (r: ApiReceptionRow) => void; calling: number | null; onAdd: (r: ApiReceptionRow) => void }) {
  const t = useTranslations("records.reception")
  const locale = useLocale()
  const nextText = useNextText()
  const nameOf = (x: Text) => (locale === "ar" ? x.name_ar : x.name_en)
  const th = "h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-3 align-middle first:ps-4 last:pe-4"
  const firstToCall = rows.find((r) => r.status === "to_call")?.patient.id
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/rl:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[24%]" />
          <col className="w-[15%]" />
          <col className="w-[13%]" />
          <col className="w-[15%]" />
          <col />
          <col className="w-[124px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.missing")}</th>
            <th className={th}>{t("col.mobile")}</th>
            <th className={th}>{t("col.next")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const p = r.patient
            const isDone = r.status === "done"
            return (
              <tr key={p.id} className={cn("border-t", isDone && "bg-success-soft/60")}>
                <td className={td}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <InitialsAvatar initials={initialsOf(nameOf(p))} />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-foreground">{nameOf(p)}</span>
                      <Latin className="text-xs text-muted-foreground">{p.mrn}</Latin>
                    </span>
                  </span>
                </td>
                <td className={cn(td, "text-foreground")}>{t(`missing.${r.missing}`)}</td>
                <td className={cn(td, "text-foreground")}>
                  <Latin>{localMobile(p.mobile)}</Latin>
                </td>
                <td className={cn(td, r.next ? "text-foreground" : "text-muted-foreground")}>{nextText(r.next)}</td>
                <td className={td}>
                  <StatusCell r={r} />
                </td>
                <td className={cn(td, "text-end")}>
                  {!isDone && (
                    <span className="inline-flex gap-2">
                      <Button size="icon-sm" variant="outline" onClick={() => onCall(r)} disabled={calling === p.id} aria-label={t("callLabel", { name: nameOf(p) })}>
                        <Icon name="call" size={20} />
                      </Button>
                      <Button size="sm" variant={p.id === firstToCall ? "default" : "outline"} onClick={() => onAdd(r)} aria-label={t("addLabel", { name: nameOf(p) })}>
                        {t("add")}
                      </Button>
                    </span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function ReceptionCards({ rows, onAdd }: { rows: ApiReceptionRow[]; onAdd: (r: ApiReceptionRow) => void }) {
  const t = useTranslations("records.reception")
  const locale = useLocale()
  return (
    <ul className="flex flex-col @4xl/rl:hidden">
      {rows.map((r) => {
        const name = locale === "ar" ? r.patient.name_ar : r.patient.name_en
        return (
          <li key={r.patient.id} className="flex items-center gap-2.5 border-b py-3 last:border-b-0">
            <InitialsAvatar initials={initialsOf(name)} className="self-start" />
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
              <span className="truncate text-sm text-foreground">{name}</span>
              <span className="text-xs text-muted-foreground">
                {t(`missing.${r.missing}`)} · <Latin>{localMobile(r.patient.mobile)}</Latin>
              </span>
              <StatusBadge tone={TONE[r.status]}>{t(`status.${FILTER_TEXT[r.status]}`, { n: r.calls })}</StatusBadge>
            </div>
            {r.status !== "done" && (
              <Button size="sm" variant="outline" onClick={() => onAdd(r)} aria-label={t("addLabel", { name })}>
                {t("add")}
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
