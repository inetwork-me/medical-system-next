"use client"

import * as React from "react"

import {
  ApiError,
  addChatMembers,
  downloadChatFile,
  listChatAddable,
  listChatMembers,
  type ApiChatMember,
  type ApiChatMyChoices,
  type ApiChatPerson,
  type ApiChatRoom,
  type ApiChatRoomPage,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { holdsPermission, readSignedIn } from "@/lib/permissions"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { initialsOf, useLive, useOpenPatientCard } from "./chat-live"
import { MsgCard, Note, PersonAvatar, SwitchRow } from "./parts"

/*
 * The side column of Chat > Conversation on the API (MSG-08): Members, Pinned and files, Patients shared here, Notifications, and the
 * Add people dialog. The server decides who may see what: files and patient cards older than the member's history are not sent, a patient
 * card opens only for the care team (logged either way), and the jobs line is built from the real members.
 */

const SEARCH_WAIT_MS = 120

const KNOWN_ROLES = ["doctor", "nurse", "reception", "claims", "billing", "admin", "director", "lab", "pharmacy"] as const
const isKnownRole = (r: string): r is (typeof KNOWN_ROLES)[number] => (KNOWN_ROLES as readonly string[]).includes(r)

const isAdmin = () => readSignedIn()?.roles.includes("admin") ?? false

/* ------------------------------------------------------------------ Members */

export function MembersCard({ page, room, onAdd }: { page: ApiChatRoomPage; room: ApiChatRoom; onAdd?: () => void }) {
  const { t, locale, personName, pick } = useLive()
  const [all, setAll] = React.useState<ApiChatMember[] | null>(null)
  const [open, setOpen] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const total = Math.max(room.member_count, page.members.total)
  const list = open && all ? all : page.members.items
  const known = [...new Set(page.members.roles.filter(isKnownRole).map((r) => t(`conv.roles.${r}`)))]
  const sep = locale === "ar" ? "، " : ", "
  const rolesText = known.length > 1 ? `${known.slice(0, -1).join(sep)} ${locale === "ar" ? "و" : "and "}${known.at(-1)}` : (known[0] ?? "")

  // A person added elsewhere changes the count: the next "Show all" reads the pages again.
  const lastTotal = React.useRef(total)
  React.useEffect(() => {
    if (lastTotal.current !== total) {
      lastTotal.current = total
      setAll(null)
      setOpen(false)
    }
  }, [total])

  const showAll = async () => {
    if (loading) return
    setLoading(true)
    try {
      const rows: ApiChatMember[] = []
      let next = 1
      for (;;) {
        const res = await listChatMembers(room.id, next)
        rows.push(...res.data)
        if (res.meta.page >= res.meta.last_page) break
        next += 1
      }
      setAll(rows)
      setOpen(true)
      toast.info(t("toasts.moreLoaded", { n: Math.max(0, rows.length - page.members.items.length) }), { description: t("toasts.moreLoadedText") })
    } catch {
      toast.error(t("chatLive.membersFailed"), { description: t("chatLive.loadFailedText"), retry: () => void showAll() })
    } finally {
      setLoading(false)
    }
  }

  return (
    <MsgCard
      title={t("conv.members")}
      sub={t("conv.membersSub", { n: total, roles: rolesText })}
      action={
        onAdd && (
          <Button variant="ghost" onClick={onAdd}>
            <Icon name="user-add" size={18} />
            {t("actions.add")}
          </Button>
        )
      }
    >
      <ul className="flex flex-col gap-3">
        {list.map((m) => {
          const title = pick(m.title_en, m.title_ar)
          const line = m.me && isAdmin() ? `${title} · ${t("roles.admin").toLowerCase()}` : title
          return (
            <li key={m.id} className="flex items-center gap-2.5">
              <PersonAvatar initials={initialsOf(personName(m))} presence={m.presence} />
              <span className="flex min-w-0 flex-col">
                <span className="text-sm text-foreground">{personName(m)}</span>
                <span className="text-xs text-muted-foreground">{line}</span>
              </span>
            </li>
          )
        })}
      </ul>
      {total > page.members.items.length && (
        <Button variant="outline" className="w-full" onClick={open ? () => setOpen(false) : () => void showAll()} disabled={loading}>
          {open ? t("conv.showLess") : t("conv.showAll", { n: total })}
        </Button>
      )}
    </MsgCard>
  )
}

/* ------------------------------------------------------------------ Pinned and files */

export function FilesCard({ page, room }: { page: ApiChatRoomPage; room: ApiChatRoom }) {
  const { t, l } = useLive()
  const [busy, setBusy] = React.useState<number | null>(null)
  const get = (postId: number, name: string) => {
    if (busy !== null) return
    setBusy(postId)
    downloadChatFile(room.id, postId)
      .then((blob) => {
        saveBlob(blob, name)
        toast.success(t("toasts.pdf"), { description: t("toasts.pdfText") })
      })
      .catch(() => toast.error(t("chatLive.downloadFailed"), { retry: () => get(postId, name) }))
      .finally(() => setBusy(null))
  }
  return (
    <MsgCard title={t("conv.pinned")}>
      {page.files.length ? (
        <ul className="flex flex-col">
          {page.files.map((f) => (
            <li key={f.post_id} className="flex items-center gap-3 border-b py-2.5 last:border-b-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                <Icon name="document-text" size={18} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm text-foreground">{l(f.name)}</span>
                <span className="text-xs text-muted-foreground">{l(`${(f.mime.split("/")[1] ?? "file").toUpperCase()} · ${Math.max(1, Math.round(f.size / 1024))} KB`)}</span>
              </span>
              <Button variant="ghost" size="icon" aria-label={t("actions.download")} disabled={busy !== null} onClick={() => get(f.post_id, f.name)}>
                <Icon name="document-download" size={22} />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">{t("conv.pinnedNone")}</p>
      )}
    </MsgCard>
  )
}

/* ------------------------------------------------------------------ Patients shared here */

const ZONE = "Asia/Riyadh"
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", numberingSystem: "latn" })
const dayOf = (at: string | Date) =>
  dayFmt
    .formatToParts(new Date(at))
    .reduce<Record<string, string>>((o, p) => ({ ...o, [p.type]: p.value }), {})

const keyOf = (at: string | Date) => {
  const p = dayOf(at)
  return `${p.year}-${p.month}-${p.day}`
}

export function PatientsCard({ page, room }: { page: ApiChatRoomPage; room: ApiChatRoom }) {
  const { t, l, personName, dates } = useLive()
  const { open, busy } = useOpenPatientCard(room.id)
  if (!room.patients_allowed) return null
  const today = keyOf(new Date())
  return (
    <MsgCard title={t("conv.patients")} sub={t("conv.patientsSub")}>
      {page.patients.length ? (
        <ul className="flex flex-col">
          {page.patients.map((p) => (
            <li key={p.patient_id} className="border-b last:border-b-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => open({ id: p.patient_id, name_en: p.name_en, name_ar: p.name_ar })}
                className="flex w-full items-center gap-3 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60"
              >
                <span className="w-[140px] shrink-0 text-xs text-muted-foreground">{personName(p)}</span>
                <span className="min-w-0 flex-1 text-sm text-foreground">{t("conv.patientLine", { mrn: l(p.mrn), when: keyOf(p.at) === today ? t("chat.today").toLowerCase() : dates.dayMonth(new Date(p.at)) })}</span>
                <Icon name="lock" size={16} className="shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">{t("conv.patientsNone")}</p>
      )}
    </MsgCard>
  )
}

/* ------------------------------------------------------------------ Notifications */

export function NotificationsCard({ me, onChange }: { me: ApiChatMyChoices; onChange: (patch: { mention_only?: boolean; urgent_breaks?: boolean }) => void }) {
  const { t } = useLive()
  return (
    <MsgCard title={t("conv.notifications")}>
      <div className="flex flex-col gap-4">
        <SwitchRow label={t("conv.mentionOnly")} checked={me.mention_only} onChange={(v) => onChange({ mention_only: v })} />
        <SwitchRow label={t("conv.urgent")} checked={me.urgent_breaks} onChange={(v) => onChange({ urgent_breaks: v })} />
      </div>
    </MsgCard>
  )
}

/* ------------------------------------------------------------------ Add people */

export const canAddPeople = (room: ApiChatRoom) => room.kind !== "direct" && holdsPermission("messages.chat.manage_members")

/** Add people: search staff of the branch who are not in the room, tick them, and choose whether they see the last 30 days. */
export function LiveAddPeopleDialog({ room, name, onOpenChange, onAdded }: { room: ApiChatRoom; name: string; onOpenChange: (open: boolean) => void; onAdded: () => void }) {
  const { t, personName, pick } = useLive()
  const [q, setQ] = React.useState("")
  const [pool, setPool] = React.useState<ApiChatPerson[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [picked, setPicked] = React.useState<number[]>([])
  const [history, setHistory] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    const ctl = new AbortController()
    const id = setTimeout(
      () => {
        listChatAddable(room.id, q.trim(), ctl.signal)
          .then((res) => {
            setPool(res.data)
            setFailed(false)
          })
          .catch(() => {
            if (!ctl.signal.aborted) setFailed(true)
          })
      },
      pool === null ? 0 : SEARCH_WAIT_MS
    )
    return () => {
      clearTimeout(id)
      ctl.abort()
    }
    // `pool` only decides whether the first read waits; it must not restart the search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, q, attempt])

  const save = () => {
    setTried(true)
    if (!picked.length || busy) return
    setBusy(true)
    addChatMembers(room.id, picked, history)
      .then((res) => {
        toast.success(t("toasts.peopleAdded", { n: res.data.added }), { description: res.data.history ? t("toasts.peopleAddedHistory") : t("toasts.peopleAddedNew") })
        onAdded()
        onOpenChange(false)
      })
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 422) {
          // Someone else added them first: show who is left.
          setPicked([])
          setAttempt((n) => n + 1)
        }
        toast.error(t("chatLive.addFailed"), { description: t("chatLive.addFailedText"), retry: save })
      })
      .finally(() => setBusy(false))
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("addPeople.title")}
      description={name}
      icon="user-add"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={busy}>
          {t("addPeople.add", { n: picked.length })}
        </Button>
      }
    >
      {tried && !picked.length && <Note tone="destructive">{t("addPeople.strip")}</Note>}
      <Field label={t("addPeople.search")}>
        <div className="relative">
          <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} className="ps-9" autoFocus />
        </div>
      </Field>
      <div className="flex max-h-64 flex-col overflow-y-auto rounded-[10px] border px-3 py-1.5">
        {failed ? (
          <div className="flex flex-col items-start gap-2 py-2">
            <Note tone="destructive" icon="danger">
              {t("chatLive.loadFailed")} · {t("chatLive.loadFailedText")}
            </Note>
            <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              {t("actions.tryAgain")}
            </Button>
          </div>
        ) : pool === null ? (
          <div className="flex flex-col gap-2 py-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-5 animate-pulse rounded bg-muted" />
            ))}
          </div>
        ) : pool.length ? (
          pool.map((p) => (
            <CheckRow
              key={p.id}
              label={`${personName(p)} · ${pick(p.title_en, p.title_ar).toLowerCase()}`}
              checked={picked.includes(p.id)}
              onChange={(v) => setPicked((x) => (v ? [...x, p.id] : x.filter((k) => k !== p.id)))}
            />
          ))
        ) : (
          <p className="py-2 text-xs text-muted-foreground">{t("addPeople.none")}</p>
        )}
      </div>
      <CheckRow label={t("addPeople.history")} checked={history} onChange={setHistory} />
    </ResponsiveDialog>
  )
}

function CheckRow({ label, checked, onChange }: { label: React.ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2 py-1">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <label htmlFor={id} className="cursor-pointer text-sm text-foreground">
        {label}
      </label>
    </div>
  )
}
