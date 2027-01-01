"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { ApiError, getChatRoom, updateChatMe, type ApiChatMeInput, type ApiChatMyChoices, type ApiChatPost, type ApiChatRoomPage } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { Link } from "@/i18n/navigation"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { LiveConversationPane, LiveNewChatDialog, LoadFailed, useLive } from "./chat-live"
import { patchChatRoom, reloadChatRooms, useChatRooms } from "./chat-live-store"
import { FilesCard, LiveAddPeopleDialog, MembersCard, NotificationsCard, PatientsCard, canAddPeople } from "./conversation-side"
import { MessagesInner } from "./frame"
import { chatHref } from "./href"
import { messagesTabsFor } from "./roles"

/*
 * Chat · Conversation on the API (`/messages/chat/conversation?id=`, MSG-08): the room's header (Mute, Add people), the conversation
 * (the same posts and composer as the Chat tab), and the side column. The chrome of the page (room, first members, files, patient
 * cards, my choices) is one request; the posts load and poll on their own (chat-live.tsx). A room that does not exist or that I am
 * not in answers 404 and shows "Conversation not found". Pin and unpin controls are not built (the screen has none yet).
 */

const ZONE = "Asia/Riyadh"
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hour12: false, numberingSystem: "latn" })

type Load = { state: "loading" } | { state: "missing" } | { state: "failed" } | { state: "ready"; page: ApiChatRoomPage }

function NotFound() {
  const { t } = useLive()
  return (
    <div className="rounded-xl border bg-card p-4">
      <EmptyState
        icon="messages-2"
        title={t("chat.notFound")}
        description={t("chat.notFoundText")}
        className="py-16"
        actions={
          <Button variant="outline" asChild>
            <Link href={chatHref()}>{t("chat.backToChat")}</Link>
          </Button>
        }
      />
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6" aria-busy="true">
      <section className="flex min-w-0 flex-col gap-3.5 rounded-[14px] border bg-card p-4 md:p-6">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonRow key={i} cells={[32, 220]} className="py-1" />
        ))}
      </section>
      <div className="flex flex-col gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2 rounded-[14px] border bg-card p-4">
            <SkeletonRow cells={[120]} className="py-1" />
            <SkeletonRow cells={[32, 140]} className="py-1" />
            <SkeletonRow cells={[32, 140]} className="py-1" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** The page for the room of `?id=`; another id starts a fresh page (its own state, no old room shown while the new one loads). */
export function LiveConversationPage() {
  const id = Number(useSearchParams().get("id"))
  // Without the Chat permission nothing is asked for: the page shows "no access", as the Chat tab does (D575).
  if (!messagesTabsFor(holdsPermission).includes("chat")) return <MessagesInner tab="chat" />
  return <LiveConversation key={id} id={id} />
}

function LiveConversation({ id }: { id: number }) {
  const { t, roomName, personName } = useLive()
  const { rooms } = useChatRooms()
  const [loaded, setLoad] = React.useState<Load>({ state: "loading" })
  const load: Load = Number.isInteger(id) && id >= 1 ? loaded : { state: "missing" }
  const [attempt, setAttempt] = React.useState(0)
  const [dlg, setDlg] = React.useState<null | "add" | "new">(null)
  const [busyMute, setBusyMute] = React.useState(false)
  const page = load.state === "ready" ? load.page : null
  const room = page?.room

  // The chrome of the page: one request on opening, again when the room's people or its files and cards change.
  const reload = React.useCallback(
    (signal?: AbortSignal, quiet = true) => {
      getChatRoom(id, signal)
        .then((res) => setLoad({ state: "ready", page: res.data }))
        .catch((e: unknown) => {
          if (signal?.aborted) return
          if (e instanceof ApiError && e.status === 401) return
          if (e instanceof ApiError && e.status === 404) setLoad({ state: "missing" })
          else if (!quiet) setLoad({ state: "failed" })
        })
    },
    [id]
  )
  React.useEffect(() => {
    if (!Number.isInteger(id) || id < 1) return
    const ctl = new AbortController()
    reload(ctl.signal, false)
    return () => ctl.abort()
  }, [id, reload, attempt])

  // The room list is read every few seconds anyway: a new member count means people were added, so read the side column again.
  const listed = rooms?.find((r) => r.id === id)?.member_count
  const known = room?.member_count
  const lastListed = React.useRef<number | undefined>(undefined)
  React.useEffect(() => {
    if (listed !== undefined && known !== undefined && listed !== known && lastListed.current !== listed) {
      lastListed.current = listed
      reload()
    }
  }, [listed, known, reload])

  const onNewPosts = React.useCallback(
    (posts: ApiChatPost[]) => {
      if (posts.some((p) => p.kind === "file" || p.kind === "patient")) reload()
    },
    [reload]
  )

  const name = room ? roomName(room) : ""
  const title = room ? name : t("titles.conversation")
  usePageTitle({
    title,
    back: chatHref(),
    crumbs: [
      { label: t("title"), href: "/messages" },
      { label: t("chat.title"), href: chatHref() },
    ],
  })

  const setMe = (me: ApiChatMyChoices) => setLoad((cur) => (cur.state === "ready" ? { state: "ready", page: { ...cur.page, me, room: { ...cur.page.room, muted: me.muted } } } : cur))

  // My own choices: shown at once, put back when the save fails.
  const save = (body: ApiChatMeInput, optimistic: Partial<ApiChatMyChoices>): Promise<ApiChatMyChoices | null> => {
    if (!page) return Promise.resolve(null)
    const before = page.me
    setMe({ ...before, ...optimistic })
    return updateChatMe(page.room.id, body)
      .then((res) => {
        setMe(res.data)
        patchChatRoom(page.room.id, { muted: res.data.muted })
        return res.data
      })
      .catch(() => {
        setMe(before)
        toast.error(t("chatLive.saveFailed"), { description: t("chatLive.saveFailedText"), retry: () => void save(body, optimistic) })
        return null
      })
  }

  const mute = () => {
    if (!page || busyMute) return
    const on = !page.me.muted
    setBusyMute(true)
    void save({ mute: on }, { muted: on })
      .then((me) => {
        if (!me) return
        if (me.muted) toast.info(t("toasts.muted"), { description: t("toasts.mutedText") })
        else toast.info(t("toasts.unmuted"), { description: t("toasts.unmutedText") })
      })
      .finally(() => setBusyMute(false))
  }

  const mutedNote = page?.me.muted && page.me.muted_until ? t("chat.mutedTill", { time: timeFmt.format(new Date(page.me.muted_until)) }) : undefined
  const canAdd = room ? canAddPeople(room) : false
  const canNew = holdsPermission("messages.chat.create")

  if (!room || !page)
    return (
      <MessagesInner tab="chat">
        {load.state === "missing" ? (
          <NotFound />
        ) : load.state === "failed" ? (
          <div className="rounded-xl border bg-card p-4">
            <LoadFailed
              onRetry={() => {
                setLoad({ state: "loading" })
                setAttempt((n) => n + 1)
              }}
            />
          </div>
        ) : (
          <PageSkeleton />
        )}
      </MessagesInner>
    )

  const roomTitle = room.kind === "direct" && room.with ? personName(room.with) : name
  return (
    <>
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={chatHref()} aria-label={t("actions.back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <span className="flex min-w-0 flex-1 flex-col">
          <h1 className="truncate text-lg font-semibold leading-tight">{roomTitle}</h1>
          {mutedNote && <span className="truncate text-xs text-muted-foreground">{mutedNote}</span>}
        </span>
        <ActionMenu
          title={roomTitle}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("actions.more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[
            [
              canAdd && { key: "add", icon: "user-add", label: t("actions.addPeople"), onSelect: () => setDlg("add") },
              { key: "mute", icon: "volume-slash", label: page.me.muted ? t("actions.unmute") : t("actions.mute"), onSelect: mute },
              canNew && { key: "new", icon: "messages-2", label: t("actions.newChat"), onSelect: () => setDlg("new") },
            ],
          ]}
        />
      </div>
      <MessagesInner
        tab="chat"
        actions={
          <>
            <Button variant="outline" onClick={mute} disabled={busyMute}>
              <Icon name="volume-slash" size={18} />
              {page.me.muted ? t("actions.unmute") : t("actions.mute")}
            </Button>
            {canAdd && (
              <Button onClick={() => setDlg("add")}>
                <Icon name="user-add" size={18} />
                {t("actions.addPeople")}
              </Button>
            )}
          </>
        }
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
          <section className="min-w-0 rounded-[14px] border bg-card p-4 md:p-6">
            <LiveConversationPane key={room.id} room={room} headClass="hidden md:flex" note={mutedNote} onNewPosts={onNewPosts} />
          </section>
          <div className="flex flex-col gap-4">
            <MembersCard page={page} room={room} onAdd={canAdd ? () => setDlg("add") : undefined} />
            <FilesCard page={page} room={room} />
            <PatientsCard page={page} room={room} />
            <NotificationsCard me={page.me} onChange={(patch) => void save(patch, patch)} />
          </div>
        </div>
      </MessagesInner>
      {dlg === "add" && (
        <LiveAddPeopleDialog
          room={room}
          name={name}
          onOpenChange={(o) => !o && setDlg(null)}
          onAdded={() => {
            reload()
            void reloadChatRooms()
          }}
        />
      )}
      {dlg === "new" && <LiveNewChatDialog onOpenChange={(o) => !o && setDlg(null)} />}
    </>
  )
}
