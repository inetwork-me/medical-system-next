"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { ApiError, NOTE_FILTERS, getVisitNote, listVisitNotes, type ApiNoteFilter, type ApiNoteOpen, type ApiNoteRowKind, type ApiNoteList, type ApiNoteQuery, type ApiNoteRow } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { Link, useRouter } from "@/i18n/navigation"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { planHref } from "@/modules/physiotherapy/href"
import { noteHref } from "./href"
import { LiveAddendumDialog, LiveSignDialog } from "./live-note-page-dialogs"
import { DiagnosisLabel, InitialsAvatar, Latin, NoteStatusBadge, RestrictedMark, useB } from "./parts"
import { riyadhParts } from "./live-access"

/*
 * Records > Visit notes on the API (REC-06). The same screen as the sample list in notes.tsx: the server filters, searches, counts and pages
 * (6 a page). Search waits 150 ms after the last key. "Show more" reads the next server page and adds it below. Open goes to the page
 * of the note (REC-07); Sign and Addendum read the note and open its dialogs over the list.
 * The note of a physiotherapy session (PHY-08) opens on its plan of care.
 */

const FILTERS_COMPACT: ApiNoteFilter[] = ["mine", "drafts", "overdue"]
const PAGE = 6
const SEARCH_WAIT_MS = 150

/** What happened elsewhere on the page: a note was started (the list reads again, on Mine). */
export type NoteChange = { id: number }

type Loaded = { key: string; rows: ApiNoteRow[]; meta: ApiNoteList["meta"]; page: number }

function useNoteList(view: ApiNoteQuery) {
  const tl = useTranslations("records.notes.live")
  const key = `${view.filter}|${view.q}`
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    listVisitNotes(view, 1, PAGE, ctl.signal)
      .then((res) => {
        setFailedKey(null)
        setLoaded({ key, rows: res.data, meta: res.meta, page: 1 })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailedKey(key)
      })
    return () => ctl.abort()
  }, [key, attempt, view])

  const more = React.useCallback(function again() {
    if (!loaded || loaded.key !== key || loadingMore) return
    setLoadingMore(true)
    listVisitNotes(view, loaded.page + 1, PAGE)
      .then((res) =>
        setLoaded((cur) => {
          if (!cur || cur.key !== key) return cur
          const seen = new Set(cur.rows.map((r) => r.id))
          return { ...cur, rows: [...cur.rows, ...res.data.filter((r) => !seen.has(r.id))], meta: res.meta, page: res.meta.page }
        })
      )
      .catch(() => toast.error(tl("loadFailed"), { description: tl("loadFailedText"), retry: again }))
      .finally(() => setLoadingMore(false))
  }, [loaded, key, loadingMore, view, tl])

  const current = loaded && loaded.key === key ? loaded : null
  return {
    rows: current?.rows ?? null,
    meta: current?.meta ?? loaded?.meta ?? null,
    failed: failedKey === key,
    loadingMore,
    more,
    reload: () => {
      setFailedKey(null)
      setAttempt((n) => n + 1)
    },
  }
}

type DialogKind = "sign" | "addendum"
type RowActions = { busy: number | null; run: (kind: DialogKind, r: ApiNoteRow) => void }

/** Sign and Addendum of a row: the dialogs need the whole note, so it is read first. A note that no longer allows it opens on its page. */
function useRowDialog() {
  const tn = useTranslations("records.note.live")
  const router = useRouter()
  const [busy, setBusy] = React.useState<number | null>(null)
  const [dialog, setDialog] = React.useState<{ kind: DialogKind; note: ApiNoteOpen } | null>(null)
  const run = async (kind: DialogKind, r: ApiNoteRow) => {
    if (busy !== null) return
    setBusy(r.id)
    try {
      const { data: note } = await getVisitNote(r.id)
      if (note.restricted || !note.can[kind]) router.push(noteHref(String(r.id)))
      else setDialog({ kind, note })
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) toast.error(tn("loadFailed"), { description: tn("loadFailedText"), retry: () => void run(kind, r) })
    } finally {
      setBusy(null)
    }
  }
  return { actions: { busy, run: (kind, r) => void run(kind, r) } satisfies RowActions, dialog, close: (open: boolean) => !open && setDialog(null) }
}

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

const KIND_KEY: Record<ApiNoteRowKind, "followUp" | "newPatient" | "echo" | "physio" | "homeVisit"> = { follow_up: "followUp", new_patient: "newPatient", echo_review: "echo", physio_session: "physio", home_visit: "homeVisit" }

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase()

/** "09:40" today, "22 Nov" before (the table's Time column); "Yesterday" for the day before on the compact rows. */
function useWhen() {
  const dates = useDates()
  const tw = useTranslations("records.when")
  const [now] = React.useState(() => Date.now())
  const today = riyadhParts(new Date(now).toISOString()).day
  const yesterday = riyadhParts(new Date(now - 24 * 3600 * 1000).toISOString()).day
  return {
    cell: (r: ApiNoteRow) => (r.day === today ? r.time : dates.dayMonth(r.created_at)),
    compact: (r: ApiNoteRow) => (r.day === today ? r.time : r.day === yesterday ? tw("yesterday") : dates.dayMonth(r.created_at)),
    today: (r: ApiNoteRow) => r.day === today,
  }
}

function useNames() {
  const b = useB()
  const ar = (r: ApiNoteRow) => (r.patient ? b({ en: r.patient.name_en, ar: r.patient.name_ar }) : "")
  return { patient: ar, clinic: (r: ApiNoteRow) => (r.clinic ? b({ en: r.clinic.name_en, ar: r.clinic.name_ar }) : "") }
}

export function LiveNotesList({ change }: { change: NoteChange | null }) {
  const t = useTranslations("records.notes")
  const tl = useTranslations("records.notes.live")
  const tc = useTranslations("common.actions")
  const params = useSearchParams()
  const initial = params.get("filter") as ApiNoteFilter | null
  const [filter, setFilter] = React.useState<ApiNoteFilter>(initial && NOTE_FILTERS.includes(initial) ? initial : "mine")
  const [text, setText] = React.useState("")
  const [q, setQ] = React.useState("")
  React.useEffect(() => {
    const id = window.setTimeout(() => setQ(text.trim()), SEARCH_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [text])

  const view = React.useMemo<ApiNoteQuery>(() => ({ filter, q }), [filter, q])
  const data = useNoteList(view)
  const { reload } = data
  const { actions, dialog, close } = useRowDialog()
  // A note started elsewhere on the page: show Mine without a search, and read the list again (set during render, it adjusts this list's own state).
  const [handled, setHandled] = React.useState(0)
  if (change && change.id !== handled) {
    setHandled(change.id)
    setFilter("mine")
    setText("")
    setQ("")
    reload()
  }

  const counts = data.meta?.counts
  const label = (f: ApiNoteFilter) => (f === "all" ? t("filter.all") : t(`filter.${f}`, { n: counts ? counts[f] : 0 }))
  const shown = data.rows?.length ?? 0
  const total = data.rows && data.meta ? Math.max(data.meta.total, shown) : 0
  const filtered = filter !== "mine" || q !== ""

  return (
    <section aria-labelledby="rec-notes" className="@container/notes flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/notes:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rec-notes" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
      </header>

      <div className="flex flex-col gap-2 @4xl/notes:flex-row @4xl/notes:items-center">
        <Input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          maxLength={100}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/notes:w-70"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="hidden @4xl/notes:ms-auto @4xl/notes:flex *:h-6"
          options={NOTE_FILTERS.map((f) => ({ value: f, label: label(f) }))}
        />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "mine"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 @4xl/notes:hidden"
          options={FILTERS_COMPACT.map((f) => ({ value: f, label: label(f) }))}
        />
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
      ) : !data.rows ? (
        <div className="flex flex-col" aria-busy>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <SkeletonRow key={i} cells={[60, 140, 100, 90, 72]} className="border-b last:border-0" />
          ))}
        </div>
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon="note-2"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            filtered ? (
              <Button
                variant="outline"
                onClick={() => {
                  setText("")
                  setQ("")
                  setFilter("mine")
                }}
              >
                {t("clear")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <LiveNotesTable rows={data.rows} actions={actions} />
          <LiveNoteCards rows={data.rows} />
          <footer className="hidden items-center gap-3 @4xl/notes:flex">
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {t("showing", { shown, total })}
            </span>
            {shown < total && (
              <Button variant="outline" size="sm" onClick={data.more} disabled={data.loadingMore}>
                {t("showMore")}
              </Button>
            )}
          </footer>
          {shown < total && (
            <Button variant="outline" size="sm" className="w-full @4xl/notes:hidden" onClick={data.more} disabled={data.loadingMore}>
              {t("showMoreN", { n: total - shown })}
            </Button>
          )}
        </>
      )}
      {dialog?.kind === "sign" && <LiveSignDialog note={dialog.note} onOpenChange={close} onDone={reload} />}
      {dialog?.kind === "addendum" && <LiveAddendumDialog note={dialog.note} onOpenChange={close} onDone={reload} />}
    </section>
  )
}

function PatientCell({ r }: { r: ApiNoteRow }) {
  const names = useNames()
  const name = names.patient(r)
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <InitialsAvatar initials={initialsOf(r.patient?.name_en ?? name)} />
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm text-foreground">{name}</span>
        <span className="truncate text-xs text-muted-foreground">
          <Latin>{r.patient?.mrn}</Latin>
          {r.patient?.restricted && (
            <>
              {" · "}
              <RestrictedMark kind={r.patient.restricted} />
            </>
          )}
        </span>
      </div>
    </div>
  )
}

/**
 * A row's one button: Sign (overdue, mine) and Addendum (signed, mine) open the dialogs of the note, Open goes to its page. A restricted file,
 * or a user who may not sign or write, gets Open.
 */
function RowAction({ r, actions }: { r: ApiNoteRow; actions: RowActions }) {
  const t = useTranslations("records.notes")
  const names = useNames()
  const maySign = useHolds("records.note.approve")
  const mayWrite = useHolds("records.note.create")
  const kind = r.mine ? (r.status === "overdue" ? "sign" : r.status === "signed" || r.status === "addendum" ? "addendum" : "open") : "open"
  // The note of a physiotherapy session is written, signed and added to on its plan of care.
  if (r.physio)
    return (
      <Button size="sm" variant={kind === "sign" ? "default" : "outline"} asChild>
        <Link href={planHref(r.physio.plan, "notes", r.physio.session)} aria-label={kind === "open" ? t("openLabel", { name: names.patient(r) }) : t(kind)}>
          {t(kind)}
        </Link>
      </Button>
    )
  if (kind !== "open" && !r.patient?.restricted && (kind === "sign" ? maySign : mayWrite))
    return (
      <Button size="sm" variant={kind === "sign" ? "default" : "outline"} onClick={() => actions.run(kind, r)} disabled={actions.busy === r.id}>
        {t(kind)}
      </Button>
    )
  return (
    <Button size="sm" variant="outline" asChild>
      <Link href={noteHref(String(r.id))} aria-label={t("openLabel", { name: names.patient(r) })}>
        {t("open")}
      </Link>
    </Button>
  )
}

function LiveNotesTable({ rows, actions }: { rows: ApiNoteRow[]; actions: RowActions }) {
  const t = useTranslations("records.notes")
  const tk = useTranslations("records.newNote.kinds")
  const when = useWhen()
  const names = useNames()
  const th = "h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-3 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/notes:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[92px]" />
          <col />
          <col className="w-[22%]" />
          <col className="w-[22%]" />
          <col className="w-[128px]" />
          <col className="w-[120px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.time")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.visit")}</th>
            <th className={th}>{t("col.diagnosis")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={cn("border-t", r.status === "overdue" && "bg-destructive-soft/60")}>
              <td className={cn(td, "tabular-nums", when.today(r) ? "text-xs" : "text-sm")}>{when.cell(r)}</td>
              <td className={td}>
                <PatientCell r={r} />
              </td>
              <td className={cn(td, "truncate text-muted-foreground")}>
                {tk(KIND_KEY[r.kind])} · {names.clinic(r)}
              </td>
              <td className={cn(td, "truncate")}>{r.main_dx_code ? <DiagnosisLabel code={r.main_dx_code} /> : <span className="text-muted-foreground">{r.physio ? "—" : t("noDiagnosis")}</span>}</td>
              <td className={td}>
                <NoteStatusBadge status={r.status} className={r.status === "overdue" ? "bg-transparent px-0.5" : undefined} />
              </td>
              <td className={cn(td, "text-end")}>
                <RowAction r={r} actions={actions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Compact rows: name, "09:40 · I10 · Hypertension" (Yesterday for the day before), status; the row opens the note. */
function LiveNoteCards({ rows }: { rows: ApiNoteRow[] }) {
  const t = useTranslations("records.notes")
  const when = useWhen()
  const names = useNames()
  return (
    <ul className="flex flex-col @4xl/notes:hidden">
      {rows.map((r) => {
        const body = (
          <>
            <InitialsAvatar initials={initialsOf(r.patient?.name_en ?? "")} className="self-start" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-sm text-foreground">{names.patient(r)}</span>
              <span className="truncate text-xs text-muted-foreground">
                {when.compact(r)}
                {r.main_dx_code && (
                  <>
                    {" · "}
                    <DiagnosisLabel code={r.main_dx_code} />
                  </>
                )}
              </span>
              <NoteStatusBadge status={r.status} />
            </div>
          </>
        )
        const label = t("openLabel", { name: names.patient(r) })
        return (
          <li key={r.id} className="border-b last:border-b-0">
            <Link
              href={r.physio ? planHref(r.physio.plan, "notes", r.physio.session) : noteHref(String(r.id))}
              aria-label={label}
              className="flex items-center gap-2.5 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {body}
              <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center text-foreground">
                <Icon name="arrow-right-1" size={24} />
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
