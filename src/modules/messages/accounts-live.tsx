"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { isTabEnabled } from "@/lib/modules"
import { Icon } from "@/components/ds/icon"
import { SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { ApiError, savePolicies, type ApiMailConnection, type ApiPolicyPatch, type ApiSharedMailbox } from "@/lib/api"
import { ConnCard, capFirst, useForRoles } from "./accounts"
import { useAccessText } from "./access-text"
import { LiveNewSharedDialog, LivePersonalDialog } from "./accounts-live-dialogs"
import { useAccountsData, type AccountsData } from "./accounts-live-data"
import { MessagesFrame } from "./frame"
import { mailboxHref, templatesHref } from "./href"
import { GrantChip, IconTile, MsgCard, Note, SwitchRow } from "./parts"
import { useMsgText } from "./parts"
import type { Provider } from "./types"

/*
 * Messages > Mail accounts on the API (MSG-01), the system's own part. The connection cards show what is stored (status, domain,
 * mailbox count, last sync). Everything that would reach a mail provider (Connect, Sign in and allow, Sync now, the IMAP fields, the
 * mailbox in Microsoft 365) is not built: the control stays on the screen, switched off, with "Third-party service, not connected yet"
 * under it (D49). Manage opens the mailbox access page (MSG-02).
 */

type Dialog = null | { kind: "personal" } | { kind: "newShared" }

/** A switched-off control with its label as visible text, not only a tooltip. */
function Off({ children, label, className }: { children: React.ReactNode; label: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {children}
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

/** "synced 3 min ago", from the real time of the last sync. */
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

/** The tab: header actions (New shared mailbox · Connect, switched off), the cards and the dialogs. */
export function LiveAccountsTab() {
  const t = useTranslations("messages")
  const tc = useTranslations("common")
  const accounts = useAccountsData()
  const [dialog, setDialog] = React.useState<Dialog>(null)
  const close = (o: boolean) => !o && setDialog(null)
  const ready = accounts.data !== null

  const actions = (
    <>
      <Button variant="outline" onClick={() => setDialog({ kind: "newShared" })} disabled={!ready}>
        <Icon name="add" size={18} />
        {t("actions.newShared")}
      </Button>
      <Off label={tc("availability.thirdParty")} className="items-start">
        <Button disabled title={tc("availability.thirdParty")}>
          <Icon name="link-2" size={18} />
          {t("actions.connect")}
        </Button>
      </Off>
    </>
  )

  return (
    <MessagesFrame tab="accounts" actions={actions}>
      {accounts.failed ? <LoadFailed onRetry={accounts.reload} /> : accounts.data === null ? <PageSkeleton /> : <Body accounts={accounts} open={setDialog} />}
      {dialog?.kind === "personal" && accounts.data && <LivePersonalDialog accounts={accounts} onOpenChange={close} />}
      {dialog?.kind === "newShared" && accounts.data && <LiveNewSharedDialog accounts={accounts} onOpenChange={close} />}
    </MessagesFrame>
  )
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("messages")
  return (
    <div className="flex flex-col items-start gap-2">
      <Note tone="destructive" icon="danger">
        <span className="font-medium">{t("accountsLive.loadFailed")}</span> · {t("accountsLive.loadFailedText")}
      </Note>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("actions.tryAgain")}
      </Button>
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="grid gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <SkeletonRow cells={[32, 80]} />
            <SkeletonRow cells={[160]} />
            <SkeletonRow cells={[120]} />
          </div>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-2 rounded-[14px] border bg-card p-4">
          {[0, 1, 2].map((i) => (
            <SkeletonRow key={i} cells={[180, 40, 40, 80]} className="py-2" />
          ))}
        </div>
        <div className="flex flex-col gap-2 rounded-[14px] border bg-card p-4">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonRow key={i} cells={[220]} className="py-2" />
          ))}
        </div>
      </div>
    </div>
  )
}

function Body({ accounts, open }: { accounts: AccountsData; open: (d: Dialog) => void }) {
  return (
    <>
      <Connections accounts={accounts} open={open} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <SharedBoxes accounts={accounts} onNew={() => open({ kind: "newShared" })} />
        <Rules accounts={accounts} />
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ connections */

function Connections({ accounts, open }: { accounts: AccountsData; open: (d: Dialog) => void }) {
  const t = useTranslations("messages")
  const tc = useTranslations("common")
  const { l, b } = useMsgText()
  const { roleList } = useAccessText()
  const ago = useAgo()
  const d = accounts.data!
  const off = tc("availability.thirdParty")

  const orgCard = (c: ApiMailConnection | null, brand: Provider, title: string) =>
    c && c.status === "connected" ? (
      <ConnCard
        key={brand}
        brand={brand}
        title={l(title)}
        status="connected"
        lines={[t("accounts.wholeOrg", { domain: c.domain ?? "" }), t("accounts.mailboxesSynced", { n: c.mailbox_count, ago: ago(c.last_sync_at) })]}
        button={
          <Off label={off}>
            <Button variant="outline" size="sm" className="w-full" disabled title={off}>
              {t("actions.syncNow")}
            </Button>
          </Off>
        }
      />
    ) : (
      <ConnCard
        key={brand}
        brand={brand}
        title={l(title)}
        status={c?.status === "error" ? "error" : "notConnected"}
        lines={brand === "google" ? [t("accounts.googleFor"), t("accounts.adminSignIn")] : [t("accounts.adminSignIn")]}
        button={
          <Off label={off}>
            <Button size="sm" className="w-full" disabled title={off}>
              {t("actions.connect")}
            </Button>
          </Off>
        }
      />
    )

  return (
    <MsgCard title={t("accounts.connections")} sub={t("accounts.connectionsSub")}>
      <div className="grid gap-3 xl:grid-cols-4">
        {orgCard(d.connections.m365, "m365", t("accounts.m365"))}
        {orgCard(d.connections.google, "google", t("accounts.google"))}
        <ConnCard
          brand="people"
          title={t("accounts.personal")}
          status={d.personal.allowed ? "allowed" : "notConnected"}
          lines={[d.personal.allowed && d.personal.roles.length ? capFirst(roleList(d.personal.roles, true)) : t("accounts.personalOff"), t("accounts.personalLinked", { n: d.personal.linked })]}
          button={
            <Button variant="outline" size="sm" className="w-full" onClick={() => open({ kind: "personal" })}>
              {t("actions.rules")}
            </Button>
          }
        />
        <ConnCard
          brand="whatsapp"
          title={t("accounts.smsWa")}
          status={d.sms.status}
          lines={[t("accounts.sender", { name: d.sms.sender_name ? b({ en: d.sms.sender_name, ar: d.sms.sender_name }) : "–" }), t("accounts.approvedTemplates", { n: d.sms.approved_templates })]}
          button={
            isTabEnabled("messages", "templates") ? (
              <Button variant="outline" size="sm" className="w-full" asChild>
                <Link href={templatesHref()}>{t("actions.templates")}</Link>
              </Button>
            ) : null
          }
        />
      </div>
    </MsgCard>
  )
}

/* ------------------------------------------------------------------ shared mailboxes */

function useBoxText() {
  const locale = useLocale()
  const { l } = useMsgText()
  return {
    address: (m: ApiSharedMailbox) => l(m.address),
    purpose: (m: ApiSharedMailbox) => (locale === "ar" ? m.purpose_ar ?? m.name_ar : m.purpose_en ?? m.name_en),
  }
}

function SharedBoxes({ accounts, onNew }: { accounts: AccountsData; onNew: () => void }) {
  const t = useTranslations("messages")
  const text = useBoxText()
  const boxes = accounts.data!.mailboxes
  return (
    <MsgCard
      title={t("accounts.shared")}
      sub={t("accounts.sharedSub")}
      action={
        <Button variant="ghost" onClick={onNew}>
          <Icon name="add" size={18} />
          {t("actions.new")}
        </Button>
      }
    >
      {boxes.length === 0 ? (
        <div className="flex flex-col items-center gap-1 rounded-[10px] border py-10 text-center">
          <p className="text-sm font-medium text-foreground">{t("accountsLive.noMailboxes")}</p>
          <p className="text-xs text-muted-foreground">{t("accountsLive.noMailboxesText")}</p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-[10px] border md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-start font-normal">{t("accounts.colMailbox")}</th>
                  <th className="w-20 px-2 py-3 text-start font-normal">{t("accounts.colPeople")}</th>
                  <th className="w-20 px-2 py-3 text-start font-normal">{t("accounts.colUnread")}</th>
                  <th className="w-44 px-2 py-3 text-start font-normal">{t("accounts.colAccess")}</th>
                  <th className="w-32 px-4 py-3">
                    <span className="sr-only">{t("actions.manage")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {boxes.map((m) => (
                  <tr key={m.id} className="border-t">
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="break-all text-foreground">{text.address(m)}</span>
                        <span className="text-xs text-muted-foreground">{text.purpose(m)}</span>
                      </div>
                    </td>
                    <td className="px-2 py-3 tabular-nums">{m.people}</td>
                    <td className={cn("px-2 py-3 tabular-nums", m.unread >= 10 && "text-warning-soft-foreground")}>{m.unread}</td>
                    <td className="px-2 py-3">
                      <GrantChip grant={m.grant} managed={m.managed} />
                    </td>
                    <td className="px-4 py-3 text-end">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={mailboxHref(String(m.id))}>{t("actions.manage")}</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col md:hidden">
            {boxes.map((m) => (
              <li key={m.id} className="border-b last:border-b-0">
                <Link href={mailboxHref(String(m.id))} className="flex items-center gap-3 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <IconTile icon="direct-inbox" size={36} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium text-foreground">{text.address(m)}</span>
                    <span className="text-xs text-muted-foreground">{t("accounts.peopleLine", { purpose: text.purpose(m), n: m.people })}</span>
                  </span>
                  <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </MsgCard>
  )
}

/* ------------------------------------------------------------------ rules */

type RuleKey = "encrypt_outside" | "block_personal_forward" | "chat_care_team_only" | "log_shared_opens" | "allow_personal" | "keep_years"
const RULES: RuleKey[] = ["encrypt_outside", "block_personal_forward", "chat_care_team_only", "log_shared_opens", "allow_personal", "keep_years"]
const LABEL = {
  encrypt_outside: "encryptOutside",
  block_personal_forward: "blockPersonalForward",
  chat_care_team_only: "chatCareTeamOnly",
  log_shared_opens: "logSharedOpens",
  allow_personal: "allowPersonal",
} as const

function Rules({ accounts }: { accounts: AccountsData }) {
  const t = useTranslations("messages")
  const { roleList } = useAccessText()
  const p = accounts.data!.policies
  const forRoles = useForRoles(roleList(p.personal_roles, true))
  const [busy, setBusy] = React.useState<RuleKey | null>(null)
  const lab = (k: RuleKey) => (k === "keep_years" ? t("accounts.rule.keep", { n: p.keep_years }) : t(`accounts.rule.${LABEL[k]}`))

  const toggle = async (k: Exclude<RuleKey, "keep_years">, on: boolean) => {
    const before = p
    setBusy(k)
    // The switch moves at once; a failed save puts it back.
    accounts.setPolicies({ ...p, [k]: on })
    try {
      const res = await savePolicies({ [k]: on } satisfies ApiPolicyPatch)
      accounts.setPolicies(res.data)
      toast.success(t("toasts.ruleSaved"), { description: on ? t("toasts.ruleOn", { rule: lab(k) }) : t("toasts.ruleOff", { rule: lab(k) }) })
    } catch (e) {
      accounts.setPolicies(before)
      if (e instanceof ApiError && e.status === 401) return
      toast.error(t("accountsLive.ruleFailed"), { description: t("toasts.failedText"), retry: () => void toggle(k, on) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <MsgCard title={t("accounts.rules")} sub={t("accounts.rulesSub")}>
      <div className="flex flex-col gap-4">
        {RULES.map((k) => (
          <SwitchRow
            key={k}
            label={lab(k)}
            hint={k === "allow_personal" ? (p.personal_roles.length ? t("accounts.rule.allowPersonalHint", { roles: forRoles }) : undefined) : k === "keep_years" ? t("accounts.rule.keepLocked") : undefined}
            checked={k === "keep_years" ? p.keep_years > 0 : p[k]}
            // Retention is the medical records rule: set by law, so it can't be switched off here.
            disabled={k === "keep_years" || busy !== null}
            onChange={(v) => k !== "keep_years" && void toggle(k, v)}
          />
        ))}
      </div>
      <Note icon="shield-tick">{t("accounts.stored")}</Note>
    </MsgCard>
  )
}
