"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { ApiError, exportMailboxLog, type ApiAccessChange, type ApiMailboxAccess, type ApiMailboxPerson } from "@/lib/api"
import { MessagesInner, NoAccess } from "./frame"
import { accountsHref } from "./href"
import { LiveEditAccessDialog, firstName } from "./mailbox-access-dialog"
import { mailboxIdFrom, useMailboxAccess } from "./mailbox-access-data"
import { AccessBadge, KvRows, MsgCard, Note, PersonAvatar, useMsgText } from "./parts"

const PROVIDER = { m365: "Microsoft 365", google: "Google Workspace", imap: "IMAP" } as const

type Bilingual = { name_en: string; name_ar: string }

/** Initials of a name: the first letter of its first two words. */
const initialsOf = (name: string) =>
  name
    .replace(/^(Dr\.|Nurse|د\.|الممرضة)\s+/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase()

/** Words for the people table, the mailbox card and the access changes. */
function useBoxText(page: ApiMailboxAccess | null) {
  const t = useTranslations("messages")
  const locale = useLocale()
  const dates = useDates()
  const { l } = useMsgText()
  const name = (p: Bilingual) => (locale === "ar" ? p.name_ar : p.name_en)
  const me = page?.me.id
  return {
    t,
    l,
    name,
    title: (p: { title_en: string | null; title_ar: string | null }) => (locale === "ar" ? p.title_ar : p.title_en),
    until: (iso: string) => dates.dayMonth(new Date(`${iso}T12:00`)),
    day: (iso: string) => dates.dayMonth(new Date(iso)),
    /** How a person got access: "Role · cardiology doctors", "Branch · Malqa", "Added by IT", "Added by you". */
    how: (p: ApiMailboxPerson) => {
      if (p.via.kind === "role") {
        const rule = page?.rules.find((r) => r.id === p.via.rule_id)
        const who = rule ? (locale === "ar" ? rule.role_ar : rule.role_en) : ""
        return t("mailbox.byRole", { who: who.charAt(0).toLowerCase() + who.slice(1) })
      }
      if (p.via.kind === "branch") return t("mailbox.byBranch", { branch: page?.mailbox.branch ? name(page.mailbox.branch) : "" })
      if (!p.via.by) return t("mailbox.byIt")
      if (p.via.by.id === me) return t("mailbox.byYou")
      return t("mailbox.byOther", { name: firstName(name(p.via.by)) })
    },
    /** One line of the access changes ("You gave Sara read only until 12 Jan"). */
    line: (e: ApiAccessChange) => {
      const you = e.actor?.id === me
      const actor = e.actor ? firstName(name(e.actor)) : ""
      const who = e.subject ? firstName(name(e.subject)) : ""
      if (e.kind === "exported") return you ? t("mailbox.line.exportedYou") : t("mailbox.line.exportedBy", { actor })
      if (e.kind === "removed") return you ? t("mailbox.line.removedYou", { name: who }) : t("mailbox.line.removedBy", { actor, name: who })
      const level = e.level ? t(`level.${e.level}`) : ""
      if (e.until) {
        const date = dates.dayMonth(new Date(`${e.until}T12:00`))
        return you ? t("mailbox.line.gaveYouUntil", { name: who, level, date }) : t("mailbox.line.gaveByUntil", { actor, name: who, level, date })
      }
      return you ? t("mailbox.line.gaveYou", { name: who, level }) : t("mailbox.line.gaveBy", { actor, name: who, level })
    },
  }
}

/**
 * Mailbox access (inner page of Mail accounts, `/messages/accounts/mailbox?id=12`) on the API (MSG-02): header Back · "Messages / Mail
 * accounts" over the address; Sync now · Add people. People with access (person · access badge · how they got it · until · Edit), the
 * role rules box and the legend; side: Mailbox (address, provider, synced, signature, kept for · Sync now) and Access changes (Export
 * log, only with the logs permission). Mobile: Back · "Mailbox access" · more (sync, add people, export log); people as a list.
 * Sync now waits for the mail provider: it stays on the screen, switched off, with "Third-party service, not connected yet" (D49).
 */
export function MailboxPage() {
  const t = useTranslations("messages")
  const tc = useTranslations("common")
  const id = mailboxIdFrom(useSearchParams().get("id"))
  const access = useMailboxAccess(id)
  const page = access.data
  const [edit, setEdit] = React.useState<null | { person?: ApiMailboxPerson }>(null)
  const [exporting, setExporting] = React.useState(false)
  const text = useBoxText(page)

  usePageTitle({
    title: page ? text.l(page.mailbox.address) : access.state === "notFound" ? t("mailbox.notFound") : t("titles.mailbox"),
    back: accountsHref(),
    crumbs: [
      { label: t("title"), href: "/messages" },
      { label: t("titles.accounts"), href: accountsHref() },
    ],
  })

  if (access.state === "notFound")
    return (
      <MessagesInner tab="accounts">
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="direct-inbox"
            title={t("mailbox.notFound")}
            description={t("mailbox.notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href={accountsHref()}>{t("mailbox.backToAccounts")}</Link>
              </Button>
            }
          />
        </div>
      </MessagesInner>
    )

  if (access.state === "forbidden")
    return (
      <MessagesInner tab="accounts">
        <NoAccess />
      </MessagesInner>
    )

  if (!page)
    return (
      <MessagesInner tab="accounts">{access.state === "failed" ? <LoadFailed onRetry={access.retry} /> : <PageSkeleton />}</MessagesInner>
    )

  const off = tc("availability.thirdParty")
  const canExport = page.me.can_export_log

  const exportLog = async () => {
    if (exporting) return
    setExporting(true)
    try {
      saveBlob(await exportMailboxLog(page.mailbox.id), `${page.mailbox.address}-access-log.csv`)
      toast.info(t("toasts.logExported"), { description: t("toasts.logExportedText") })
      access.refresh()
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) toast.error(t("mailbox.exportFailed"), { description: t("toasts.failedText"), retry: () => void exportLog() })
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <MobileBar page={page} canExport={canExport} onAdd={() => setEdit({})} onExport={() => void exportLog()} />
      <MessagesInner
        tab="accounts"
        actions={
          <>
            <SyncOff label={off} />
            <Button onClick={() => setEdit({})}>
              <Icon name="user-add" size={18} />
              {t("actions.addPeople")}
            </Button>
          </>
        }
      >
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          <Members page={page} onEdit={(p) => setEdit({ person: p })} onAdd={() => setEdit({})} />
          <div className="flex flex-col gap-4 xl:gap-6">
            <MailboxCard page={page} />
            <Changes page={page} canExport={canExport} exporting={exporting} onExport={() => void exportLog()} />
          </div>
        </div>
      </MessagesInner>
      {edit && <LiveEditAccessDialog page={page} person={edit.person} onSaved={access.refresh} onOpenChange={(o) => !o && setEdit(null)} />}
    </>
  )
}

/** Sync now, switched off: the provider is not connected, so nothing is started and no result is shown. */
function SyncOff({ label, full }: { label: string; full?: boolean }) {
  const t = useTranslations("messages")
  return (
    <div className={cn("flex flex-col gap-1", full && "w-full")}>
      <Button variant="outline" className={full ? "w-full" : undefined} disabled title={label}>
        <Icon name="refresh" size={18} />
        {t("actions.syncNow")}
      </Button>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("messages")
  return (
    <div className="flex flex-col items-start gap-2">
      <Note tone="destructive" icon="danger">
        <span className="font-medium">{t("mailbox.loadFailed")}</span> · {t("accountsLive.loadFailedText")}
      </Note>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("actions.tryAgain")}
      </Button>
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start" aria-busy="true">
      <div className="flex flex-col gap-2 rounded-[14px] border bg-card p-4">
        {[0, 1, 2, 3, 4].map((i) => (
          <SkeletonRow key={i} cells={[180, 60, 120, 40]} className="py-2" />
        ))}
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 rounded-[14px] border bg-card p-4">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonRow key={i} cells={[220]} className="py-2" />
          ))}
        </div>
        <div className="flex flex-col gap-2 rounded-[14px] border bg-card p-4">
          {[0, 1, 2].map((i) => (
            <SkeletonRow key={i} cells={[220]} className="py-2" />
          ))}
        </div>
      </div>
    </div>
  )
}

function MobileBar({ page, canExport, onAdd, onExport }: { page: ApiMailboxAccess; canExport: boolean; onAdd: () => void; onExport: () => void }) {
  const t = useTranslations("messages")
  const tc = useTranslations("common")
  const { l } = useMsgText()
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={accountsHref()} aria-label={t("actions.back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("titles.mailbox")}</h1>
      <ActionMenu
        title={l(page.mailbox.address)}
        trigger={
          <Button variant="ghost" size="icon" aria-label={t("actions.more")}>
            <Icon name="more" size={20} />
          </Button>
        }
        groups={[
          [
            { key: "sync", icon: "refresh", label: `${t("actions.syncNow")} · ${tc("availability.thirdParty")}`, disabled: true, onSelect: () => undefined },
            { key: "add", icon: "user-add", label: t("actions.addPeople"), onSelect: onAdd },
            ...(canExport ? [{ key: "export", icon: "export" as const, label: t("actions.exportLog"), onSelect: onExport }] : []),
          ],
        ]}
      />
    </div>
  )
}

/** Widget / Msg Members: people with access, role rules, the level legend. */
function Members({ page, onEdit, onAdd }: { page: ApiMailboxAccess; onEdit: (p: ApiMailboxPerson) => void; onAdd: () => void }) {
  const text = useBoxText(page)
  const { t, name, title, how, until, l } = text
  const locale = useLocale()
  const rows = page.people
  const short = locale === "ar" ? page.mailbox.name_ar : page.mailbox.short
  return (
    <MsgCard
      title={t("mailbox.people")}
      sub={t("mailbox.peopleSub", { address: l(page.mailbox.address), n: page.people_total })}
      action={
        <Button variant="outline" onClick={onAdd}>
          <Icon name="user-add" size={18} />
          {t("actions.addPeople")}
        </Button>
      }
    >
      <div className="hidden overflow-hidden rounded-[10px] border md:block">
        <table className="w-full text-sm">
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 text-start font-normal">{t("mailbox.colPerson")}</th>
              <th className="w-28 px-2 py-3 text-start font-normal">{t("mailbox.colAccess")}</th>
              <th className="w-44 px-2 py-3 text-start font-normal">{t("mailbox.colHow")}</th>
              <th className="w-20 px-2 py-3 text-start font-normal">{t("mailbox.colUntil")}</th>
              <th className="w-20 px-4 py-3">
                <span className="sr-only">{t("actions.edit")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.user.id} className="border-t">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <PersonAvatar initials={initialsOf(name(m.user))} />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-foreground">{name(m.user)}</span>
                      <span className="text-xs text-muted-foreground">{title(m.user)}</span>
                    </span>
                  </div>
                </td>
                <td className="px-2 py-3">
                  <AccessBadge level={m.level} />
                </td>
                <td className="px-2 py-3 text-muted-foreground">{how(m)}</td>
                <td className={cn("px-2 py-3", m.until ? "text-warning-soft-foreground" : "text-muted-foreground")}>{m.until ? until(m.until) : "—"}</td>
                <td className="px-4 py-3 text-end">
                  <Button variant="outline" size="sm" onClick={() => onEdit(m)}>
                    {t("actions.edit")}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col md:hidden">
        {rows.map((m) => (
          <li key={m.user.id} className="border-b last:border-b-0">
            <button type="button" onClick={() => onEdit(m)} className="flex w-full items-center gap-3 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <PersonAvatar initials={initialsOf(name(m.user))} className="self-start" />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="text-sm font-medium text-foreground">{name(m.user)}</span>
                <span className="text-xs text-muted-foreground">
                  {how(m)}
                  {m.until && <span className="text-warning-soft-foreground"> · {until(m.until)}</span>}
                </span>
                <AccessBadge level={m.level} />
              </span>
              <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground rtl:-scale-x-100" />
            </button>
          </li>
        ))}
      </ul>
      {page.people_total > rows.length && <p className="text-xs text-muted-foreground">{t("mailbox.shownOf", { shown: rows.length, total: page.people_total })}</p>}
      <div className="flex flex-col gap-2 rounded-[10px] bg-muted p-3.5">
        <p className="text-xs font-medium text-foreground">{page.rules.length ? t("mailbox.roleRules") : t("mailbox.noRules")}</p>
        {page.rules.map((r) => {
          const who = locale === "ar" ? r.role_ar : r.role_en
          return (
            <p key={r.id} className="text-xs text-muted-foreground">
              {r.limit ? t("mailbox.ruleLimit", { who, level: t(`access.${r.level}`), limit: r.limit }) : t("mailbox.ruleLine", { who, level: t(`access.${r.level}`) })}
            </p>
          )
        })}
      </div>
      <Note>{t("mailbox.legend", { short: l(short) })}</Note>
    </MsgCard>
  )
}

/** The time of the last sync as it is stored; nothing is invented when the provider was never reached. */
function useAgo() {
  const t = useTranslations("messages")
  return (iso: string | null) => {
    if (!iso) return t("accountsLive.neverSynced")
    const minutes = Math.max(0, Math.round((new Date().getTime() - new Date(iso).getTime()) / 60000))
    if (minutes < 1) return t("accounts.justNow")
    if (minutes < 60) return t("accounts.minAgo", { n: minutes })
    if (minutes < 1440) return t("accountsLive.hoursAgo", { n: Math.floor(minutes / 60) })
    return t("accountsLive.daysAgo", { n: Math.floor(minutes / 1440) })
  }
}

/** Widget / Msg Mailbox Side · Mailbox: address, provider, synced (green), signature, kept for; Sync now (switched off). */
function MailboxCard({ page }: { page: ApiMailboxAccess }) {
  const t = useTranslations("messages")
  const tc = useTranslations("common")
  const { l } = useMsgText()
  const ago = useAgo()
  const box = page.mailbox
  const signature = box.signature === "branch" ? t("newShared.branchSignature") : box.signature === "cardiology" ? t("accountsLive.cardiologySignature") : t("mailbox.noSignature")
  return (
    <MsgCard title={t("mailbox.card")}>
      <KvRows
        rows={[
          [t("mailbox.address"), l(box.address)],
          [t("mailbox.provider"), t("mailbox.providerShared", { provider: PROVIDER[box.provider] })],
          [t("mailbox.synced"), ago(box.last_sync_at), box.last_sync_at ? "success" : undefined],
          [t("mailbox.signature"), signature],
          [t("mailbox.keptFor"), t("mailbox.years", { n: box.keep_years })],
        ]}
      />
      <SyncOff label={tc("availability.thirdParty")} full />
    </MsgCard>
  )
}

/** Widget / Msg Mailbox Side · Access changes: date + what changed (kept for the retention period); Export log. */
function Changes({ page, canExport, exporting, onExport }: { page: ApiMailboxAccess; canExport: boolean; exporting: boolean; onExport: () => void }) {
  const text = useBoxText(page)
  const { t, line, day } = text
  return (
    <MsgCard title={t("mailbox.changes")} sub={t("mailbox.changesSub", { n: page.mailbox.keep_years })}>
      {page.changes.length ? (
        <ul className="flex flex-col gap-3">
          {page.changes.map((e) => (
            <li key={e.id} className="flex items-start gap-2.5 text-xs">
              <span className="w-[72px] shrink-0 font-medium text-muted-foreground">{day(e.at)}</span>
              <span className="min-w-0 flex-1 text-foreground">{line(e)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">{t("mailbox.noChanges")}</p>
      )}
      {canExport && (
        <Button variant="outline" className="w-full" onClick={onExport} disabled={exporting}>
          <Icon name="export" size={18} />
          {t("actions.exportLog")}
        </Button>
      )}
    </MsgCard>
  )
}
