"use client"

import * as React from "react"

import { useTranslations } from "next-intl"

import { Unavailable } from "@/components/auth/parts"
import { Link } from "@/i18n/navigation"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { gYmd } from "@/lib/calendar"
import { KvRows, Note, useNotYet, useSmsOff, useUserText } from "./parts"
import { ME_USER, type SetUser } from "./users-data"
import type { CheckMethod, UserPageSource } from "./user-source"
import type { InviteField, UserSource } from "./users-source"

const MOBILE = /^05\d{8}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i

/** Today in Riyadh as a local date for the picker (the start date defaults to it). */
const riyadhToday = () => {
  const { y, m, d } = gYmd(new Date())
  return new Date(y, m - 1, d)
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

function CheckRow({ checked, onChange, disabled, children }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2.5">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} />
      <label htmlFor={id} className="cursor-pointer text-sm text-foreground">
        {children}
      </label>
    </div>
  )
}

/**
 * Overlay · Invite a user (Invite user): name, mobile, work email, role, branches, clinic, start date, "Sign in with Nafath
 * the first time". The invite goes by SMS and email and expires in 7 days. → `invite-sent`; the person shows as Invited.
 */
export function InviteDialog({ source, onOpenChange }: { source: UserSource; onOpenChange: (open: boolean) => void }) {
  const { t, b } = useUserText()
  const smsOff = useSmsOff()
  const { roles, branches, clinics } = source
  const [name, setName] = React.useState("")
  const [mobile, setMobile] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [role, setRole] = React.useState("")
  const [branch, setBranch] = React.useState<string>("")
  const [clinic, setClinic] = React.useState("none")
  const [start, setStart] = React.useState<Date | undefined>(riyadhToday)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [limit, setLimit] = React.useState(false)
  const [server, setServer] = React.useState<InviteField[]>([])

  const mob = mobile.replace(/[\s-]/g, "")
  const mail = email.trim().toLowerCase()
  const picked = roles.find((r) => r.id === role)
  // "All branches" is a choice only for a role that carries the all-branches permission (the API refuses it otherwise).
  const allowAll = !source.live || picked?.allBranches !== false
  // A clinic belongs to one branch: it is offered while that branch (or all of them, or none yet) is picked.
  const clinicsOf = (id: string) => clinics.filter((x) => !id || id === "all" || x.branch === null || x.branch === id)
  const errors = {
    name: name.trim().split(/\s+/).length < 2 ? t("invite.errName") : server.includes("name") ? t("invite.errName") : undefined,
    mobile: !MOBILE.test(mob) ? t("invite.errMobile") : server.includes("mobile") ? t("invite.errMobileUsed") : !source.live && source.rows.some((u) => u.mobile && u.mobile.replace(/[\s-]/g, "") === mob) ? t("invite.errMobileUsed") : undefined,
    email: !EMAIL.test(mail) ? t("invite.errEmail") : server.includes("email") ? t("invite.errEmailUsed") : !source.live && source.rows.some((u) => u.email === mail) ? t("invite.errEmailUsed") : undefined,
    role: !role || server.includes("role") ? t("invite.errRole") : undefined,
    branch: !branch || server.includes("branch") ? t("invite.errBranch") : undefined,
  }
  const invalid = Object.values(errors).some(Boolean)

  const chooseRole = (id: string) => {
    setRole(id)
    setServer((f) => f.filter((x) => x !== "role"))
    // The role changed: "All branches" may no longer be allowed.
    const next = roles.find((r) => r.id === id)
    if (branch === "all" && source.live && next?.allBranches === false) setBranch("")
  }
  const chooseBranch = (id: string) => {
    setBranch(id)
    setServer((f) => f.filter((x) => x !== "branch"))
    if (!clinicsOf(id).some((x) => x.id === clinic)) setClinic("none")
  }

  const send = async () => {
    setTried(true)
    if (invalid || busy) return
    setBusy(true)
    setLimit(false)
    const c = clinicsOf(branch).find((x) => x.id === clinic)
    const res = await source.invite({ name, mobile: mob, email: mail, role, branch, clinic: c, start: start ? iso(start) : "", nafath: false })
    setBusy(false)
    if (res.ok) {
      toast.success(t("toasts.inviteSent"), { description: `${t("toasts.inviteSentText")} · ${smsOff}` })
      onOpenChange(false)
    } else if (res.kind === "fields") {
      setServer(res.fields)
    } else if (res.kind === "limit") {
      setLimit(true)
    } else {
      toast.error(t("invite.errSend"), { retry: () => void send() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("invite.title")}
      description={t("invite.sub")}
      icon="user-add"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={<Button data-flow="se-inv-send" onClick={() => void send()} loading={busy}>{t("invite.send")}</Button>}
    >
      {limit && (
        <Note tone="destructive" icon="danger">
          {t("invite.errLimit")}{" "}
          <Link href="/settings/plan" className="font-medium underline">
            {t("invite.limitLink")}
          </Link>
        </Note>
      )}
      {tried && invalid && <Note tone="destructive" icon="danger">{t("invite.strip")}</Note>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <Field label={t("invite.name")} required error={tried ? errors.name : undefined}>
          <Input data-flow="se-inv-name" value={name} onChange={(e) => { setName(e.target.value); setServer((f) => f.filter((x) => x !== "name")) }} placeholder={t("invite.namePh")} autoComplete="off" />
        </Field>
        <Field label={t("invite.mobile")} required error={tried ? errors.mobile : undefined}>
          {(c) => (
            <div className="relative" dir="ltr">
              <Icon name="call" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input {...c} data-flow="se-inv-mobile" dir="ltr" inputMode="tel" value={mobile} onChange={(e) => { setMobile(e.target.value); setServer((f) => f.filter((x) => x !== "mobile")) }} placeholder="05XXXXXXXX" className="ps-9 text-start" />
            </div>
          )}
        </Field>
      </div>
      <Field label={t("invite.email")} required error={tried ? errors.email : undefined}>
        {(c) => (
          <div className="relative" dir="ltr">
            <Icon name="sms" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input {...c} data-flow="se-inv-email" dir="ltr" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setServer((f) => f.filter((x) => x !== "email")) }} placeholder="name@clinic.sa" className="ps-9 text-start" />
          </div>
        )}
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <Field label={t("invite.role")} required error={tried ? errors.role : undefined}>
          {(c) => (
            <Select value={role} onValueChange={chooseRole}>
              <SelectTrigger {...c} data-flow="se-inv-role" className="w-full">
                <SelectValue placeholder={t("invite.pick")} />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {b(r.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("invite.branches")} required error={tried ? errors.branch : undefined}>
          {(c) => (
            <Select value={branch} onValueChange={chooseBranch}>
              <SelectTrigger {...c} data-flow="se-inv-branch" className="w-full">
                <SelectValue placeholder={t("invite.pick")} />
              </SelectTrigger>
              <SelectContent>
                {branches.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {b(x.name)}
                    {x.draft ? ` · ${t("invite.draft")}` : ""}
                  </SelectItem>
                ))}
                {allowAll && <SelectItem value="all">{t("users.allBranches")}</SelectItem>}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("invite.clinic")}>
          {(c) => (
            <Select value={clinic} onValueChange={setClinic}>
              <SelectTrigger {...c} data-flow="se-inv-clinic" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("invite.noClinic")}</SelectItem>
                {clinicsOf(branch).map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {b(x.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("invite.starts")}>
          {(c) => <DatePicker {...c} value={start} onChange={setStart} placeholder={t("invite.pick")} />}
        </Field>
      </div>
      {/* Nafath is not connected (D49): the choice stays on the screen, switched off, with its reason. */}
      <Unavailable reason="thirdParty" align="start">
        <CheckRow checked={false} onChange={() => undefined} disabled>
          {t("invite.nafath")}
        </CheckRow>
      </Unavailable>
      <Note>
        <span>
          {t("invite.note")}
          <span className="mt-1 block opacity-80">{smsOff}</span>
        </span>
      </Note>
    </ResponsiveDialog>
  )
}

/**
 * Overlay · Deactivate (Deactivate): red note (can't sign in, sessions end now), open items + access, "Move her open items
 * to" (required when there are any), remove from shared mailboxes and chats; records and signatures stay and the account
 * can be turned back on. → `user-deactivated`. "Cancel invite" opens this same dialog.
 */
export function DeactivateDialog({ user, source, onOpenChange }: { user: SetUser; source: UserPageSource; onOpenChange: (open: boolean) => void }) {
  const x = useUserText()
  const { t, b, n } = x
  const g = x.g(user)
  const first = x.first(user)
  const [to, setTo] = React.useState("")
  const [remove, setRemove] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [refused, setRefused] = React.useState(false)
  const items = source.openItems
  const takers = source.takers
  const lastAdmin = source.lastAdmin
  const error = items > 0 && !to ? t("deactivate.errMove", { g }) : refused ? t("deactivate.errMove", { g }) : undefined

  const go = async () => {
    setTried(true)
    if (error || lastAdmin || busy) return
    setBusy(true)
    // Shared mailboxes and chats do not exist yet on the real session, so the box is off and nothing is sent for it.
    const res = await source.deactivate(to, source.live ? false : remove)
    setBusy(false)
    if (!res.ok) {
      if (res.code === "move_to") setRefused(true)
      else toast.error(t("deactivate.errSave"), { retry: () => void go() })
      return
    }
    const taker = takers.find((u) => u.id === to)
    toast.success(t("toasts.deactivated", { name: first }), {
      description: taker ? t("toasts.deactivatedMoved", { g, to: x.first(taker) }) : t("toasts.deactivatedNoItems"),
    })
    onOpenChange(false)
  }

  const openItems = items > 0 ? (user.openItems ? b(user.openItems.what) : n(items)) : t("deactivate.noItems")

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("deactivate.title", { name: first })}
      description={`${b(user.name)} · ${x.roleLine(user).toLowerCase()}`}
      icon="trash"
      tone="destructive"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void go()} disabled={lastAdmin} loading={busy}>
          {t("deactivate.confirm")}
        </Button>
      }
    >
      {tried && error && <Note tone="destructive" icon="danger">{t("deactivate.strip")}</Note>}
      <Note tone="destructive">{t("deactivate.warn", { name: first, g })}</Note>
      {lastAdmin && <Note tone="warning">{t("deactivate.lastAdmin")}</Note>}
      <KvRows
        boxed
        rows={[
          [t("deactivate.openItems"), openItems, items > 0 ? "warning" : undefined],
          [t("deactivate.access"), user.sharedAccess ? b(user.sharedAccess) : t("deactivate.noShared")],
        ]}
      />
      {items > 0 && (
        <Field label={t("deactivate.moveTo", { g })} required error={tried ? error : undefined}>
          {(c) => (
            <Select
              value={to}
              onValueChange={(v) => {
                setTo(v)
                setRefused(false)
              }}
            >
              <SelectTrigger {...c} className="w-full">
                <SelectValue placeholder={t("invite.pick")} />
              </SelectTrigger>
              <SelectContent>
                {takers.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {b(u.name)} · {x.roleLine(u).toLowerCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      {/* Shared mailboxes and chats are not built yet (D49): on the real session the choice stays on the screen, switched off. */}
      {source.live ? (
        <Unavailable reason="notAvailable" align="start">
          <CheckRow checked={false} onChange={() => undefined} disabled>
            {t("deactivate.remove", { g })}
          </CheckRow>
        </Unavailable>
      ) : (
        <CheckRow checked={remove} onChange={setRemove}>
          {t("deactivate.remove", { g })}
        </CheckRow>
      )}
      <Note>{t("deactivate.stays", { g })}</Note>
    </ResponsiveDialog>
  )
}

type CheckRowMethod = CheckMethod

/**
 * Overlay · Reset 2-step (Reset 2-step): person + current method, "How you checked it's her" (In person / Video call /
 * Nafath, required), warning note. → `twofa-reset`; she sets it up again at her next sign-in. The check is logged.
 */
export function ResetTwoStepDialog({ user, source, onOpenChange }: { user: SetUser; source: UserPageSource; onOpenChange: (open: boolean) => void }) {
  const x = useUserText()
  const { t, b, dates, l } = x
  const tc = useTranslations("common.availability")
  const notYet = useNotYet()
  const g = x.g(user)
  const [how, setHow] = React.useState<CheckRowMethod | "">("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const error = !how ? t("reset.errHow", { g }) : undefined
  // The date 2-step was turned on: stored from now on, so people who turned it on before have none and the line leaves it out.
  const sinceDate = source.live ? user.twoStepSince?.slice(0, 10) : user.since
  const m = user.twoStepMethod === "sms" ? "sms" : user.twoStepMethod === "email" ? "email" : "app"
  const method = user.twoStep ? (
    <>
      {t("reset.method", { m })}
      {sinceDate ? t("reset.sinceSuffix", { since: l(dates.monthYear(sinceDate)) }) : ""}
      {/* SMS is not connected (D49): if it is ever stored, the line says so. */}
      {m === "sms" && <span className="block text-xs text-muted-foreground">{tc("thirdParty")}</span>}
    </>
  ) : (
    t("reset.methodNone")
  )

  const go = async () => {
    setTried(true)
    if (error || busy) return
    setBusy(true)
    const res = await source.resetTwoStep(how as CheckRowMethod)
    setBusy(false)
    if (!res.ok) {
      toast.error(t("reset.errSave"), { retry: () => void go() })
      return
    }
    toast.success(t("toasts.twofaReset"), { description: notYet(t("toasts.twofaResetText", { name: x.first(user), g })) })
    onOpenChange(false)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("reset.title")}
      description={b(user.name)}
      icon="shield-tick"
      tone="warning"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={<Button onClick={() => void go()} loading={busy}>{t("reset.confirm")}</Button>}
    >
      {tried && error && <Note tone="destructive" icon="danger">{t("invite.strip")}</Note>}
      <KvRows
        boxed
        rows={[
          [t("reset.person"), `${b(user.name)} · ${x.roleLine(user).toLowerCase()}`],
          [t("reset.current"), method],
        ]}
      />
      <Field label={t("reset.how", { g })} required error={tried ? error : undefined}>
        {(c) => (
          <Segmented<CheckRowMethod | "">
            {...c}
            value={how}
            onValueChange={setHow}
            options={[
              { value: "person", label: t("reset.inPerson") },
              { value: "video", label: t("reset.video") },
              { value: "nafath", label: t("reset.nafath") },
            ]}
          />
        )}
      </Field>
      <Note tone="warning">{notYet(t("reset.warn", { g }))}</Note>
    </ResponsiveDialog>
  )
}

/** You can't deactivate or reset yourself here (My account covers your own sign-in). */
export const isMe = (u: SetUser) => u.id === ME_USER
