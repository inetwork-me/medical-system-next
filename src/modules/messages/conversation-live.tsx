"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { useChatRooms } from "./chat-live-store"
import { ListSkeleton, LiveConversationPane, LoadFailed } from "./chat-live"
import { MessagesInner } from "./frame"
import { chatHref } from "./href"
import { isolate, useMsgText } from "./parts"

/**
 * Chat · Conversation on the API (`/messages/chat/conversation?id=`): header, the conversation, and the side column. Members, pinned
 * files, patients shared here, notifications, Mute and Add people belong to the Conversation page story (MSG-08): they stay on
 * the screen, switched off, and say so.
 */
export function LiveConversationPage() {
  const { t, locale } = useMsgText()
  const tc = useTranslations("common")
  const id = Number(useSearchParams().get("id"))
  const { rooms, failed, reload } = useChatRooms()
  const room = rooms?.find((r) => r.id === id)
  const name = room ? isolate((locale === "ar" ? room.name_ar || room.name_en : room.name_en) ?? "", locale) : ""
  const title = room ? (room.kind === "direct" && room.with ? isolate(locale === "ar" ? room.with.name_ar || room.with.name_en : room.with.name_en, locale) : name) : t("titles.conversation")
  usePageTitle({
    title,
    back: chatHref(),
    crumbs: [
      { label: t("title"), href: "/messages" },
      { label: t("chat.title"), href: chatHref() },
    ],
  })

  if (!room)
    return (
      <MessagesInner tab="chat">
        <div className="rounded-xl border bg-card p-4">
          {rooms === null && !failed ? (
            <ListSkeleton />
          ) : rooms === null ? (
            <LoadFailed onRetry={() => void reload()} />
          ) : (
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
          )}
        </div>
      </MessagesInner>
    )

  const off = tc("availability.notAvailable")
  return (
    <>
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={chatHref()} aria-label={t("actions.back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
      </div>
      <MessagesInner
        tab="chat"
        actions={
          <>
            <Button variant="outline" disabled title={off}>
              <Icon name="volume-slash" size={18} />
              {t("actions.mute")}
            </Button>
            {room.kind !== "direct" && (
              <Button disabled title={off}>
                <Icon name="user-add" size={18} />
                {t("actions.addPeople")}
              </Button>
            )}
            <span className="self-center text-xs text-muted-foreground">{off}</span>
          </>
        }
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
          <section className="min-w-0 rounded-[14px] border bg-card p-4 md:p-6">
            <LiveConversationPane key={room.id} room={room} headClass="hidden md:flex" />
          </section>
          <aside className="flex flex-col gap-2 rounded-[14px] border bg-card p-4">
            <p className="text-sm font-medium text-foreground">{t("chatLive.side")}</p>
            <p className="text-xs text-muted-foreground">{off}</p>
          </aside>
        </div>
      </MessagesInner>
    </>
  )
}
