"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ApiError, createSharedMailbox, savePolicies, type ApiMailGrant, type ApiMailLevel, type ApiPersonalRole, type NewSharedMailboxInput } from "@/lib/api"
import { useAccessText } from "./access-text"
import { CheckBox, CheckRow, PERSONAL_ROLES } from "./accounts-dialogs"
import type { AccountsData } from "./accounts-live-data"
import { Note, useMsgText } from "./parts"
import { ACCESS_ORDER } from "./types"

/*
 * Dialogs of Mail accounts on the API (MSG-01): Personal mailboxes (rules) and New shared mailbox. Both save our own records through
 * the API. The shared mailbox is not created at Microsoft 365 (no provider is connected): the note keeps its wording and carries the
 * "Third-party service, not connected yet" label, and so does the toast after saving.
 */

const ROLE_KEYS = PERSONAL_ROLES as ApiPersonalRole[]

/** Overlay · Personal mailboxes: roles that may link, what syncs, "never forward patient mail". Saved in one request, logged once. */
export function LivePersonalDialog({ accounts, onOpenChange }: { accounts: AccountsData; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("messages")
  const { roleList } = useAccessText()
  const p = accounts.data!.policies
  const [roles, setRoles] = React.useState<ApiPersonalRole[]>(p.allow_personal ? p.personal_roles : [])
  const [sync, setSync] = React.useState(p.personal_sync)
  const [never, setNever] = React.useState(p.never_forward_patient_mail)
  const [busy, setBusy] = React.useState(false)
  const toggle = (r: ApiPersonalRole, on: boolean) => setRoles((x) => (on ? [...x, r] : x.filter((y) => y !== r)))

  const save = async () => {
    if (busy) return
    const list = ROLE_KEYS.filter((r) => roles.includes(r))
    setBusy(true)
    try {
      const res = await savePolicies({ personal_roles: list, allow_personal: list.length > 0, personal_sync: sync, never_forward_patient_mail: never })
      accounts.setPolicies(res.data)
      const names = roleList(list)
      toast.success(t("toasts.personalSaved"), { description: list.length ? t("toasts.personalSavedText", { roles: names }) : t("toasts.personalSavedNone") })
      onOpenChange(false)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.status === 401) return
      toast.error(t("accountsLive.personalFailed"), { description: t("toasts.failedText"), retry: () => void save() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("personal.title")}
      description={t("personal.sub")}
      icon="profile-2user"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={busy}>
          {t("actions.save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-medium text-foreground">{t("personal.who")}</p>
        <CheckBox>
          {ROLE_KEYS.map((r) => (
            <CheckRow key={r} label={t(`roleNames.${r}`)} checked={roles.includes(r)} onChange={(v) => toggle(r, v)} />
          ))}
        </CheckBox>
      </div>
      <Field label={t("personal.syncs")}>
        {(c) => (
          <Segmented
            {...c}
            value={sync}
            onValueChange={setSync}
            options={[
              { value: "mail", label: t("personal.mailOnly") },
              { value: "mailCalendar", label: t("personal.mailCal") },
            ]}
          />
        )}
      </Field>
      <CheckRow label={t("personal.neverForward")} checked={never} onChange={setNever} />
      <Note icon="lock">{t("personal.privacy")}</Note>
    </ResponsiveDialog>
  )
}

type Errors = Partial<Record<"address" | "display" | "group", string>>

/**
 * Overlay · New shared mailbox: address (+ the centre's mail domain), display name, branch, signature; who gets access by role / by
 * branch / named people; role + access level. The server keeps the record and answers with the people count; it is not created at the
 * provider. Named people: you get Manage and add people on its access page.
 */
export function LiveNewSharedDialog({ accounts, onOpenChange }: { accounts: AccountsData; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("messages")
  const tc = useTranslations("common")
  const locale = useLocale()
  const { l } = useMsgText()
  const d = accounts.data!
  const name = (x: { name_en: string; name_ar: string }) => (locale === "ar" ? x.name_ar : x.name_en)
  const [address, setAddress] = React.useState("")
  const [display, setDisplay] = React.useState("")
  const [branch, setBranch] = React.useState(String(d.session_branch_id))
  const [signature, setSignature] = React.useState<NewSharedMailboxInput["signature"]>("branch")
  const [who, setWho] = React.useState<ApiMailGrant>("role")
  const [group, setGroup] = React.useState("")
  const [level, setLevel] = React.useState<ApiMailLevel>("reply")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [server, setServer] = React.useState<Errors>({})
  const domain = d.domain ?? ""
  const local = address.trim().toLowerCase().replace(/@.*$/, "")
  const full = `${local}@${domain}`
  const taken = d.mailboxes.some((m) => m.address === full)
  const errors: Errors = {
    address: !local ? t("newShared.errors.address") : !/^[a-z0-9][a-z0-9._-]*$/.test(local) ? t("newShared.errors.addressFormat") : taken ? t("newShared.errors.addressTaken", { address: full }) : !domain ? t("accountsLive.noDomain") : server.address,
    display: !display.trim() ? t("newShared.errors.displayName") : server.display,
    group: who === "role" && !group ? t("newShared.errors.role") : server.group,
  }
  const invalid = Object.values(errors).some(Boolean)
  const role = d.roles.find((r) => r.name === group)
  const br = d.branches.find((x) => String(x.id) === branch) ?? d.branches[0]

  const create = async () => {
    setTried(true)
    if (invalid || busy) return
    setBusy(true)
    try {
      const input: NewSharedMailboxInput = { address: local, display_name: display.trim(), branch_id: Number(branch), signature, grant: who, ...(who === "role" ? { role: group } : {}), ...(who === "named" ? {} : { level }) }
      const res = await createSharedMailbox(input)
      accounts.addMailbox(res.data)
      toast.success(t("toasts.sharedCreated"), {
        description: `${t("toasts.sharedCreatedText", { address: res.data.address, n: res.data.people, how: t(`toasts.how.${who}`) })} · ${tc("availability.thirdParty")}`,
      })
      onOpenChange(false)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.status === 401) return
      if (e instanceof ApiError && e.status === 422 && e.fieldErrors) {
        const code = (k: string) => e.fieldErrors?.[k]?.[0]
        setServer({
          address: code("address") === "taken" ? t("newShared.errors.addressTaken", { address: full }) : code("address") === "format" ? t("newShared.errors.addressFormat") : code("address") === "no_domain" ? t("accountsLive.noDomain") : code("address") ? t("newShared.errors.address") : undefined,
          display: code("display_name") ? t("newShared.errors.displayName") : undefined,
          group: code("role") ? t("newShared.errors.role") : undefined,
        })
        return
      }
      toast.error(t("accountsLive.createFailed"), { description: t("toasts.failedText"), retry: () => void create() })
    }
  }

  const note = (key: "note" | "noteBranch" | "noteNamed") => (
    <Note>
      {key === "note"
        ? t("newShared.note", { who: role ? name(role).toLowerCase() : t("newShared.staff"), branch: br ? name(br) : "" })
        : key === "noteBranch"
          ? t("newShared.noteBranch", { branch: br ? name(br) : "" })
          : t("newShared.noteNamed")}
      <span className="mt-1 block font-medium">{tc("availability.thirdParty")}</span>
    </Note>
  )

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("newShared.title")}
      description={t("newShared.sub")}
      icon="direct-inbox"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void create()} disabled={busy}>
          {busy ? t("newShared.creating") : t("actions.create")}
        </Button>
      }
    >
      {tried && invalid && <Note tone="destructive">{t("newShared.errors.strip")}</Note>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("newShared.address")} required helper={domain ? l(`@${domain}`) : undefined} error={tried ? errors.address : undefined}>
          <Input
            dir="ltr"
            value={address}
            onChange={(e) => {
              setAddress(e.target.value)
              setServer((s) => ({ ...s, address: undefined }))
            }}
            placeholder="claims.jeddah"
          />
        </Field>
        <Field label={t("newShared.displayName")} required error={tried ? errors.display : undefined}>
          <Input value={display} onChange={(e) => setDisplay(e.target.value)} />
        </Field>
        <Field label={t("newShared.branch")}>
          {(c) => (
            <Select value={branch} onValueChange={setBranch}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {d.branches.map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {name(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("newShared.signature")}>
          {(c) => (
            <Select value={signature} onValueChange={(v) => setSignature(v as NewSharedMailboxInput["signature"])}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="branch">{t("newShared.branchSignature")}</SelectItem>
                <SelectItem value="cardiology">{t("accountsLive.cardiologySignature")}</SelectItem>
                <SelectItem value="none">{t("mailbox.noSignature")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("newShared.who")} required>
        {(c) => (
          <Segmented
            {...c}
            value={who}
            onValueChange={setWho}
            options={[
              { value: "role", label: t("newShared.byRole") },
              { value: "branch", label: t("newShared.byBranch") },
              { value: "named", label: t("newShared.named") },
            ]}
          />
        )}
      </Field>
      {who !== "named" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {who === "role" && (
            <Field label={t("newShared.role")} required error={tried ? errors.group : undefined}>
              {(c) => (
                <Select
                  value={group}
                  onValueChange={(v) => {
                    setGroup(v)
                    setServer((s) => ({ ...s, group: undefined }))
                  }}
                >
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue placeholder={t("newShared.role")} />
                  </SelectTrigger>
                  <SelectContent>
                    {d.roles.map((x) => (
                      <SelectItem key={x.name} value={x.name}>
                        {name(x)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <Field label={t("newShared.access")} className={who === "branch" ? "sm:col-span-2" : undefined}>
            {(c) => (
              <Select value={level} onValueChange={(v) => setLevel(v as ApiMailLevel)}>
                <SelectTrigger {...c} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCESS_ORDER.map((x) => (
                    <SelectItem key={x} value={x}>
                      {t(`access.${x}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        </div>
      )}
      {note(who === "role" ? "note" : who === "branch" ? "noteBranch" : "noteNamed")}
    </ResponsiveDialog>
  )
}
