"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, listPatientThreads, openPatientThread, type ApiPatientMsg, type ApiPatientMsgCounts, type ApiPatientMsgFilter, type ApiPatientThread, type ApiPatientThreadRow } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useMediaQuery } from "@/hooks/use-media-query"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { patientHref } from "@/modules/patients/href"
import { initialsOf, useLive } from "./chat-live"
import { patientThreadHref, templatesHref } from "./href"
import { LoadFailed, Off } from "./inbox-live-parts"
import { ChannelIcon, DeliveryBadge, PersonAvatar } from "./parts"
import { LiveMessagePatientDialog } from "./patient-live-dialog"
import { firstName, mergeFirstPage, riyadhIso, signOfThread } from "./patient-live-rules"
import { keepPatientMsgSender, usePatientMsgCounts } from "./patient-live-store"
import { CHIPS, CHIP_LABEL, usePatientDate } from "./patient-msgs"

/*
 * Messages > Patient messages on the API (MSG-11): the list and the open conversation of patient-msgs.tsx, read through
 * /api/messages/patient-threads. The server decides which conversations a person may see. Nothing is sent from here: the message box, the
 * template chips and "Try again" wait for the SMS and WhatsApp service and are switched off with that label.
 */

const PAGE = 30
const SEARCH_WAIT_MS = 120
const SEARCH_MAX = 60

type Rows = { key: string; filter: ApiPatientMsgFilter; rows: ApiPatientThreadRow[]; next: string | null; failed: boolean; more: "idle" | "busy" | "failed" }
const NO_ROWS: Rows = { key: "", filter: "all", rows: [], next: null, failed: false, more: "idle" }

/** Not a failure to show: the session ended and the shell takes over. */
const ended = (e: unknown) => e instanceof ApiError && e.status === 401

export const mayMessagePatients = () => holdsPermission("messages.patient.send")

function useThreads() {
  const { sign, sender } = usePatientMsgCounts()
  const [filter, setFilterState] = React.useState<ApiPatientMsgFilter>("all")
  const [q, setQState] = React.useState("")
  const [term, setTerm] = React.useState("")
  const [open, setOpen] = React.useState<number | null>(null)
  const [list, setList] = React.useState<Rows>(NO_ROWS)
  const [counts, setCounts] = React.useState<ApiPatientMsgCounts | null>(null)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const id = setTimeout(() => setTerm(q.trim()), SEARCH_WAIT_MS)
    return () => clearTimeout(id)
  }, [q])

  const key = `${attempt}|${filter}|${term}`
  const loading = list.key !== key
  // While a search loads, the rows on the screen stay; another filter starts with the skeleton.
  const rows = list.filter === filter ? list.rows : []
  const newest = rows[0]?.id ?? null

  React.useEffect(() => {
    const stop = new AbortController()
    listPatientThreads({ filter, q: term, limit: PAGE }, stop.signal)
      .then((r) => {
        if (stop.signal.aborted) return
        setCounts(r.meta.counts)
        keepPatientMsgSender(r.meta.sender)
        setList({ key, filter, rows: r.data, next: r.meta.next_cursor, failed: false, more: "idle" })
      })
      .catch((e: unknown) => {
        if (!stop.signal.aborted && !ended(e)) setList({ ...NO_ROWS, key, filter, failed: true })
      })
    return () => stop.abort()
  }, [key, filter, term])

  // A conversation changed on the server: read the first page again without a skeleton and keep the older rows already loaded.
  const seen = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (sign === null) return
    const changed = seen.current !== null && seen.current !== sign
    seen.current = sign
    if (!changed) return
    const stop = new AbortController()
    listPatientThreads({ filter, q: term, limit: PAGE }, stop.signal)
      .then((r) => {
        if (stop.signal.aborted) return
        setCounts(r.meta.counts)
        keepPatientMsgSender(r.meta.sender)
        // The conversation on the screen stays open when another one becomes the newest.
        setOpen((o) => o ?? newest)
        setList((l) => {
          if (l.key !== key || l.failed) return l
          const rows = mergeFirstPage(l.rows, r.data, r.meta.next_cursor !== null)
          return { ...l, rows, next: rows === r.data ? r.meta.next_cursor : l.next }
        })
      })
      .catch(() => undefined)
    return () => stop.abort()
    // Only a new `sign` starts this read; the effect above reads the list for everything else.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sign])

  const more = () => {
    if (!list.next || list.more === "busy" || list.key !== key) return
    const patch = (fn: (l: Rows) => Rows) => setList((l) => (l.key === key ? fn(l) : l))
    patch((l) => ({ ...l, more: "busy" }))
    listPatientThreads({ filter, q: term, limit: PAGE, cursor: list.next }).then(
      (r) =>
        patch((l) => {
          const ids = new Set(l.rows.map((x) => x.id))
          return { ...l, rows: [...l.rows, ...r.data.filter((x) => !ids.has(x.id))], next: r.meta.next_cursor, more: "idle" }
        }),
      () => patch((l) => ({ ...l, more: "failed" }))
    )
  }

  return {
    counts,
    sender,
    filter,
    setFilter: (f: ApiPatientMsgFilter) => {
      setFilterState(f)
      setOpen(null)
    },
    q,
    // While searching the open conversation stays: a new first result must not open by itself at every letter.
    setQ: (v: string) => {
      if (open === null && newest !== null) setOpen(newest)
      setQState(v)
    },
    rows,
    loading,
    skeleton: loading && rows.length === 0,
    failed: !loading && list.failed,
    hasMore: !loading && list.next !== null,
    moreState: list.more,
    more,
    retry: () => setAttempt((n) => n + 1),
    shown: open ?? newest,
    setOpen,
  }
}

type S = ReturnType<typeof useThreads>

/** Header actions: Message a patient · Templates. */
export function LivePatientActions() {
  const t = useTranslations("messages")
  const [open, setOpen] = React.useState(false)
  return (
    <>
      {mayMessagePatients() && (
        <Button data-flow="ms-message-patient" onClick={() => setOpen(true)}>
          <Icon name="add" size={18} />
          {t("actions.messagePatient")}
        </Button>
      )}
      {isTabEnabled("messages", "templates") && holdsPermission("messages.template.read") && (
        <Button variant="outline" asChild>
          <Link href={templatesHref()}>
            <Icon name="document-text" size={18} />
            {t("actions.templates")}
          </Link>
        </Button>
      )}
      {open && <LiveMessagePatientDialog onOpenChange={setOpen} />}
    </>
  )
}

/** The list (search, All / Replies / Failed, rows) and, on a wide screen, the open conversation. On a small one a row opens its page. */
export function LivePatientsBody() {
  const wide = useMediaQuery("(min-width: 1280px)", true)
  const s = useThreads()
  const [dlg, setDlg] = React.useState(false)
  const onNew = mayMessagePatients() ? () => setDlg(true) : undefined
  return (
    <>
      {wide ? <Wide s={s} onNew={onNew} /> : <Compact s={s} onNew={onNew} />}
      {dlg && <LiveMessagePatientDialog onOpenChange={setDlg} />}
    </>
  )
}

function Wide({ s, onNew }: { s: S; onNew?: () => void }) {
  const t = useTranslations("messages")
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (s.hasMore && s.moreState === "idle" && el.scrollHeight - el.scrollTop - el.clientHeight < 240) s.more()
  }
  return (
    <div className="flex h-[780px] overflow-hidden rounded-[14px] border bg-card">
      <div onScroll={onScroll} className="flex w-[340px] shrink-0 flex-col gap-3 overflow-y-auto border-e px-3 py-4">
        <ListHead s={s} onNew={onNew} wide />
        <List s={s} />
      </div>
      <div className="min-w-0 flex-1 p-6">
        {s.shown !== null ? (
          <LiveConversation key={s.shown} id={s.shown} row={s.rows.find((x) => x.id === s.shown)} fill />
        ) : s.skeleton ? (
          <PaneSkeleton />
        ) : (
          <EmptyState icon="sms" title={t("pm.pick")} description={t("pm.pickText")} />
        )}
      </div>
    </div>
  )
}

function Compact({ s, onNew }: { s: S; onNew?: () => void }) {
  const t = useTranslations("messages")
  return (
    <section className="flex flex-col gap-4 rounded-[14px] border bg-card p-4">
      <ListHead s={s} onNew={onNew} />
      <List s={s} flush />
      {s.hasMore && s.moreState !== "failed" && (
        <Button variant="outline" onClick={s.more} disabled={s.moreState === "busy"}>
          {t("actions.showMore")}
        </Button>
      )}
    </section>
  )
}

function ListHead({ s, onNew, wide }: { s: S; onNew?: () => void; wide?: boolean }) {
  const { t, pick } = useLive()
  const tc = useTranslations("common")
  const c = s.counts
  return (
    <>
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{t("pm.title")}</h2>
          <p className="text-xs text-muted-foreground">{wide ? t("pm.sub", { sender: s.sender ? pick(s.sender, s.sender) : "–" }) : t("pm.subReplies", { n: c?.replies ?? 0 })}</p>
          <p className="text-xs text-muted-foreground">{tc("availability.thirdParty")}</p>
        </div>
        {onNew && (
          <Button variant="outline" size="icon" onClick={onNew} aria-label={t("actions.messagePatient")}>
            <Icon name="add" size={20} />
          </Button>
        )}
      </div>
      <div className="relative">
        <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" maxLength={SEARCH_MAX} value={s.q} onChange={(e) => s.setQ(e.target.value)} placeholder={t("pm.search")} aria-label={t("pm.search")} className="ps-9" />
      </div>
      <div data-flow="ms-pt-filter">
        <Segmented
          size="sm"
          className="w-full"
          value={s.filter}
          onValueChange={s.setFilter}
          options={[
            { value: "all", label: t("pm.all") },
            { value: "replies", label: t("pm.replies", { n: c?.replies ?? 0 }) },
            { value: "failed", label: t("pm.failed", { n: c?.failed ?? 0 }) },
          ]}
        />
      </div>
    </>
  )
}

function RowsSkeleton({ n }: { n: number }) {
  return (
    <div className="flex flex-col" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <SkeletonRow key={i} cells={[32, 140, 50]} className="py-5" />
      ))}
    </div>
  )
}

function List({ s, flush }: { s: S; flush?: boolean }) {
  const t = useTranslations("messages")
  if (s.skeleton) return <RowsSkeleton n={7} />
  if (s.failed) return <LoadFailed title={t("pmLive.loadFailed")} onRetry={s.retry} />
  if (!s.rows.length) return <p className="py-6 text-center text-xs text-muted-foreground">{t("pm.empty")}</p>
  return (
    <div className={cn("flex flex-col", !flush && "gap-0.5", s.loading && "opacity-60")} aria-busy={s.loading || undefined}>
      {s.rows.map((x) => (
        <Row key={x.id} row={x} flush={flush} selected={!flush && s.shown === x.id} onSelect={flush ? undefined : () => s.setOpen(x.id)} />
      ))}
      {s.moreState === "busy" && <RowsSkeleton n={2} />}
      {s.moreState === "failed" && <LoadFailed title={t("pmLive.moreFailed")} onRetry={s.more} />}
    </div>
  )
}

/** Patient, channel, time, the last words, and Failed, Read or Replied (amber while nobody dealt with the reply). */
function Row({ row, selected, onSelect, flush }: { row: ApiPatientThreadRow; selected?: boolean; onSelect?: () => void; flush?: boolean }) {
  const { personName, pick, when } = useLive()
  const name = personName(row.patient)
  const body = (
    <>
      <PersonAvatar initials={initialsOf(name)} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{name}</span>
          <ChannelIcon channel={row.channel} />
          <span className="shrink-0 text-xs text-muted-foreground">{when(row.last_at)}</span>
        </span>
        <span className="truncate text-xs text-muted-foreground">{pick(row.last_text, row.last_text)}</span>
        <DeliveryBadge state={row.last_state} needsAction={row.needs_action} female={row.patient.sex === "f"} />
      </span>
    </>
  )
  const cls = cn(
    "flex w-full items-start gap-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
    flush ? "border-b py-3 last:border-b-0" : "rounded-lg px-3 py-2.5",
    selected ? "bg-accent" : !flush && "hover:bg-muted/50"
  )
  return onSelect ? (
    <button type="button" data-flow="ms-pt-row" onClick={onSelect} className={cls} aria-current={selected || undefined}>
      {body}
    </button>
  ) : (
    <Link href={patientThreadHref(String(row.id))} prefetch={false} data-flow="ms-pt-row" className={cls}>
      {body}
    </Link>
  )
}

/* ------------------------------------------------------------------ conversation */

/** One conversation. `stale` (the sign of its row in the list) differing from the copy read makes it read again in place. */
export function useConversation(id: number, stale?: string) {
  const [data, setData] = React.useState<ApiPatientThread | null>(null)
  const [error, setError] = React.useState<"failed" | "missing" | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const [refreshes, setRefreshes] = React.useState(0)

  React.useEffect(() => {
    const stop = new AbortController()
    openPatientThread(id, stop.signal)
      .then((r) => {
        if (!stop.signal.aborted) setData(r.data)
      })
      .catch((e: unknown) => {
        if (!stop.signal.aborted && !ended(e)) setError(e instanceof ApiError && e.status === 404 ? "missing" : "failed")
      })
    return () => stop.abort()
  }, [id, attempt])

  const behind = stale !== undefined && data !== null && signOfThread(data) !== stale ? stale : null
  const again = behind === null && refreshes === 0 ? null : `${refreshes}|${behind ?? ""}`
  React.useEffect(() => {
    if (again === null) return
    const stop = new AbortController()
    openPatientThread(id, stop.signal)
      .then((r) => {
        if (!stop.signal.aborted) setData(r.data)
      })
      .catch(() => undefined)
    return () => stop.abort()
  }, [id, again])

  return {
    data,
    error,
    refresh: () => setRefreshes((n) => n + 1),
    retry: () => {
      setError(null)
      setAttempt((n) => n + 1)
    },
  }
}

export function PaneSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <SkeletonRow cells={[32, 200, 80]} />
      <SkeletonRow cells={[260]} />
      <SkeletonRow cells={[180]} />
      <SkeletonRow cells={[220]} />
    </div>
  )
}

/** The right pane of the list: reads the conversation, which is written to the access log. */
function LiveConversation({ id, row, fill }: { id: number; row?: ApiPatientThreadRow; fill?: boolean }) {
  const t = useTranslations("messages")
  const { data, error, retry } = useConversation(id, row && signOfThread(row))
  if (data) return <LivePatientPane th={data} fill={fill} />
  if (error === "missing") return <EmptyState icon="sms" title={t("pm.notFound")} description={t("pm.notFoundText")} />
  if (error) return <LoadFailed title={t("pmLive.openFailed")} onRetry={retry} />
  return <PaneSkeleton />
}

export const livePatientFileHref = (id: number) => (isModuleEnabled("patients") && (holdsPermission("patients.view") || holdsPermission("patients.view.own")) ? patientHref(String(id)) : undefined)

/** Head, day pills, bubbles with who and what became of them, then the switched-off chips and message box. */
export function LivePatientPane({ th, fill, head = true }: { th: ApiPatientThread; fill?: boolean; head?: boolean }) {
  const { t, b, l, locale, personName, day } = useLive()
  const tc = useTranslations("common")
  const pdate = usePatientDate()
  const scroller = React.useRef<HTMLDivElement>(null)
  const last = th.messages.at(-1)?.id
  React.useEffect(() => {
    const el = scroller.current
    if (fill && el) el.scrollTop = el.scrollHeight
  }, [fill, last])

  const name = personName(th.patient)
  const first = l(firstName(th.patient, locale === "ar" ? "ar" : "en"))
  const fileHref = livePatientFileHref(th.patient.id)
  const off = tc("availability.thirdParty")
  const days = th.messages.map((m) => riyadhIso(m.at).slice(0, 10))
  const dayLabel = (m: ApiPatientMsg) => {
    const label = day(m.at)
    return label === t("chat.today") || label === t("chat.yesterday") ? label : pdate(riyadhIso(m.at), locale === "ar" ? "ar" : "en")
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-3.5", fill && "h-full")}>
      {head && (
        <div className="flex items-center gap-2.5 border-b pb-3.5">
          <PersonAvatar initials={initialsOf(name)} size="default" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">{name}</span>
            <span className="text-xs text-muted-foreground">{t("pm.head", { channel: t(`channel.${th.channel}`), language: t(`pm.lang.${th.language}`), mrn: l(th.patient.mrn) })}</span>
          </span>
          {fileHref && (
            <Button variant="outline" size="sm" asChild>
              <Link href={fileHref}>{t(th.patient.sex === "f" ? "actions.patientFileF" : "actions.patientFile")}</Link>
            </Button>
          )}
        </div>
      )}
      <div ref={scroller} data-flow="ms-pt-thread" className={cn("flex flex-col gap-3", fill && "min-h-0 flex-1 overflow-y-auto")}>
        {th.messages.map((m, i) => (
          <React.Fragment key={m.id}>
            {(i === 0 || days[i - 1] !== days[i]) && (
              <div className="flex justify-center">
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">{dayLabel(m)}</span>
              </div>
            )}
            <Bubble m={m} isLast={i === th.messages.length - 1} />
          </React.Fragment>
        ))}
      </div>
      <div data-flow="ms-pt-chips" className="flex flex-wrap gap-1.5">
        {CHIPS.map((id) => (
          <button key={id} type="button" disabled title={off} className="inline-flex h-6 cursor-not-allowed items-center rounded-full border bg-card px-2.5 text-xs font-medium text-foreground opacity-50">
            {b(CHIP_LABEL[id])}
          </button>
        ))}
      </div>
      <Off label={off}>
        <div className="flex items-center gap-2 rounded-[10px] border border-input bg-card py-2 ps-3 pe-2 opacity-60">
          <input data-flow="ms-pt-text" disabled placeholder={t("pm.ph", { name: first })} aria-label={t("pm.ph", { name: first })} className="min-w-0 flex-1 cursor-not-allowed bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          <Button size="sm" data-flow="ms-pt-send" disabled>
            <Icon name="send-2" size={18} />
            {t("actions.send")}
          </Button>
        </div>
      </Off>
      <p className="text-xs text-muted-foreground">{t("pm.rule")}</p>
    </div>
  )
}

function Bubble({ m, isLast }: { m: ApiPatientMsg; isLast: boolean }) {
  const { t, personName } = useLive()
  const tc = useTranslations("common")
  const time = riyadhIso(m.at).slice(11, 16)
  if (m.dir === "in")
    return (
      <div className="flex flex-col items-start gap-1">
        <p dir="auto" className="max-w-[80%] rounded-xl bg-muted px-3 py-2 text-sm whitespace-pre-wrap text-foreground">
          {m.text}
        </p>
        <span className="text-xs text-muted-foreground">{time}</span>
      </div>
    )
  const failed = m.state === "failed"
  const who = m.by ? (m.by.me ? t("chat.you") : personName(m.by)) : "–"
  const state = t(`pm.state.${m.state ?? "sent"}`)
  return (
    <div className="flex flex-col items-end gap-1">
      <p dir="auto" className={cn("max-w-[80%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap text-foreground", failed ? "bg-destructive-soft" : "bg-accent")}>
        {m.text}
      </p>
      <span className={cn("text-xs", failed ? "text-destructive" : "text-muted-foreground")}>
        {failed
          ? t("pm.failedNote", { reason: t(`pm.reason.${m.reason === "noWhatsapp" ? "noWhatsapp" : "unreachable"}`) })
          : m.auto
            ? t("pm.auto", { time, state })
            : m.fallback
              ? t("pm.fallback", { time, who })
              : t("pm.byWho", { time, who, state })}
      </span>
      {failed && isLast && (
        <Off label={tc("availability.thirdParty")} className="items-end">
          <Button variant="outline" size="sm" disabled>
            <Icon name="refresh" size={16} />
            {t("actions.tryAgain")}
          </Button>
        </Off>
      )}
    </div>
  )
}
