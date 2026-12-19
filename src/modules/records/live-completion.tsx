"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError, listCompletion, remindCompletion, type ApiCompletionKind, type ApiCompletionList, type ApiCompletionRow, type ApiCompletionTiles } from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { riyadhParts } from "./live-access"
import { noteHref } from "./href"
import { InitialsAvatar, useB, useWaitLabel } from "./parts"

/*
 * Records > Chart completion on the API (REC-13). The same screen as the sample list in completion.tsx: four tiles, then the open items
 * (Patient, Visit, What's missing, Doctor, Waiting, Open / Remind). The server counts the tiles and the hours and pages the list (7 a page);
 * "Show more" adds the next page. A reminder is only recorded: the app notification and SMS are not connected, so the words that name
 * them carry "Third-party service, not connected yet" (D49).
 */

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

type Loaded = { rows: ApiCompletionRow[]; meta: ApiCompletionList["meta"]; page: number }

export type LiveCompletion = {
  rows: ApiCompletionRow[] | null
  tiles: ApiCompletionTiles | null
  total: number
  failed: boolean
  loadingMore: boolean
  busy: boolean
  more: () => void
  reload: () => void
  remind: (row?: ApiCompletionRow) => Promise<void>
}

/** The page's data: page 1, "Show more" for the next server pages, and the reminders (one item, or all that have none). */
export function useLiveCompletion(): LiveCompletion {
  const t = useTranslations("records.completion")
  const tl = useTranslations("records.completion.live")
  const ta = useTranslations("common.availability")
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    listCompletion(1, ctl.signal)
      .then((res) => {
        setFailed(false)
        setLoaded({ rows: res.data, meta: res.meta, page: 1 })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailed(true)
      })
    return () => ctl.abort()
  }, [attempt])

  const reload = React.useCallback(() => {
    setFailed(false)
    setLoaded(null)
    setAttempt((n) => n + 1)
  }, [])

  const more = React.useCallback(
    function again() {
      if (!loaded || loadingMore) return
      setLoadingMore(true)
      listCompletion(loaded.page + 1)
        .then((res) =>
          setLoaded((cur) => {
            if (!cur) return cur
            const seen = new Set(cur.rows.map((r) => r.id))
            return { rows: [...cur.rows, ...res.data.filter((r) => !seen.has(r.id))], meta: res.meta, page: res.meta.page }
          })
        )
        .catch(() => toast.error(tl("loadFailed"), { description: tl("loadFailedText"), retry: again }))
        .finally(() => setLoadingMore(false))
    },
    [loaded, loadingMore, tl]
  )

  const remind = React.useCallback(
    async function run(row?: ApiCompletionRow): Promise<void> {
      if (busy) return
      setBusy(true)
      try {
        const res = await remindCompletion(row?.id)
        const done = new Set(res.data.item_ids)
        setLoaded((cur) => (cur ? { ...cur, rows: cur.rows.map((r) => (done.has(r.id) ? { ...r, reminded_at: res.data.reminded_at } : r)), meta: { ...cur.meta, tiles: res.meta.tiles } } : cur))
        toast.success(t("toast"), { description: `${row ? t("toastText") : t("toastAll", { n: res.data.doctors })} · ${ta("thirdParty")}` })
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 409)) {
          toast.warning(tl("changed"), { description: tl("changedText") })
          reload()
        } else if (!(e instanceof ApiError && e.status === 401)) {
          toast.error(t("failed"), { description: t("failedText"), retry: () => void run(row) })
        }
      } finally {
        setBusy(false)
      }
    },
    [busy, reload, t, tl, ta]
  )

  return { rows: loaded?.rows ?? null, tiles: loaded?.meta.tiles ?? null, total: loaded ? Math.max(loaded.meta.total, loaded.rows.length) : 0, failed, loadingMore, busy, more, reload, remind }
}

/** Remind and Remind all record the time and send nothing yet: both say so on hover and focus. */
export function RemindHint({ children }: { children: React.ReactElement }) {
  const ta = useTranslations("common.availability")
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{ta("thirdParty")}</TooltipContent>
    </Tooltip>
  )
}

function Tile({ icon, label, value, sub, tone }: { icon: IconName; label: string; value: string; sub: string; tone?: "destructive" }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon name={icon} size={18} />
        {label}
      </span>
      <span className={cn("text-2xl font-semibold tabular-nums", tone === "destructive" ? "text-destructive" : "text-foreground")}>{value}</span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </div>
  )
}

const TYPE_KEY: Record<string, "followUp" | "new" | "urgent" | "procedure" | "labOnly"> = { follow_up: "followUp", new: "new", urgent: "urgent", procedure: "procedure", lab_only: "labOnly" }

function useRowText() {
  const t = useTranslations("records.completion")
  const tm = useTranslations("records.missing")
  const ty = useTranslations("records.visits.type")
  const wait = useWaitLabel()
  const dates = useDates()
  const b = useB()
  const [today] = React.useState(() => riyadhParts(new Date().toISOString()).day)
  return {
    patient: (r: ApiCompletionRow) => (r.patient ? b({ en: r.patient.name_en, ar: r.patient.name_ar }) : ""),
    initials: (r: ApiCompletionRow) =>
      (r.patient?.name_en ?? "")
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => Array.from(w)[0])
        .join("")
        .toUpperCase(),
    doctor: (r: ApiCompletionRow) => (r.doctor ? b({ en: r.doctor.name_en, ar: r.doctor.name_ar }) : ""),
    missing: (r: ApiCompletionRow) => tm(r.kind satisfies ApiCompletionKind),
    visit: (r: ApiCompletionRow) => {
      if (!r.visit) return ""
      const k = r.visit.type ? TYPE_KEY[r.visit.type] : undefined
      const kind = k ? ty(k) : (r.visit.type ?? "")
      return `${kind} · ${r.visit.day === today ? t("today") : dates.dayMonth(`${r.visit.day}T12:00:00+03:00`)}`
    },
    wait: (r: ApiCompletionRow) => wait(r.waiting_hours),
  }
}

function Waiting({ r, text }: { r: ApiCompletionRow; text: string }) {
  return <StatusBadge tone={r.over_48 ? "destructive" : "warning"}>{text}</StatusBadge>
}

/** Open (my own item, with its note), Remind (another doctor's, for a user who may remind) or the switched-off Reminded. */
function RowAction({ r, canRemind, busy, onRemind }: { r: ApiCompletionRow; canRemind: boolean; busy: boolean; onRemind: (r: ApiCompletionRow) => void }) {
  const t = useTranslations("records.completion")
  if (r.mine) {
    if (r.note_id === null) return null
    return (
      <Button size="sm" variant="outline" asChild>
        <Link href={noteHref(String(r.note_id))}>{t("open")}</Link>
      </Button>
    )
  }
  if (!canRemind) return null
  if (r.reminded_at)
    return (
      <Button size="sm" variant="outline" disabled>
        <Icon name="tick-circle" size={16} />
        {t("reminded")}
      </Button>
    )
  return (
    <RemindHint>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => onRemind(r)}>
        {t("remind")}
      </Button>
    </RemindHint>
  )
}

/** The Chart completion list on the API: tiles, then the open items (a table from the card's width up, rows below it), Show more, and the states. */
export function LiveCompletionList({ data }: { data: LiveCompletion }) {
  const t = useTranslations("records.completion")
  const tl = useTranslations("records.completion.live")
  const tc = useTranslations("common.actions")
  const text = useRowText()
  const canRemind = useHolds("records.completion.edit")
  const { rows, tiles } = data
  const shown = rows?.length ?? 0
  const onRemind = (r: ApiCompletionRow) => void data.remind(r)

  return (
    <section aria-labelledby="rec-cc" className="@container/cc flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/cc:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rec-cc" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("subtitle", { h: 48 })}</p>
      </header>
      <div className="grid grid-cols-2 gap-3 @4xl/cc:grid-cols-4" aria-busy={!tiles && !data.failed}>
        <Tile icon="note-2" label={t("tiles.open")} value={tiles ? String(tiles.open) : "…"} sub={tiles ? t("tiles.doctors", { n: tiles.doctors }) : ""} />
        <Tile
          icon="timer-1"
          label={t("tiles.over")}
          value={tiles ? String(tiles.over_48) : "…"}
          sub={tiles ? (tiles.over_48 ? t("tiles.remindToday") : t("tiles.noneOver")) : ""}
          tone={tiles && tiles.over_48 ? "destructive" : undefined}
        />
        <Tile icon="tick-circle" label={t("tiles.done")} value={tiles ? String(tiles.done_week) : "…"} sub={t("tiles.doneText")} />
        <Tile icon="chart-2" label={t("tiles.onTime")} value={tiles ? (tiles.on_time_pct === null ? "—" : `${tiles.on_time_pct}%`) : "…"} sub={tiles ? t("tiles.goal", { n: tiles.goal_pct }) : ""} />
      </div>

      {data.failed ? (
        <EmptyState
          icon="danger"
          title={tl("loadFailed")}
          description={tl("loadFailedText")}
          className="py-12"
          actions={
            <Button variant="outline" size="sm" onClick={data.reload}>
              {tc("tryAgain")}
            </Button>
          }
        />
      ) : !rows ? (
        <div className="flex flex-col" aria-busy>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <SkeletonRow key={i} cells={[140, 100, 120, 90, 72]} className="border-b last:border-0" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon="tick-circle" title={t("empty")} description={t("emptyText")} className="py-12" />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border @4xl/cc:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[22%]" />
                <col className="w-[17%]" />
                <col />
                <col className="w-[16%]" />
                <col className="w-[104px]" />
                <col className="w-[120px]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["patient", "visit", "missing", "doctor", "waiting"] as const).map((k) => (
                    <th key={k} className="h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4">
                      {t(`col.${k}`)}
                    </th>
                  ))}
                  <th className="h-10 pe-4">
                    <span className="sr-only">{t("col.action")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="px-2 py-3 ps-4 align-middle">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <InitialsAvatar initials={text.initials(r)} />
                        <span className="truncate text-foreground">{text.patient(r)}</span>
                      </span>
                    </td>
                    <td className="truncate px-2 py-3 text-muted-foreground">{text.visit(r)}</td>
                    <td className="truncate px-2 py-3 text-foreground">{text.missing(r)}</td>
                    <td className="truncate px-2 py-3 text-muted-foreground">{text.doctor(r)}</td>
                    <td className="px-2 py-3">
                      <Waiting r={r} text={text.wait(r)} />
                    </td>
                    <td className="px-2 py-3 pe-4 text-end">
                      <RowAction r={r} canRemind={canRemind} busy={data.busy} onRemind={onRemind} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @4xl/cc:hidden">
            {rows.map((r) => {
              const mine = r.mine && r.note_id !== null
              const body = (
                <>
                  <InitialsAvatar initials={text.initials(r)} className="self-start" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-sm text-foreground">{text.patient(r)}</span>
                    <span className="text-xs text-muted-foreground">
                      {text.missing(r)} · {text.doctor(r)}
                    </span>
                    <Waiting r={r} text={text.wait(r)} />
                  </div>
                </>
              )
              return (
                <li key={r.id} className="border-b last:border-b-0">
                  {mine ? (
                    <Link href={noteHref(String(r.note_id))} className="flex items-center gap-2.5 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      {body}
                      <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center text-foreground">
                        <Icon name="arrow-right-1" size={24} />
                      </span>
                    </Link>
                  ) : (
                    <div className="flex items-center gap-2.5 py-3">
                      {body}
                      <RowAction r={r} canRemind={canRemind} busy={data.busy} onRemind={onRemind} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <footer className="flex items-center gap-3">
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {tl("showing", { shown, total: data.total })}
            </span>
            {shown < data.total && (
              <Button variant="outline" size="sm" onClick={data.more} disabled={data.loadingMore}>
                {tl("showMore")}
              </Button>
            )}
          </footer>
        </>
      )}
    </section>
  )
}
