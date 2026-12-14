"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { PERM_ACTIONS, type Access, type PermAction, type Scope } from "@/lib/permissions"
import { Link } from "@/i18n/navigation"
import type { ActionItem } from "@/components/ds/action-menu"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { canEditSection, accessFor } from "./access"
import { SET_BRANCHES } from "./data"
import { NoAccess, SettingsFrame } from "./frame"
import { ActionChip, IconChip, KvRows, SetCard, useSmsOff, useUserText } from "./parts"
import { DeactivateDialog, ResetTwoStepDialog } from "./people-dialogs"
import { ROW_MODULES, SETTINGS_PERMS } from "./roles-data"
import { nowStamp, useRoleAccess } from "./store"
import { inviteDaysLeft } from "./users"
import { pageToday, useUserPage, type UserPageSource } from "./user-source"
import type { Activity as ActivityRow, Device, SetUser } from "./users-data"

/** Devices for people the seed doesn't list them for: their work PC at their first branch (active accounts only). */
function devicesOf(u: SetUser): Device[] {
  if (u.devices) return u.devices
  if (u.status !== "active" || !u.lastActive) return []
  const br = (u.branches === "all" ? undefined : SET_BRANCHES.find((b) => b.key === (u.branches as string[])[0])) ?? SET_BRANCHES[0]
  return [{ id: "w1", kind: "pc", name: { en: `Work PC · ${br.name.en}`, ar: `جهاز العمل · ${br.name.ar}` }, browser: { en: "Chrome", ar: "كروم" }, ip: "10.20.6.31", at: u.lastActive }]
}

const BROWSERS = ["chrome", "edge", "firefox", "safari", "opera", "other"] as const
const SYSTEMS = ["windows", "mac", "linux", "android", "ios", "ipad", "other"] as const

const DEVICE_ICON: Record<Device["kind"], IconName> = { pc: "monitor", phone: "mobile", tablet: "mobile" }

/** Whole days left on an invite, from the end date the API sends (0 = expired). */
function liveDaysLeft(u: SetUser): number {
  if (!u.inviteExpiresAt) return 0
  return Math.max(0, Math.ceil((Date.parse(u.inviteExpiresAt) - Date.now()) / 86_400_000))
}

/**
 * Settings · User (Users ›): header card (avatar, name, role · branch · since, email; Active, 2-step, Nafath chips), Role and
 * branches (Change role → Roles), What she can do (allowed actions per module, amber = own branch), Signed in on (Sign out),
 * Recent activity. Header: Reset 2-step, Deactivate (Resend for an invite, Turn back on for a deactivated account).
 */
export function UserPage() {
  const id = useSearchParams().get("id") ?? ""
  const source = useUserPage(id)
  const x = useUserText()
  const { t } = x
  const tc = useTranslations("common.actions")

  if (source.state === "loading") {
    return (
      <SettingsFrame section="users" inner="user" title={t("pageTitles.user")}>
        <div className="flex flex-col gap-4" aria-busy>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </SettingsFrame>
    )
  }
  if (source.state === "forbidden") {
    return (
      <SettingsFrame section="users" inner="user">
        <NoAccess />
      </SettingsFrame>
    )
  }
  if (source.state === "error") {
    return (
      <SettingsFrame section="users" inner="user">
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="warning-2"
            title={t("user.loadError")}
            className="py-16"
            actions={
              <Button variant="outline" onClick={source.reload}>
                {tc("tryAgain")}
              </Button>
            }
          />
        </div>
      </SettingsFrame>
    )
  }
  if (source.state === "notfound" || !source.user) {
    return (
      <SettingsFrame section="users" inner="user">
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="profile-2user"
            title={t("user.notFound")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href="/settings/users">{t("sections.users")}</Link>
              </Button>
            }
          />
        </div>
      </SettingsFrame>
    )
  }
  return <UserBody user={source.user} source={source} />
}

function UserBody({ user, source }: { user: SetUser; source: UserPageSource }) {
  const x = useUserText()
  const { t, b, l, dates } = x
  const g = x.g(user)
  // Your own page has no Reset 2-step or Deactivate: you cannot lock yourself out from here.
  const edit = canEditSection("users") && !source.isMe
  const [dialog, setDialog] = React.useState<null | "reset" | "deactivate">(null)
  const [busy, setBusy] = React.useState(false)
  const roleHref = `/settings/roles?role=${user.roles[0]}`
  /** A permission given directly, by its readable name (module and action from the role matrix); an unknown name stays as stored. */
  const extraName = (e: { en: string; ar: string }) => {
    const raw = b(e)
    const p = e.en.split(".")
    const mod = ROW_MODULES.find((m) => m === p[0])
    const act = PERM_ACTIONS.find((a) => a === p[1])
    if (mod && act && (p.length === 2 || (p.length === 3 && p[2] === "own"))) return `${t(`modules.${mod}`)} · ${t(`actionsMatrix.${act}`)}${p[2] === "own" ? t("user.extraOwn") : ""}`
    const sec = SETTINGS_PERMS.find((s) => s === p[1])
    if (p[0] === "settings" && sec && p.length === 3 && (p[2] === "view" || p[2] === "edit")) return t("user.extraSetting", { section: t(`sections.${sec}`), view: p[2] === "view" ? "yes" : "no" })
    return raw
  }
  const smsOff = useSmsOff()
  const daysLeft = source.live ? liveDaysLeft(user) : inviteDaysLeft(user)

  const resend = async () => {
    if (busy) return
    setBusy(true)
    const ok = await source.resend()
    setBusy(false)
    if (!ok) {
      toast.error(t("user.errResend"), { retry: () => void resend() })
      return
    }
    toast.success(t("toasts.inviteSent"), { description: `${t("toasts.inviteSentText")} · ${smsOff}` })
  }
  const turnOn = async () => {
    if (busy) return
    setBusy(true)
    const ok = await source.reactivate()
    setBusy(false)
    if (!ok) {
      toast.error(t("user.errReactivate"), { retry: () => void turnOn() })
      return
    }
    toast.success(t("toasts.reactivated", { name: x.first(user), g }), { description: t("toasts.reactivatedText", { g }) })
  }

  const actions =
    !edit ? undefined : user.status === "active" ? (
      <>
        <Button variant="outline" onClick={() => setDialog("reset")}>
          <Icon name="shield-tick" size={20} />
          {t("user.reset")}
        </Button>
        <Button variant="outline" onClick={() => setDialog("deactivate")}>
          <Icon name="trash" size={20} />
          {t("user.deactivate")}
        </Button>
      </>
    ) : user.status === "invited" ? (
      <>
        <Button variant="outline" onClick={() => void resend()} disabled={busy}>
          <Icon name="send-2" size={20} />
          {t("user.resend")}
        </Button>
        <Button variant="outline" onClick={() => setDialog("deactivate")}>
          <Icon name="trash" size={20} />
          {t("user.cancelInvite")}
        </Button>
      </>
    ) : (
      <Button variant="outline" onClick={() => void turnOn()} disabled={busy}>
        <Icon name="refresh" size={20} />
        {t("user.turnOn")}
      </Button>
    )

  // Mobile ⋯ (Overlay · User actions): Reset 2-step, Change role, Deactivate.
  const menu: ActionItem[] = [
    edit && user.status === "active" && { key: "reset", icon: "shield-tick", label: t("user.reset"), onSelect: () => setDialog("reset") },
    { key: "role", icon: "security-user", label: t("user.changeRole"), href: roleHref },
    edit && user.status !== "deactivated" && { key: "off", icon: "trash", label: t("user.deactivate"), onSelect: () => setDialog("deactivate"), destructive: true },
  ].filter(Boolean) as ActionItem[]

  // "since" is the start date; people with none (or a start date not on file) have the part left out.
  const sinceLine = [x.roleLine(user), user.branches === "all" ? t("users.allBranches") : t("user.branchLine", { name: x.branchNames(user) }), user.since ? t("user.since", { date: l(dates.monthYear(user.since)) }) : ""].filter(Boolean).join(" · ")

  return (
    <SettingsFrame section="users" inner="user" title={b(user.name)} actions={actions} menu={menu}>
      {/* Header card */}
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:flex-row md:items-center md:p-6">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-medium text-primary">{user.initials}</span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="text-xl font-semibold text-foreground">{b(user.name)}</h2>
            <p className="text-xs text-muted-foreground">{sinceLine}</p>
            <p className="truncate text-xs text-muted-foreground">{l(user.email)}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 md:justify-end">
          {user.status === "active" && (
            <IconChip tone="success" icon="tick-circle">
              {t("user.active")}
            </IconChip>
          )}
          {user.status === "invited" && <IconChip tone="info" icon="sms">{t("user.invitedLeft", { n: daysLeft })}</IconChip>}
          {user.status === "deactivated" && <IconChip tone="neutral" icon="lock">{t("user.deactivatedOn", { date: l(dates.dayMonth(user.deactivatedAt ?? "")) })}</IconChip>}
          {user.status === "active" &&
            (user.twoStep ? (
              <IconChip tone="info" icon="shield-tick">
                {t("user.twoStepOn")}
              </IconChip>
            ) : (
              <IconChip tone="warning" icon="warning-2">
                {t("user.twoStepOff")}
              </IconChip>
            ))}
          {user.nafath && (
            <IconChip tone="neutral" icon="finger-scan">
              {t("user.nafath")}
            </IconChip>
          )}
        </div>
      </section>

      <SetCard
        title={t("user.roleTitle")}
        end={
          <Button variant="outline" size="sm" asChild>
            <Link href={roleHref}>{t("user.changeRole")}</Link>
          </Button>
        }
      >
        <KvRows
          rows={[
            [t("user.role"), (user.roleNames ? user.roleNames.map((y) => b(y)) : user.roles.map(x.roleName)).join(" + ")],
            ...(user.extra?.length ? [[t("user.extra"), user.extra.map(extraName).join(", ")] as [string, string]] : []),
            [t("user.branches"), x.branchNames(user)],
            [t("user.clinics"), user.clinics ? b(user.clinics) : t("user.noClinic")],
          ]}
        />
      </SetCard>

      <CanDo user={user} access={source.access} />
      {user.status !== "invited" && <Devices user={user} source={source} />}
      <Activity user={user} source={source} />

      {dialog === "reset" && <ResetTwoStepDialog user={user} source={source} onOpenChange={(o) => !o && setDialog(null)} />}
      {dialog === "deactivate" && <DeactivateDialog user={user} source={source} onOpenChange={(o) => !o && setDialog(null)} />}
    </SettingsFrame>
  )
}

/** What she can do: per module, the allowed actions as chips (amber = own branch only), from her roles as saved. */
function CanDo({ user, access }: { user: SetUser; access?: Access }) {
  const x = useUserText()
  const { t } = x
  const matrices = useRoleAccess()
  // On the real session the API worked the access out from the saved roles; the sample build works it out here.
  const a = access ?? accessFor(user.roles, matrices)
  const rows = ROW_MODULES.map((m) => ({ m, acts: PERM_ACTIONS.filter((act) => a.modules[m]?.[act]).map((act) => [act, a.modules[m]![act]!] as [PermAction, Scope]) })).filter((r) => r.acts.length)
  const settings = SETTINGS_PERMS.filter((s) => a.settings[s])
  const roleNames = (user.roleNames ? user.roleNames.map((y) => x.b(y)) : user.roles.map(x.roleName)).join(" + ")
  return (
    <SetCard title={t("user.canDo", { g: x.g(user) })} sub={t("user.canDoSub", { role: roleNames, n: user.roles.length })}>
      <div className="flex flex-col divide-y">
        {rows.map(({ m, acts }) => (
          <div key={m} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:gap-4">
            <span className="text-sm text-foreground md:w-40 md:shrink-0">{t(`modules.${m}`)}</span>
            <span className="flex flex-wrap gap-1.5">
              {acts.map(([act, scope]) => (
                <ActionChip key={act} scope={scope}>
                  {t(`actionsMatrix.${act}`)}
                </ActionChip>
              ))}
            </span>
          </div>
        ))}
        {settings.length > 0 && (
          <div className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:gap-4">
            <span className="text-sm text-foreground md:w-40 md:shrink-0">{t("modules.settings")}</span>
            <span className="flex flex-wrap gap-1.5">
              {settings.map((s) => (
                <ActionChip key={s} scope="all">
                  {t(`sections.${s}`)}
                  {a.settings[s] === "view" ? ` · ${t("roles.viewOnly")}` : ""}
                </ActionChip>
              ))}
            </span>
          </div>
        )}
        {rows.length === 0 && settings.length === 0 && <p className="py-3 text-sm text-muted-foreground">{t("user.nothing")}</p>}
      </div>
    </SetCard>
  )
}

/** Signed in on: devices with Sign out (→ `session-ended`, logged). */
function Devices({ user, source }: { user: SetUser; source: UserPageSource }) {
  const x = useUserText()
  const { t, b, l } = x
  const list = source.live ? (user.devices ?? []) : devicesOf(user)
  const edit = canEditSection("users")
  const [busy, setBusy] = React.useState<string | null>(null)

  /** "Chrome on Windows" from the keys the API sends; the sample devices carry their own names. */
  const nameOf = (d: Device) => {
    if (!d.os && !d.browserKey) return b(d.name)
    if ((d.os ?? "other") === "other" && (d.browserKey ?? "other") === "other") return t("user.deviceUnknown")
    const browser = (BROWSERS.find((k) => k === d.browserKey) ?? "other") as (typeof BROWSERS)[number]
    const os = (SYSTEMS.find((k) => k === d.os) ?? "other") as (typeof SYSTEMS)[number]
    return t("user.device", { browser: t(`user.browser.${browser}`), os: t(`user.os.${os}`) })
  }

  const signOut = async (d: Device) => {
    if (busy) return
    setBusy(d.id)
    const res = await source.signOut(d)
    setBusy(null)
    if (!res.ok) {
      toast.error(t("user.errSignOut"), { retry: () => void signOut(d) })
      return
    }
    // The session making the request ended: the page is already on its way to sign-in.
    if (res.current) return
    toast.info(t("toasts.sessionEnded"), { description: t("toasts.sessionEndedText") })
  }
  return (
    <SetCard title={t("user.signedIn")}>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("user.noDevices")}</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {list.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
                <Icon name={DEVICE_ICON[d.kind]} size={20} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-foreground">{nameOf(d)}</span>
                <span className="text-xs text-muted-foreground">{[!d.os && d.browser ? b(d.browser) : "", d.at ? x.agoInline(d.at) : "", d.ip ? l(d.ip) : d.place ? b(d.place) : ""].filter(Boolean).join(" · ")}</span>
              </span>
              {edit && (
                <Button variant="outline" size="sm" onClick={() => void signOut(d)} disabled={busy === d.id}>
                  {t("user.signOut")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </SetCard>
  )
}

const KIND_TEXT: Record<string, "signedIn" | "signedOut" | "passwordReset"> = { "auth.signed_in": "signedIn", "auth.signed_out": "signedOut", "auth.password_reset": "passwordReset" }

/** Recent activity: time (today) or date, and what happened. */
function Activity({ user, source }: { user: SetUser; source: UserPageSource }) {
  const x = useUserText()
  const { t, b, l, dates } = x
  const today = pageToday(source.live)
  const list: ActivityRow[] =
    user.activity ??
    (user.status === "invited"
      ? [{ at: user.invitedAt ?? nowStamp(), what: { en: "Invite sent by SMS and email", ar: "انرسلت الدعوة برسالة وإيميل" } }]
      : user.lastActive
        ? [{ at: user.lastActive, what: user.nafath ? { en: "Signed in with Nafath", ar: "دخل بنفاذ" } : { en: "Signed in with password and 2-step", ar: "دخل بكلمة المرور والتحقق" } }]
        : [])
  const stamp = (iso: string) => (iso.slice(0, 10) === today ? l(iso.slice(11, 16)) : l(dates.dayMonth(iso)))
  // Real rows come newest first from the API; the sample build keeps its designed order (today oldest first, then older newest first).
  const ordered = source.live ? list : [...list.filter((a) => a.at.slice(0, 10) === today).sort((a, z) => a.at.localeCompare(z.at)), ...list.filter((a) => a.at.slice(0, 10) !== today).sort((a, z) => z.at.localeCompare(a.at))]
  const textOf = (a: ActivityRow) => {
    const key = a.kind ? KIND_TEXT[a.kind] : undefined
    if (key) return t(`user.activityKinds.${key}`)
    return b(a.what) || a.kind || ""
  }
  return (
    <SetCard title={t("user.activity")}>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("user.noActivity")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {ordered.map((a, i) => (
            <li key={i} className="flex gap-4 text-xs">
              <span className="w-16 shrink-0 text-muted-foreground tabular-nums">{stamp(a.at)}</span>
              <span className="text-foreground">{textOf(a)}</span>
            </li>
          ))}
        </ul>
      )}
    </SetCard>
  )
}
