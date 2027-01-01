"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import {
  ApiError,
  createChatRoom,
  downloadChatFile,
  listChatPosts,
  markChatRead,
  openChatPatientCard,
  postChatFile,
  postChatText,
  searchChatPeople,
  type ApiChatPerson,
  type ApiChatPost,
  type ApiChatRoom,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { isModuleEnabled } from "@/lib/modules"
import { holdsPermission, readSignedIn } from "@/lib/permissions"
import { Link, useRouter } from "@/i18n/navigation"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { patientHref } from "@/modules/patients/href"
import { roomHref } from "./href"
import { CountPill, Note, PersonAvatar, PresenceDot, isolate, useMsgText } from "./parts"
import { POSTS_POLL_MS, moveChatRoomUp, patchChatRoom, reloadChatRooms, useChatRooms } from "./chat-live-store"

/*
 * Messages > Chat on the API (MSG-07): the same screen as the sample chat in chat.tsx (list, search, conversation, composer, patient
 * cards, file posts, New chat), reading and writing through /api/messages/chat. The server decides what a member may see, who is
 * in a patient's care team, and what "Seen by" is. New posts arrive by polling (see chat-live-store.ts). Times are Asia/Riyadh.
 */

const ZONE = "Asia/Riyadh"
const PAGE = 50
const SEEN_REFRESH_EVERY = 5
const SEARCH_WAIT_MS = 120

/* ------------------------------------------------------------------ time and names */

const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hour12: false, numberingSystem: "latn" })
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", numberingSystem: "latn" })

/** "10:42" in Riyadh. */
const clock = (iso: string) => timeFmt.format(new Date(iso))

/** "2026-11-16" in Riyadh, built from the parts (never from the machine's zone). */
function dayKey(at: string | Date) {
  const p = Object.fromEntries(dayFmt.formatToParts(typeof at === "string" ? new Date(at) : at).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}

const shiftDay = (key: string, days: number) => {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function useLive() {
  const m = useMsgText()
  const { locale, t, dates } = m
  const ar = locale === "ar"
  const pick = (en: string | null, arText: string | null) => isolate((ar ? arText || en : en) ?? "", locale)
  const personName = (p: { name_en: string; name_ar: string }) => pick(p.name_en, p.name_ar)
  const roomName = (r: ApiChatRoom) => (r.kind === "direct" && r.with ? personName(r.with) : pick(r.name_en, r.name_ar))
  const day = (iso: string) => {
    const k = dayKey(iso)
    const today = dayKey(new Date())
    if (k === today) return t("chat.today")
    if (k === shiftDay(today, -1)) return t("chat.yesterday")
    return dates.dayMonth(new Date(iso))
  }
  /** List time: "10:42" today, "Yesterday", else "22 Nov". */
  const when = (iso: string) => {
    const k = dayKey(iso)
    const today = dayKey(new Date())
    if (k === today) return clock(iso)
    if (k === shiftDay(today, -1)) return t("time.yesterday")
    return dates.dayMonth(new Date(iso))
  }
  return { ...m, pick, personName, roomName, day, when, clockText: (iso: string) => isolate(clock(iso), locale) }
}

export const initialsOf = (name: string) =>
  name
    .replace(/[⁦⁩]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0]?.toUpperCase() ?? "")
    .join("") || "?"

/* ------------------------------------------------------------------ list */

function RoomLead({ room, size = 32 }: { room: ApiChatRoom; size?: 32 | 36 }) {
  const { personName } = useLive()
  if (room.kind === "direct" && room.with) return <PersonAvatar initials={initialsOf(personName(room.with))} />
  const icon: IconName = room.kind === "announcements" ? "notification" : room.kind === "group" ? "messages-2" : "hashtag"
  return (
    <span style={{ width: size, height: size }} className={cn("inline-flex shrink-0 items-center justify-center rounded-[10px]", size === 36 ? "bg-accent text-primary" : "bg-muted text-foreground")}>
      <Icon name={icon} size={18} />
    </span>
  )
}

function RoomRow({ room, selected, onSelect, href, flush }: { room: ApiChatRoom; selected?: boolean; onSelect?: () => void; href?: string; flush?: boolean }) {
  const { t, roomName, when, pick } = useLive()
  const last = room.last ? (room.last.mine ? t("chatLive.you", { text: room.last.text ?? "" }) : (room.last.text ?? "")) : t("chatLive.started")
  const body = (
    <>
      <RoomLead room={room} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <span className={cn("flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium", selected ? "text-primary" : "text-foreground")}>
            <span className="truncate">{roomName(room)}</span>
            {room.with && <PresenceDot presence={room.with.presence} />}
            {room.muted && <Icon name="volume-slash" size={14} className="shrink-0 text-muted-foreground" />}
          </span>
          {room.last && <span className="shrink-0 text-xs text-muted-foreground">{when(room.last.at)}</span>}
        </span>
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{pick(last, last)}</span>
          <CountPill n={room.unread} />
        </span>
      </span>
    </>
  )
  const cls = cn(
    "flex w-full items-center gap-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
    flush ? "border-b py-3 last:border-b-0" : "rounded-lg px-3 py-2.5",
    selected ? "bg-accent" : !flush && "hover:bg-muted/50"
  )
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onSelect} className={cls} aria-current={selected || undefined}>
      {body}
    </button>
  )
}

function RoomList({ rooms, q, selected, onSelect, linkRows }: { rooms: ApiChatRoom[]; q: string; selected?: number; onSelect?: (id: number) => void; linkRows?: boolean }) {
  const { t, roomName } = useLive()
  const words = q.trim().toLowerCase()
  const match = (r: ApiChatRoom) => !words || [roomName(r), r.name_en, r.name_ar, r.with?.name_en, r.with?.name_ar, r.with?.title_en, r.with?.title_ar].some((s) => s?.toLowerCase().includes(words))
  const groups: [string, ApiChatRoom[]][] = [
    [t("chat.channels"), rooms.filter((r) => (r.kind === "channel" || r.kind === "announcements") && match(r))],
    [t("chat.groups"), rooms.filter((r) => r.kind === "group" && match(r))],
    [t("chat.direct"), rooms.filter((r) => r.kind === "direct" && match(r))],
  ]
  if (!groups.some(([, l]) => l.length)) return <p className="px-1 py-6 text-center text-xs text-muted-foreground">{t(words ? "chat.empty" : "chat.emptyYet")}</p>
  return (
    <div className="flex flex-col gap-3.5">
      {groups
        .filter(([, l]) => l.length)
        .map(([label, list]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <p className="px-1 pb-1 text-xs font-medium text-muted-foreground">{label}</p>
            {list.map((r) => (
              <RoomRow key={r.id} room={r} flush={linkRows} selected={!linkRows && selected === r.id} onSelect={() => onSelect?.(r.id)} href={linkRows ? roomHref(String(r.id)) : undefined} />
            ))}
          </div>
        ))}
    </div>
  )
}

export function ListSkeleton() {
  return (
    <div className="flex flex-col gap-1" aria-busy="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <SkeletonRow key={i} cells={[32, 140, 60]} className="py-2.5" />
      ))}
    </div>
  )
}

export function LoadFailed({ onRetry, what }: { onRetry: () => void; what?: "posts" }) {
  const { t } = useLive()
  return (
    <div className="flex flex-col items-start gap-2">
      <Note tone="destructive" icon="danger">
        <span className="font-medium">{t(what === "posts" ? "chatLive.postsFailed" : "chatLive.loadFailed")}</span> · {t("chatLive.loadFailedText")}
      </Note>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("actions.tryAgain")}
      </Button>
    </div>
  )
}

function SearchBox({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  const { t } = useLive()
  return (
    <div className="relative">
      <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("chat.search")} aria-label={t("chat.search")} className="ps-9" />
    </div>
  )
}

/* ------------------------------------------------------------------ posts of one room */

type Row = ApiChatPost & { pending?: boolean }

/**
 * The posts of one room: the newest 50 on opening (the room is marked read), older pages on demand, new posts every
 * POSTS_POLL_MS while the browser tab is visible. "Seen by" numbers are read again every few polls.
 */
function useRoomPosts(roomId: number, onNew?: (posts: ApiChatPost[]) => void) {
  const { t } = useLive()
  const onNewRef = React.useRef(onNew)
  React.useEffect(() => {
    onNewRef.current = onNew
  })
  const [rows, setRows] = React.useState<Row[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [hasMore, setHasMore] = React.useState(false)
  const [loadingOlder, setLoadingOlder] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const rowsRef = React.useRef<Row[] | null>(null)
  React.useEffect(() => {
    rowsRef.current = rows
  })

  const read = React.useCallback(() => {
    patchChatRoom(roomId, { unread: 0 })
    markChatRead(roomId)
      .then(() => reloadChatRooms())
      .catch(() => undefined)
  }, [roomId])

  React.useEffect(() => {
    const ctl = new AbortController()
    listChatPosts(roomId, { limit: PAGE }, ctl.signal)
      .then((res) => {
        setRows(res.data)
        setHasMore(res.meta.has_more)
        read()
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailed(true)
      })
    return () => ctl.abort()
  }, [roomId, attempt, read])

  React.useEffect(() => {
    let n = 0
    let busy = false
    const id = setInterval(() => {
      const cur = rowsRef.current
      if (!cur || busy || document.visibilityState !== "visible") return
      n += 1
      const real = cur.filter((r) => !r.pending)
      const newest = real.length ? real[real.length - 1].id : 0
      busy = true
      listChatPosts(roomId, { after: newest })
        .then((res) => {
          if (res.data.length) {
            onNewRef.current?.(res.data)
            setRows((all) => {
              const seen = new Set((all ?? []).map((r) => r.id))
              return [...(all ?? []), ...res.data.filter((p) => !seen.has(p.id))]
            })
            read()
          }
          if (n % SEEN_REFRESH_EVERY !== 0) return undefined
          return listChatPosts(roomId, { limit: PAGE }).then((latest) => {
            const seenBy = new Map(latest.data.map((p) => [p.id, p.seen_by]))
            setRows((all) => (all ? all.map((r) => (r.mine && seenBy.has(r.id) ? { ...r, seen_by: seenBy.get(r.id) ?? r.seen_by } : r)) : all))
          })
        })
        .catch(() => undefined)
        .finally(() => {
          busy = false
        })
    }, POSTS_POLL_MS)
    return () => clearInterval(id)
  }, [roomId, read])

  const olderRef = React.useRef<() => void>(() => undefined)
  const older = React.useCallback(() => {
    const cur = rowsRef.current
    if (!cur || loadingOlder || !hasMore) return
    const oldest = cur.find((r) => !r.pending)
    if (!oldest) return
    setLoadingOlder(true)
    listChatPosts(roomId, { before: oldest.id, limit: PAGE })
      .then((res) => {
        setRows((all) => {
          const seen = new Set((all ?? []).map((r) => r.id))
          return [...res.data.filter((p) => !seen.has(p.id)), ...(all ?? [])]
        })
        setHasMore(res.meta.has_more)
      })
      .catch(() => toast.error(t("chatLive.postsFailed"), { description: t("chatLive.loadFailedText"), retry: () => olderRef.current() }))
      .finally(() => setLoadingOlder(false))
  }, [roomId, loadingOlder, hasMore, t])
  React.useEffect(() => {
    olderRef.current = older
  })

  return { rows, setRows, failed, hasMore, loadingOlder, older, retry: () => {
      setRows(null)
      setFailed(false)
      setAttempt((n) => n + 1)
    },
  }
}

/* ------------------------------------------------------------------ patient card and file card */

const cardCls =
  "flex w-fit max-w-full items-center gap-2.5 rounded-[10px] border bg-card py-2 ps-2 pe-3 text-start outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60"

/** Open a patient card: the API checks the care team and logs the open or the refusal (the same for a card in a post and one in the side card). */
export function useOpenPatientCard(roomId: number) {
  const { t, personName } = useLive()
  const router = useRouter()
  const [busy, setBusy] = React.useState(false)
  const again = React.useRef<(p: { id: number; name_en: string; name_ar: string }) => void>(() => undefined)
  const open = React.useCallback(
    (p: { id: number; name_en: string; name_ar: string }) => {
      if (busy) return
      setBusy(true)
      openChatPatientCard(p.id, roomId)
        .then((res) => {
          if (!res.data.allowed) {
            toast.warning(t("chat.locked", { name: personName(p).split(" ")[0] }), { description: t("chat.lockedText") })
            return
          }
          if (isModuleEnabled("patients")) router.push(patientHref(String(p.id)))
        })
        .catch(() => toast.error(t("chatLive.openFailed"), { description: t("chatLive.openFailedText"), retry: () => again.current(p) }))
        .finally(() => setBusy(false))
    },
    [busy, roomId, router, t, personName]
  )
  React.useEffect(() => {
    again.current = open
  })
  return { open, busy }
}

function PatientCard({ post, room }: { post: ApiChatPost; room: ApiChatRoom }) {
  const { t, personName, l } = useLive()
  const { open, busy } = useOpenPatientCard(room.id)
  const p = post.patient
  if (!p) return null
  return (
    <button type="button" onClick={() => open(p)} disabled={busy} className={cardCls}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-accent text-primary">
        <Icon name="profile-2user" size={18} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-xs font-medium text-foreground">
          {personName(p)} · {l(p.mrn)}
        </span>
        <span className="text-xs text-muted-foreground">{t("chat.careOnly")}</span>
      </span>
      <Icon name="lock" size={16} className="shrink-0 text-muted-foreground" />
    </button>
  )
}

function FileCard({ post, room }: { post: ApiChatPost; room: ApiChatRoom }) {
  const { t, l } = useLive()
  const [busy, setBusy] = React.useState(false)
  const f = post.file
  if (!f) return null
  const meta = `${(f.mime.split("/")[1] ?? "file").toUpperCase()} · ${Math.max(1, Math.round(f.size / 1024))} KB`
  const get = () => {
    if (busy) return
    setBusy(true)
    downloadChatFile(room.id, post.id)
      .then((blob) => saveBlob(blob, f.name))
      .catch(() => toast.error(t("chatLive.downloadFailed"), { retry: get }))
      .finally(() => setBusy(false))
  }
  return (
    <button type="button" onClick={get} disabled={busy} className={cardCls}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-muted text-foreground">
        <Icon name="document-text" size={18} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-xs font-medium text-foreground">{l(f.name)}</span>
        <span className="text-xs text-muted-foreground">{l(meta)}</span>
      </span>
    </button>
  )
}

/* ------------------------------------------------------------------ conversation */

function Posts({ room, rows }: { room: ApiChatRoom; rows: Row[] }) {
  const { t, pick, personName, day, clockText } = useLive()
  const bubble = (m: Row, mine: boolean) => (
    <>
      {(m.kind === "text" || m.kind === "patient") && (
        <p className={cn("max-w-[80%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap", mine ? "bg-primary text-primary-foreground" : "bg-muted text-foreground", m.pending && "opacity-60")}>{pick(m.text_en, m.text_ar)}</p>
      )}
      {m.kind === "patient" && <PatientCard post={m} room={room} />}
      {m.kind === "file" && <FileCard post={m} room={room} />}
    </>
  )
  return (
    <div className="flex flex-col gap-3.5">
      {rows.map((m, i) => {
        const pill = i === 0 || dayKey(rows[i - 1].at) !== dayKey(m.at) ? day(m.at) : null
        return (
          <React.Fragment key={m.id}>
            {pill && (
              <div className="flex justify-center">
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">{pill}</span>
              </div>
            )}
            {m.kind === "system" ? (
              <div className="flex justify-center">
                <span
                  className={cn(
                    "inline-flex max-w-full items-start gap-1.5 rounded-2xl px-3 py-1 text-xs font-medium",
                    m.tone === "destructive" ? "bg-destructive-soft text-destructive-soft-foreground" : "bg-info-soft text-info-soft-foreground"
                  )}
                >
                  <Icon name="danger" size={14} className="shrink-0" />
                  {pick(m.text_en, m.text_ar)}
                </span>
              </div>
            ) : m.mine ? (
              <div className="flex flex-col items-end gap-1">
                {bubble(m, true)}
                <span className="text-xs text-muted-foreground">{m.seen_by ? t("chat.seenBy", { time: clockText(m.at), n: m.seen_by }) : t("chat.sent", { time: clockText(m.at) })}</span>
              </div>
            ) : (
              <div className="flex items-start gap-2.5">
                <PersonAvatar initials={initialsOf(m.from ? personName(m.from) : "")} />
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <span className="flex items-center gap-2 text-xs">
                    <span className="font-medium text-foreground">{m.from ? personName(m.from) : ""}</span>
                    <span className="text-muted-foreground">{clockText(m.at)}</span>
                  </span>
                  {bubble(m, false)}
                </div>
              </div>
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}

const isAdmin = () => readSignedIn()?.roles.includes("admin") ?? false

/** Composer: attach, text, Send, and the privacy line. Announcements: admins only. A failed send keeps the text with an error and a retry. */
function Composer({ room, setRows, onSent }: { room: ApiChatRoom; setRows: React.Dispatch<React.SetStateAction<Row[] | null>>; onSent: () => void }) {
  const { t, roomName } = useLive()
  const canPost = holdsPermission("messages.chat.post")
  const [text, setText] = React.useState("")
  const [error, setError] = React.useState<string>()
  const [failed, setFailed] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const seq = React.useRef(0)
  const fileInput = React.useRef<HTMLInputElement>(null)
  const name = roomName(room)
  if (room.post_by === "admins" && !isAdmin()) return <p className="rounded-[10px] bg-muted p-3 text-xs text-muted-foreground">{t("chat.adminsOnly", { name })}</p>

  const done = (post: ApiChatPost, temp?: number) => {
    setRows((all) => [...(all ?? []).filter((r) => r.id !== temp), post])
    patchChatRoom(room.id, { last: { text: post.text_en, kind: post.kind, at: post.at, mine: true }, unread: 0 })
    moveChatRoomUp(room.id)
    onSent()
  }

  const send = () => {
    const v = text.trim()
    if (!v) return setError(t("chat.errEmpty"))
    if (busy) return
    setBusy(true)
    setError(undefined)
    setFailed(false)
    seq.current += 1
    const tempId = -seq.current
    setRows((all) => [...(all ?? []), { id: tempId, kind: "text", from: null, mine: true, at: new Date().toISOString(), text_en: v, text_ar: null, tone: null, patient: null, file: null, seen_by: null, pending: true }])
    onSent()
    postChatText(room.id, v)
      .then((res) => {
        done(res.data, tempId)
        toast.success(t("toasts.chatSent"), { description: t("toasts.chatSentText", { name, n: res.meta.member_count }) })
        setText("")
      })
      .catch((e: unknown) => {
        setRows((all) => (all ?? []).filter((r) => r.id !== tempId))
        if (e instanceof ApiError && e.status === 422 && e.fieldErrors?.patient) setError(t("chat.noPatients", { name }))
        else if (e instanceof ApiError && e.status === 422 && e.fieldErrors?.text) setError(t("chat.errEmpty"))
        else {
          setError(t("chatLive.sendFailed"))
          setFailed(true)
        }
      })
      .finally(() => setBusy(false))
  }

  const attach = (f: File) => {
    if (busy) return
    setBusy(true)
    postChatFile(room.id, f)
      .then((res) => {
        done(res.data)
        toast.info(t("toasts.fileAttached"), { description: f.name })
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 422) toast.error(t("chatLive.fileRefused"), { description: t("chatLive.fileRefusedText"), retry: () => fileInput.current?.click() })
        else toast.error(t("chatLive.sendFailed"), { retry: () => attach(f) })
      })
      .finally(() => setBusy(false))
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={cn("flex items-center gap-2 rounded-[10px] border bg-card py-2 ps-3 pe-2", error ? "border-destructive" : "border-input")}>
        <input
          ref={fileInput}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ""
            if (f) attach(f)
          }}
        />
        <Button variant="ghost" size="icon" className="size-8" onClick={() => fileInput.current?.click()} aria-label={t("chat.attach")} disabled={!canPost || busy}>
          <Icon name="paperclip-2" size={20} />
        </Button>
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setError(undefined)
            setFailed(false)
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
          placeholder={t("chat.ph", { name })}
          aria-label={t("chat.ph", { name })}
          aria-invalid={!!error || undefined}
          disabled={!canPost}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        <Button size="sm" onClick={send} disabled={!canPost || busy}>
          <Icon name="send-2" size={18} />
          {t("actions.send")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="flex items-center gap-2 text-xs text-destructive">
          <span>{error}</span>
          {failed && (
            <Button variant="outline" size="sm" onClick={send}>
              {t("actions.tryAgain")}
            </Button>
          )}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("chat.privacy")}</p>
    </div>
  )
}

/** Conversation pane: header (mark, name, members and branch, info), posts, composer. `fill` = the two-pane view with its own scroll. */
export function LiveConversationPane({
  room,
  head = true,
  headClass,
  fill,
  info,
  note,
  onNewPosts,
}: {
  room: ApiChatRoom
  head?: boolean
  headClass?: string
  fill?: boolean
  info?: boolean
  /** A short line after the members line (the Conversation page: "Muted until 23:10"). */
  note?: string
  /** Called with the posts that arrive while the room is open (the Conversation page reads its side cards again for files and patient cards). */
  onNewPosts?: (posts: ApiChatPost[]) => void
}) {
  const { t, roomName, personName, pick } = useLive()
  const { rows, setRows, failed, hasMore, loadingOlder, older, retry } = useRoomPosts(room.id, onNewPosts)
  const scroller = React.useRef<HTMLDivElement>(null)
  const stick = React.useRef(true)
  const before = React.useRef<number | null>(null)
  const count = rows?.length ?? 0

  // Keep the newest post in sight when I was at the bottom (or just wrote); keep my place when an older page lands on top.
  React.useLayoutEffect(() => {
    const el = scroller.current
    if (!fill || !el) return
    if (before.current !== null) {
      el.scrollTop = el.scrollHeight - before.current
      before.current = null
    } else if (stick.current) el.scrollTop = el.scrollHeight
  }, [fill, count])

  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    if (el.scrollTop < 60 && hasMore && !loadingOlder) {
      before.current = el.scrollHeight
      older()
    }
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-4", fill && "h-full")}>
      {head && (
        <div className={cn("flex items-center gap-2.5 border-b pb-3.5", headClass)}>
          <RoomLead room={room} size={36} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">{roomName(room)}</span>
            <span className="text-xs text-muted-foreground">
              {room.with
                ? pick(room.with.title_en, room.with.title_ar) || personName(room.with)
                : room.branch
                  ? t("chat.membersBranch", { n: room.member_count, branch: pick(room.branch.name_en, room.branch.name_ar) })
                  : t("chat.members", { n: room.member_count })}
              {note ? ` · ${note}` : ""}
            </span>
          </span>
          {info && (
            <Button variant="ghost" size="icon" asChild>
              <Link href={roomHref(String(room.id))} aria-label={t("actions.info")}>
                <Icon name="info-circle" size={22} />
              </Link>
            </Button>
          )}
        </div>
      )}
      <div ref={scroller} onScroll={fill ? onScroll : undefined} className={cn(fill && "min-h-0 flex-1 overflow-y-auto")}>
        {failed ? (
          <LoadFailed onRetry={retry} what="posts" />
        ) : rows === null ? (
          <div className="flex flex-col gap-3.5" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <SkeletonRow key={i} cells={[32, 220]} className="py-1" />
            ))}
          </div>
        ) : (
          <>
            {hasMore && !fill && (
              <div className="mb-3 flex justify-center">
                <Button variant="outline" size="sm" onClick={older} disabled={loadingOlder}>
                  {t("actions.showMore")}
                </Button>
              </div>
            )}
            {loadingOlder && fill && <SkeletonRow cells={[32, 220]} className="mb-3 py-1" />}
            {rows.length === 0 ? <p className="py-6 text-center text-xs text-muted-foreground">{t("chatLive.started")}</p> : <Posts room={room} rows={rows} />}
          </>
        )}
      </div>
      <Composer
        room={room}
        setRows={setRows}
        onSent={() => {
          stick.current = true
        }}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ Chat tab */

/** The Chat tab on the API. Desktop (xl): one card, the list and the open conversation; tablet and mobile: the list only. */
export function LiveChatBody() {
  const { t } = useLive()
  const { rooms, unread, failed, reload } = useChatRooms()
  const [q, setQ] = React.useState("")
  const [sel, setSel] = React.useState<number>()
  const [newChat, setNewChat] = React.useState(false)
  const list = rooms ?? []
  const current = list.find((r) => r.id === sel) ?? list.find((r) => r.kind !== "direct") ?? list[0]
  const head = (
    <div className="flex items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-lg font-semibold text-foreground">{t("chat.title")}</h2>
        <p className="text-xs text-muted-foreground">{unread ? t("chat.subUnread", { n: unread }) : t("chat.sub")}</p>
      </div>
      <Button variant="outline" size="icon" onClick={() => setNewChat(true)} aria-label={t("actions.newChat")} disabled={!holdsPermission("messages.chat.create")}>
        <Icon name="add" size={20} />
      </Button>
    </div>
  )
  const listBody = rooms === null ? failed ? <LoadFailed onRetry={() => void reload()} /> : <ListSkeleton /> : <RoomList rooms={list} q={q} selected={current?.id} onSelect={setSel} />
  return (
    <>
      <div className="hidden h-[780px] overflow-hidden rounded-[14px] border bg-card xl:flex">
        <div className="flex w-[300px] shrink-0 flex-col gap-3.5 overflow-y-auto border-e px-3 py-4">
          {head}
          <SearchBox q={q} setQ={setQ} />
          {listBody}
        </div>
        <div className="min-w-0 flex-1 p-6">
          {current ? (
            <LiveConversationPane key={current.id} room={current} fill info />
          ) : rooms === null ? (
            <ListSkeleton />
          ) : (
            <EmptyState icon="messages-2" title={t("chat.pick")} description={t("chat.pickText")} />
          )}
        </div>
      </div>
      <section className="flex flex-col gap-4 rounded-[14px] border bg-card p-4 xl:hidden">
        {head}
        <SearchBox q={q} setQ={setQ} />
        {rooms === null ? listBody : <RoomList rooms={list} q={q} linkRows />}
      </section>
      {newChat && <LiveNewChatDialog onOpenChange={setNewChat} />}
    </>
  )
}

/** Header action on Chat: New chat. */
export function LiveChatActions() {
  const { t } = useLive()
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={!holdsPermission("messages.chat.create")}>
        <Icon name="add" size={18} />
        {t("actions.newChat")}
      </Button>
      {open && <LiveNewChatDialog onOpenChange={setOpen} />}
    </>
  )
}

/* ------------------------------------------------------------------ New chat */

/** New chat on the API: type, name (not for Direct), people (type-ahead chips from the branch's staff), patients checkbox, Start chat. */
export function LiveNewChatDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const { t, personName, pick } = useLive()
  const router = useRouter()
  const [type, setType] = React.useState<"direct" | "group" | "channel">("group")
  const [name, setName] = React.useState("")
  const [people, setPeople] = React.useState<ApiChatPerson[]>([])
  const [q, setQ] = React.useState("")
  const [hits, setHits] = React.useState<ApiChatPerson[]>([])
  const [patients, setPatients] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [server, setServer] = React.useState<{ name?: string; people?: string }>({})
  const errors = {
    name: type !== "direct" && !name.trim() ? t("newChat.errName") : server.name,
    people: !people.length ? t("newChat.errPeople") : type === "direct" && people.length > 1 ? t("newChat.errDirect") : server.people,
  }
  const shown = q.trim() ? hits : []
  const invalid = Object.values(errors).some(Boolean)

  React.useEffect(() => {
    const words = q.trim()
    if (!words) return
    const ctl = new AbortController()
    const id = setTimeout(() => {
      searchChatPeople(words, ctl.signal)
        .then((res) => setHits(res.data.filter((p) => !people.some((x) => x.id === p.id))))
        .catch(() => undefined)
    }, SEARCH_WAIT_MS)
    return () => {
      clearTimeout(id)
      ctl.abort()
    }
  }, [q, people])

  const add = (p: ApiChatPerson) => {
    setPeople((list) => [...list, p])
    setQ("")
    setHits([])
    setServer({})
  }

  const start = () => {
    setTried(true)
    if (invalid || busy) return
    setBusy(true)
    createChatRoom({ kind: type, name: type === "direct" ? undefined : name.trim(), people: people.map((p) => p.id), patients_allowed: patients })
      .then(async (res) => {
        await reloadChatRooms()
        if (res.meta.created) {
          const label = res.data.kind === "direct" && res.data.with ? personName(res.data.with) : pick(res.data.name_en, res.data.name_ar)
          toast.success(t("toasts.convCreated"), { description: t("toasts.convCreatedText", { name: label, n: res.data.member_count }) })
        }
        onOpenChange(false)
        router.push(roomHref(String(res.data.id)))
      })
      .catch((e: unknown) => {
        const fields = e instanceof ApiError && e.status === 422 ? e.fieldErrors : undefined
        if (fields && (fields.name || fields.people)) setServer({ name: fields.name ? t("newChat.errName") : undefined, people: fields.people ? t("newChat.errPeople") : undefined })
        else toast.error(t("chatLive.startFailed"), { description: t("chatLive.startFailedText"), retry: start })
      })
      .finally(() => setBusy(false))
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("newChat.title")}
      description={t("newChat.sub")}
      icon="messages-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={start} disabled={busy}>
          {t("newChat.start")}
        </Button>
      }
    >
      {tried && invalid && <Note tone="destructive">{t("newChat.strip")}</Note>}
      <Field label={t("newChat.type")} required>
        {(c) => (
          <Segmented
            {...c}
            value={type}
            onValueChange={(v) => {
              setType(v)
              setServer({})
            }}
            options={[
              { value: "direct", label: t("newChat.direct") },
              { value: "group", label: t("newChat.group") },
              { value: "channel", label: t("newChat.channel") },
            ]}
          />
        )}
      </Field>
      {type !== "direct" && (
        <Field label={t("newChat.name")} required error={tried ? errors.name : undefined}>
          <Input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setServer({})
            }}
          />
        </Field>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-foreground">{t("newChat.people")}</span>
        <div className="relative">
          <div className={cn("flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border bg-card px-2 py-1.5", tried && errors.people ? "border-destructive" : "border-input")}>
            {people.map((p) => (
              <span key={p.id} className="inline-flex h-6 items-center gap-1 rounded-md bg-accent px-2 text-xs font-medium text-primary">
                {personName(p)}
                <button type="button" onClick={() => setPeople(people.filter((x) => x.id !== p.id))} aria-label={personName(p)} className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Icon name="close-circle" size={14} />
                </button>
              </span>
            ))}
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && shown[0]) {
                  e.preventDefault()
                  add(shown[0])
                }
                if (e.key === "Backspace" && !q && people.length) setPeople(people.slice(0, -1))
              }}
              placeholder={t("newChat.peoplePh")}
              aria-label={t("newChat.people")}
              className="min-w-28 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          {shown.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border bg-popover p-1 shadow-md">
              {shown.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => add(p)} className="flex w-full flex-col items-start rounded-md px-2.5 py-1.5 text-start hover:bg-muted">
                    <span className="text-sm text-foreground">{personName(p)}</span>
                    <span className="text-xs text-muted-foreground">{pick(p.title_en, p.title_ar)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {tried && errors.people && <p className="text-xs text-destructive">{errors.people}</p>}
      </div>
      <PatientsCheck checked={patients} onChange={setPatients} />
    </ResponsiveDialog>
  )
}

function PatientsCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const { t } = useLive()
  const id = React.useId()
  return (
    <div className="flex items-center gap-2 py-1">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <label htmlFor={id} className="cursor-pointer text-sm text-foreground">
        {t("newChat.patients")}
      </label>
    </div>
  )
}

/* ------------------------------------------------------------------ Conversation page */
