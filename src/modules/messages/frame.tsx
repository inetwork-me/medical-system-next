"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { EmptyState } from "@/components/ds/states"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { holdsPermission } from "@/lib/permissions"
import { useChatRooms } from "./chat-live-store"
import { useInboxCounts } from "./inbox-live-store"
import { usePatientMsgCounts } from "./patient-live-store"
import { MSG_TABS, msgTabs, type MsgTab } from "./roles"
import { useMsgCounts, useMsgRole } from "./store"

/** Tab counts (design): Inbox · unread across your mailboxes, Chat · unread posts, Patient messages · replies. */
export function useTabCounts() {
  const c = useMsgCounts()
  // On the API the Chat badge is the server count of unread posts (the room list polls while the frame is open).
  const live = useAuthMode() === "api"
  const liveUnread = useChatRooms(live && holdsPermission("messages.chat.read")).unread
  // So are the Inbox badge (read once a minute) and the Patient messages badge, the replies (read twice a minute).
  const mail = useInboxCounts(live && holdsPermission("messages.mail.read")).counts
  const patients = usePatientMsgCounts(live && holdsPermission("messages.patient.read")).counts
  if (live) return { inbox: mail?.unread || undefined, chat: liveUnread || undefined, patients: patients?.replies || undefined }
  return { inbox: c.inbox.unread || undefined, chat: c.chat || undefined, patients: c.patients.replies || undefined }
}

/**
 * Messages frame (every module tab): tabs Inbox 7 · Chat · Patient messages 3 · Partners · Templates · Mail accounts with the
 * tab's actions at the end of the row (md–lg: under the tabs). Mobile: the tabs (scrolling, no counts), then the actions as
 * equal full-width buttons. Tabs the role can't open are hidden and show "no access" on their deep links.
 */
export function MessagesFrame({ tab, actions, children }: { tab: MsgTab; actions?: React.ReactNode; children?: React.ReactNode }) {
  const allowed = useAllowedTabs()
  const ok = allowed.includes(tab)
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="messages" only={allowed} counts={useTabCounts()} />} actions={ok ? actions : undefined} />
      {ok ? children : <NoAccess />}
    </PageContainer>
  )
}

/**
 * The tabs this user may open. On the API the Mail accounts tab follows the named permission `messages.account.manage` (the admin job)
 * and the Inbox tab follows `messages.mail.read`, the Templates tab `messages.template.read`, the Patient messages tab `messages.patient.read`,
 * the Partners tab `messages.partner.read`;
 * the demo role of the sample data decides it otherwise.
 */
function useAllowedTabs() {
  const tabs = msgTabs(useMsgRole())
  const live = useAuthMode() === "api"
  if (!live) return tabs
  // Patient messages and Partners follow the permission alone: the job names of the sample data are not the roles of a hospital.
  return MSG_TABS.filter((x) => (x === "patients" ? holdsPermission("messages.patient.read") : x === "partners" ? holdsPermission("messages.partner.read") : !tabs.includes(x) ? false : x === "accounts" ? holdsPermission("messages.account.manage") : x === "inbox" ? holdsPermission("messages.mail.read") : x === "templates" ? holdsPermission("messages.template.read") : true))
}

/** Inner page frame (Message, New message, Conversation …): no tabs; the role check still applies. */
export function MessagesInner({ tab, actions, children }: { tab: MsgTab; actions?: React.ReactNode; children?: React.ReactNode }) {
  const byRole = msgTabs(useMsgRole()).includes(tab)
  const live = useAuthMode() === "api"
  const ok = live && tab === "patients" ? holdsPermission("messages.patient.read") : byRole
  return (
    <PageContainer>
      {ok && actions && <PageHeader actions={actions} />}
      {ok ? children : <NoAccess />}
    </PageContainer>
  )
}

export function NoAccess() {
  const t = useTranslations("messages.frame")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState icon="lock" title={t("noAccess")} description={t("noAccessText")} className="py-16" />
    </div>
  )
}

/** Placeholder body for the screens that land in a later build step. */
export function BuildingCard({ step }: { step: number }) {
  const t = useTranslations("messages.frame")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState icon="message" title={t("building")} description={t("buildingText", { n: step })} className="py-16" />
    </div>
  )
}
