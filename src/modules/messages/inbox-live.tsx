"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { changeMailThread, listMailThreads, type ApiInboxCounts, type ApiInboxFilter, type ApiInboxMailbox, type ApiInboxView, type ApiMailRow } from "@/lib/api"
import { cn } from "@/lib/utils"
import { holdsPermission } from "@/lib/permissions"
import { Link } from "@/i18n/navigation"
import { useMediaQuery } from "@/hooks/use-media-query"
import { Icon, type IconName } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useLive } from "./chat-live"
import { composeHref, threadHref } from "./href"
import { BoxChip, LoadFailed, Off, SenderMark, useLinkChip } from "./inbox-live-parts"
import { Reading, ReadingSkeleton, PickOne } from "./inbox-live-reading"
import { countOneRead, reloadInboxCounts, useInboxCounts } from "./inbox-live-store"
import { MicrosoftMark, MiniChip } from "./parts"

/*
 * Messages > Inbox on the API (MSG-04): the same screen as the sample inbox in inbox.tsx, reading and writing through /api/messages.
 * The server decides which mail a person may see, and every count follows the same rule as the lists. The page reads `box`, `filter`
 * and `open` from the address. Switched off: Sync now and Connect a mailbox (they wait for the mail provider), and Reply,
 * downloads and opening an email on a small screen (the pages behind them are not on the API yet).
 */

const WIDE_PAGE = 30
const SMALL_PAGE = 6
const SMALL_MORE = 20
const SEARCH_WAIT_MS = 120

/** What the left pane has selected: a folder, or one mailbox by its number. */
type Box = ApiInboxView | number
type Rows = { key: string; scope: string; rows: ApiMailRow[]; next: string | null; failed: boolean; more: "idle" | "busy" | "failed" }

const NO_ROWS: Rows = { key: "", scope: "", rows: [], next: null, failed: false, more: "idle" }
const FOLDERS = ["inbox", "flagged", "sent", "drafts"] as const

const boxOf = (v: string | null): Box => ((FOLDERS as readonly string[]).includes(v ?? "") ? (v as ApiInboxView) : /^\d+$/.test(v ?? "") ? Number(v) : "inbox")
const filterOf = (v: string | null): ApiInboxFilter => (v === "unread" || v === "mine" ? v : "all")

function useDebounced(value: string, ms: number) {
  const [late, setLate] = React.useState(value)
  React.useEffect(() => {
    const id = setTimeout(() => setLate(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return late
}

type Start = { box: Box; filter: ApiInboxFilter; open: number | null }

/** Page state: the box, the filter, the search and one list of rows read a page at a time. */
function useInbox(wide: boolean, start: Start) {
  const { counts, sign, failed: countsFailed } = useInboxCounts()
  const [box, setBoxState] = React.useState<Box>(start.box)
  const [filter, setFilter] = React.useState<ApiInboxFilter>(start.filter)
  const [q, setQState] = React.useState("")
  const [open, setOpen] = React.useState<number | null>(start.open)
  const [list, setList] = React.useState<Rows>(NO_ROWS)
  const [attempt, setAttempt] = React.useState(0)
  const term = useDebounced(q.trim(), SEARCH_WAIT_MS)

  const first = wide ? WIDE_PAGE : SMALL_PAGE
  const scope = `${box}|${filter}|${first}`
  const key = `${scope}|${attempt}|${term}`
  const query = React.useMemo(() => ({ view: typeof box === "number" ? ("inbox" as const) : box, mailbox: typeof box === "number" ? box : undefined, filter, q: term }), [box, filter, term])

  React.useEffect(() => {
    const stop = new AbortController()
    listMailThreads({ ...query, limit: first }, stop.signal)
      .then((r) => {
        if (!stop.signal.aborted) setList({ key, scope, rows: r.data, next: r.meta.next_cursor, failed: false, more: "idle" })
      })
      .catch(() => {
        if (!stop.signal.aborted) setList({ ...NO_ROWS, key, scope, failed: true })
      })
    return () => stop.abort()
  }, [key, scope, query, first])

  // The counts changed on the server: read the first page again without a skeleton and keep the older rows already loaded.
  const seen = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (sign === null) return
    const changed = seen.current !== null && seen.current !== sign
    seen.current = sign
    if (!changed) return
    const stop = new AbortController()
    listMailThreads({ ...query, limit: first }, stop.signal)
      .then((r) => {
        if (stop.signal.aborted) return
        setList((l) => {
          if (l.key !== key || l.failed) return l
          const last = r.data.at(-1)
          if (!r.meta.next_cursor || !last || l.rows.length <= r.data.length) return { ...l, rows: r.data, next: r.meta.next_cursor }
          const ids = new Set(r.data.map((x) => x.id))
          return { ...l, rows: [...r.data, ...l.rows.filter((x) => !ids.has(x.id) && x.last_at <= last.last_at)] }
        })
      })
      .catch(() => undefined)
    return () => stop.abort()
    // Only a new `sign` starts this read; the effect above reads the list for everything else.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sign])

  const more = (limit: number, onDone?: (n: number) => void) => {
    if (!list.next || list.more === "busy" || list.key !== key) return
    setList({ ...list, more: "busy" })
    listMailThreads({ ...query, limit, cursor: list.next })
      .then((r) => {
        setList((l) => {
          if (l.key !== key) return l
          const ids = new Set(l.rows.map((x) => x.id))
          return { ...l, rows: [...l.rows, ...r.data.filter((x) => !ids.has(x.id))], next: r.meta.next_cursor, more: "idle" }
        })
        onDone?.(r.data.length)
      })
      .catch(() => setList((l) => (l.key === key ? { ...l, more: "failed" } : l)))
  }

  const loading = list.key !== key
  const rows = list.scope === scope ? list.rows : []
  // Nothing pressed yet: the newest email shows, as drawn. A draft never opens here.
  const newest = rows.length && rows[0].folder !== "drafts" ? rows[0].id : null

  return {
    counts,
    countsFailed,
    box,
    setBox: (b: Box) => {
      setBoxState(b)
      setOpen(null)
    },
    filter,
    setFilter,
    q,
    // While searching the open email stays: a new first result must not open by itself at every letter.
    setQ: (v: string) => {
      if (open === null && newest !== null) setOpen(newest)
      setQState(v)
    },
    searching: term !== "",
    rows,
    loading,
    skeleton: loading && rows.length === 0,
    failed: !loading && list.failed,
    hasMore: !loading && list.next !== null,
    moreState: list.more,
    more,
    retry: () => setAttempt((n) => n + 1),
    patchRow: (id: number, patch: Partial<ApiMailRow>) => setList((l) => ({ ...l, rows: l.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
    dropRow: (id: number) => {
      setList((l) => ({ ...l, rows: l.rows.filter((r) => r.id !== id) }))
      setOpen((o) => (o === id ? null : o))
    },
    shown: open ?? newest,
    setOpen,
  }
}

type S = ReturnType<typeof useInbox>

/** New message, Forward and drafts open the New message page, for those who may write email. */
const canSend = () => holdsPermission("messages.mail.send")

/** Header actions on Inbox: New message and Connect a mailbox (waits for the mail provider). */
export function LiveInboxActions() {
  const t = useTranslations("messages")
  const tc = useTranslations("common")
  return (
    <>
      {canSend() && (
        <Button className="max-md:!px-3" asChild>
          <Link href={composeHref()}>
            <Icon name="add" size={18} />
            {t("actions.newMessage")}
          </Link>
        </Button>
      )}
      <Off label={tc("availability.thirdParty")}>
        <Button variant="outline" disabled className="max-md:!px-3">
          <Icon name="link-2" size={18} />
          {t("actions.connectMailbox")}
        </Button>
      </Off>
    </>
  )
}

export function LiveInboxBody() {
  return (
    <React.Suspense fallback={null}>
      <FromAddress />
    </React.Suspense>
  )
}

/** The address decides where the page starts (`?box=&filter=&open=`); another address starts it again. */
function FromAddress() {
  const params = useSearchParams()
  const box = params.get("box")
  const filter = params.get("filter")
  const open = params.get("open")
  return <Inbox key={`${box}|${filter}|${open}`} start={{ box: boxOf(box), filter: filterOf(filter), open: open && /^\d+$/.test(open) ? Number(open) : null }} />
}

function Inbox({ start }: { start: Start }) {
  const wide = useMediaQuery("(min-width: 1280px)", true)
  const s = useInbox(wide, start)
  return wide ? <Wide s={s} /> : <Compact s={s} />
}

/* ------------------------------------------------------------------ shared by both widths */

function RowsSkeleton({ n }: { n: number }) {
  return (
    <div className="flex flex-col px-4" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <SkeletonRow key={i} cells={[32, 160, 60]} className="py-6" />
      ))}
    </div>
  )
}

/** `narrowed`: a search or a filter is on, so the hint to try another one applies. */
function Empty({ narrowed }: { narrowed: boolean }) {
  const t = useTranslations("messages")
  return <EmptyState icon="direct-inbox" title={t("inbox.empty")} description={narrowed ? t("inbox.emptyText") : undefined} className="py-12" />
}

const groupsOf = (c: ApiInboxCounts | null) => ({
  mine: c?.mailboxes.find((m) => m.kind === "personal"),
  shared: c?.mailboxes.filter((m) => m.kind === "shared") ?? [],
  linked: c?.mailboxes.filter((m) => m.kind === "linked") ?? [],
})

/** "claims@" in English and the mailbox's Arabic name in Arabic; own mailboxes by their name. */
function useBoxName() {
  const { b } = useLive()
  return (m: ApiInboxMailbox) => b({ en: m.kind === "shared" ? m.short : m.name_en, ar: m.name_ar })
}

function useViewTitle(s: S) {
  const { t, b } = useLive()
  const boxName = useBoxName()
  const c = s.counts
  if (typeof s.box === "number") {
    const m = c?.mailboxes.find((x) => x.id === s.box)
    return { title: m ? boxName(m) : t("inbox.title"), sub: m ? t("inbox.subBox", { box: b({ en: m.address, ar: m.name_ar }), n: m.unread }) : "" }
  }
  if (s.box === "inbox") return { title: t("inbox.title"), sub: c ? t("inbox.sub", { n: c.unread }) : "" }
  return { title: t(`inbox.folder.${s.box}`), sub: c ? t("inbox.subFolder", { n: c[s.box] }) : "" }
}

function Filters({ s }: { s: S }) {
  const t = useTranslations("messages")
  return (
    <Segmented
      size="sm"
      aria-label={t("inbox.filter")}
      className="w-full"
      value={s.filter}
      onValueChange={s.setFilter}
      options={[
        { value: "all", label: t("inbox.all") },
        { value: "unread", label: t("inbox.unread", { n: s.counts?.unread ?? 0 }) },
        { value: "mine", label: t("inbox.mine", { n: s.counts?.mine ?? 0 }) },
      ]}
    />
  )
}

function SearchBox({ s, short }: { s: S; short?: boolean }) {
  const t = useTranslations("messages")
  return (
    <div className="relative">
      <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" maxLength={100} value={s.q} onChange={(e) => s.setQ(e.target.value)} placeholder={short ? t("inbox.searchShort") : t("inbox.search")} aria-label={t("inbox.search")} className="ps-9" />
    </div>
  )
}

/**
 * Inbox row: sender mark, sender and time (blue with a dot when unread), subject, snippet, chips. A draft opens New message. Without
 * `onSelect` (a small screen) a row opens the Message page.
 */
function Row({ s, r, selected, onSelect, flush }: { s: S; r: ApiMailRow; selected?: boolean; onSelect?: () => void; flush?: boolean }) {
  const { t, pick, when } = useLive()
  const chip = useLinkChip()
  const draft = r.folder === "drafts"
  const body = (
    <>
      <SenderMark sender={r.sender} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{draft ? t("inbox.folder.drafts") : pick(r.sender.name, r.sender.name)}</span>
          <span className={cn("shrink-0 text-xs", r.unread ? "text-primary" : "text-muted-foreground")}>{when(r.last_at)}</span>
          {r.unread && <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary" />}
          {r.flagged && <Icon name="flag" size={14} className="shrink-0 text-warning" aria-label={t("inbox.folder.flagged")} />}
        </span>
        <span className="truncate text-xs font-medium text-foreground">{pick(r.subject, r.subject)}</span>
        <span className="truncate text-xs text-muted-foreground">{draft ? t("inbox.draftHint") : pick(r.snippet, r.snippet)}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          <BoxChip counts={s.counts} id={r.mailbox_id} />
          {r.link && (
            <MiniChip icon="link-2" tone="primary">
              {chip(r.link)}
            </MiniChip>
          )}
          {r.files > 0 && <MiniChip icon="paperclip-2">{t("inbox.files", { n: r.files })}</MiniChip>}
        </span>
      </span>
    </>
  )
  const cls = cn("flex w-full items-start gap-2.5 border-b py-3 text-start outline-none last:border-b-0", flush ? "px-0" : "px-4", selected ? "bg-accent" : "hover:bg-muted/50")
  const focus = "focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
  if (draft && canSend())
    return (
      <Link href={composeHref({ draft: String(r.id) })} className={cn(cls, focus)}>
        {body}
      </Link>
    )
  if (draft) return <div className={cls}>{body}</div>
  if (!onSelect)
    return (
      <Link href={threadHref(String(r.id))} className={cn(cls, focus)}>
        {body}
      </Link>
    )
  return (
    <button type="button" onClick={onSelect} className={cn(cls, focus)} aria-current={selected || undefined}>
      {body}
    </button>
  )
}

/* ------------------------------------------------------------------ desktop */

/** One card, 780 high, three panes that scroll on their own: mailboxes, the list, the reading pane. */
function Wide({ s }: { s: S }) {
  const t = useTranslations("messages")
  const markRead = (r: ApiMailRow) => {
    s.patchRow(r.id, { unread: false })
    if (r.folder === "inbox") countOneRead(r.mailbox_id)
    changeMailThread(r.id, { unread: false }).catch(() => {
      s.patchRow(r.id, { unread: true })
      void reloadInboxCounts()
      toast.error(t("inboxLive.readFailed"), { description: t("inboxLive.failedText"), retry: () => markRead(r) })
    })
  }
  const pick = (r: ApiMailRow) => {
    s.setOpen(r.id)
    if (r.unread) markRead(r)
  }
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (s.moreState === "idle" && el.scrollHeight - el.scrollTop - el.clientHeight < 240) s.more(WIDE_PAGE)
  }
  return (
    <div className="flex h-[780px] overflow-hidden rounded-[14px] border bg-card">
      <Folders s={s} />
      <div className="flex w-[372px] shrink-0 flex-col border-e">
        <ListHead s={s} />
        <div className={cn("min-h-0 flex-1 overflow-y-auto", s.loading && !s.skeleton && "opacity-60")} onScroll={onScroll} aria-busy={s.loading || undefined}>
          {s.skeleton ? (
            <RowsSkeleton n={7} />
          ) : s.failed ? (
            <LoadFailed title={t("inboxLive.loadFailed")} onRetry={s.retry} className="p-4" />
          ) : s.rows.length ? (
            <>
              {s.rows.map((r) => (
                <Row key={r.id} s={s} r={r} selected={s.shown === r.id} onSelect={r.folder === "drafts" ? undefined : () => pick(r)} />
              ))}
              {s.moreState === "busy" && <RowsSkeleton n={2} />}
              {s.moreState === "failed" && <LoadFailed title={t("inboxLive.moreFailed")} onRetry={() => s.more(WIDE_PAGE)} className="p-4" />}
            </>
          ) : (
            <Empty narrowed={s.searching || s.filter !== "all"} />
          )}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto">
        {s.shown !== null ? (
          <Reading key={s.shown} id={s.shown} counts={s.counts} staysAfterArchive={s.searching || s.box === "sent"} dropRow={s.dropRow} patchRow={s.patchRow} />
        ) : s.skeleton ? (
          <ReadingSkeleton />
        ) : (
          <PickOne />
        )}
      </div>
    </div>
  )
}

function FolderItem({ icon, label, count, on, onClick }: { icon: IconName; label: React.ReactNode; count?: number; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={on || undefined}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        on ? "bg-accent font-medium text-primary" : "text-foreground hover:bg-muted/60"
      )}
    >
      <Icon name={icon} size={18} className={on ? "text-primary" : "text-muted-foreground"} />
      <span className="min-w-0 flex-1">{label}</span>
      {!!count && <span className={cn("text-xs font-medium tabular-nums", on ? "text-primary" : "text-muted-foreground")}>{count}</span>}
    </button>
  )
}

const FOLDER_ICON: Record<ApiInboxView, IconName> = { inbox: "direct-inbox", flagged: "flag", sent: "send-2", drafts: "edit-2" }

/** Mailboxes pane: New message; Your mailbox (Inbox, Flagged, Sent, Drafts); Shared with you; Linked by you; Connect. */
function Folders({ s }: { s: S }) {
  const { t, l } = useLive()
  const tc = useTranslations("common")
  const boxName = useBoxName()
  const { mine, shared, linked } = groupsOf(s.counts)
  const count = { inbox: s.counts?.unread, flagged: s.counts?.flagged, sent: undefined, drafts: s.counts?.drafts }
  return (
    <div className="flex w-[232px] shrink-0 flex-col gap-4 overflow-y-auto border-e p-4">
      {canSend() && (
        <Button className="w-full" asChild>
          <Link href={composeHref()}>
            <Icon name="add" size={18} />
            {t("actions.newMessage")}
          </Link>
        </Button>
      )}
      <div className="flex flex-col gap-0.5">
        {mine && (
          <>
            <p className="flex items-center gap-1.5 px-1 pb-1 text-xs font-medium text-muted-foreground">
              {mine.provider === "m365" && <MicrosoftMark size={16} />}
              {t("inbox.yourMailbox")}
            </p>
            <p className="truncate px-1 pb-1 text-xs text-muted-foreground">{l(mine.address)}</p>
          </>
        )}
        {FOLDERS.map((f) => (
          <FolderItem key={f} icon={FOLDER_ICON[f]} label={t(`inbox.folder.${f}`)} count={count[f]} on={s.box === f} onClick={() => s.setBox(f)} />
        ))}
      </div>
      {!s.counts && (s.countsFailed ? <LoadFailed title={t("inboxLive.countsFailed")} onRetry={() => void reloadInboxCounts()} /> : <SkeletonRow cells={[140]} />)}
      {shared.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <p className="flex items-center gap-1.5 px-1 pb-1 text-xs font-medium text-muted-foreground">
            <Icon name="profile-2user" size={14} />
            {t("inbox.sharedWithYou")}
          </p>
          {shared.map((m) => (
            <FolderItem key={m.id} icon="profile-2user" label={t("inbox.boxLevel", { box: boxName(m), level: t(`level.${m.level}`) })} count={m.unread} on={s.box === m.id} onClick={() => s.setBox(m.id)} />
          ))}
        </div>
      )}
      {linked.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <p className="flex items-center gap-1.5 px-1 pb-1 text-xs font-medium text-muted-foreground">
            <Icon name="google" size={14} />
            {t("inbox.linkedByYou")}
          </p>
          {linked.map((m) => (
            <FolderItem key={m.id} icon="google" label={boxName(m)} count={m.unread} on={s.box === m.id} onClick={() => s.setBox(m.id)} />
          ))}
        </div>
      )}
      <span className="flex-1" />
      <Off label={tc("availability.thirdParty")}>
        <button type="button" disabled className="flex w-full items-center gap-2 rounded-[10px] border border-dashed border-input bg-muted p-2.5 text-start text-xs font-medium text-foreground opacity-60">
          <Icon name="link-2" size={18} className="text-primary" />
          {t("inbox.connect")}
        </button>
      </Off>
    </div>
  )
}

function ListHead({ s }: { s: S }) {
  const t = useTranslations("messages")
  const tc = useTranslations("common")
  const h = useViewTitle(s)
  return (
    <div className="flex flex-col gap-2.5 border-b px-4 pt-4 pb-3">
      <div className="flex items-start gap-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-lg font-semibold text-foreground">{h.title}</h2>
          <p className="min-h-4 text-xs text-muted-foreground">{h.sub}</p>
        </div>
        <Off label={tc("availability.thirdParty")} className="max-w-[130px] items-end text-end">
          <Button variant="ghost" size="icon" disabled aria-label={t("actions.syncNow")}>
            <Icon name="refresh" size={20} />
          </Button>
        </Off>
      </div>
      <SearchBox s={s} />
      <Filters s={s} />
    </div>
  )
}

/* ------------------------------------------------------------------ tablet / mobile */

/** One card: the mailbox switcher, search, filter and the list, 6 rows and then up to 20 more at a press. */
function Compact({ s }: { s: S }) {
  const { t } = useLive()
  const boxName = useBoxName()
  const h = useViewTitle(s)
  const { mine, shared, linked } = groupsOf(s.counts)
  const more = () => s.more(SMALL_MORE, (n) => toast.info(t("toasts.moreLoaded", { n }), { description: t("toasts.moreLoadedText") }))
  const item = (m: ApiInboxMailbox) => (
    <SelectItem key={m.id} value={String(m.id)}>
      {boxName(m)}
    </SelectItem>
  )
  return (
    <section className="flex flex-col gap-4 rounded-[14px] border bg-card p-4">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{h.title}</h2>
          <p className="min-h-4 text-xs text-muted-foreground">{h.sub}</p>
        </div>
        {canSend() && (
          <Button variant="outline" size="icon" asChild>
            <Link href={composeHref()} aria-label={t("actions.newMessage")}>
              <Icon name="add" size={20} />
            </Link>
          </Button>
        )}
      </div>
      <Select value={String(s.box)} onValueChange={(v) => s.setBox(boxOf(v))}>
        <SelectTrigger className="w-full" aria-label={t("inbox.mailboxes")}>
          <span className="flex items-center gap-2">
            <Icon name="direct-inbox" size={18} className="text-muted-foreground" />
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="inbox">{t("inbox.allMailboxes", { n: s.counts?.mailboxes.length ?? 0 })}</SelectItem>
          <SelectGroup>
            {mine && <SelectLabel>{t("inbox.yourMailbox")}</SelectLabel>}
            <SelectItem value="flagged">{t("inbox.folder.flagged")}</SelectItem>
            <SelectItem value="sent">{t("inbox.folder.sent")}</SelectItem>
            <SelectItem value="drafts">{t("inbox.folder.drafts")}</SelectItem>
            {mine && item(mine)}
          </SelectGroup>
          {shared.length > 0 && (
            <SelectGroup>
              <SelectLabel>{t("inbox.sharedWithYou")}</SelectLabel>
              {shared.map(item)}
            </SelectGroup>
          )}
          {linked.length > 0 && (
            <SelectGroup>
              <SelectLabel>{t("inbox.linkedByYou")}</SelectLabel>
              {linked.map(item)}
            </SelectGroup>
          )}
        </SelectContent>
      </Select>
      <SearchBox s={s} short />
      <Filters s={s} />
      {s.countsFailed && !s.counts && <LoadFailed title={t("inboxLive.countsFailed")} onRetry={() => void reloadInboxCounts()} />}
      <div className={cn("flex flex-col", s.loading && !s.skeleton && "opacity-60")} aria-busy={s.loading || undefined}>
        {s.skeleton ? (
          <RowsSkeleton n={SMALL_PAGE} />
        ) : s.failed ? (
          <LoadFailed title={t("inboxLive.loadFailed")} onRetry={s.retry} />
        ) : s.rows.length ? (
          s.rows.map((r) => <Row key={r.id} s={s} r={r} flush />)
        ) : (
          <Empty narrowed={s.searching || s.filter !== "all"} />
        )}
      </div>
      {s.moreState === "failed" && <LoadFailed title={t("inboxLive.moreFailed")} onRetry={more} />}
      {s.hasMore && s.moreState !== "failed" && (
        <Button variant="outline" className="w-full" onClick={more} disabled={s.moreState === "busy"}>
          {t("actions.showMore")}
        </Button>
      )}
    </section>
  )
}
