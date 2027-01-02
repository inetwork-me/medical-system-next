"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { clinicToday } from "@/lib/calendar"

import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  ApiError,
  getMailboxCandidates,
  removeMailboxMember,
  saveMailboxMember,
  type ApiMailLevel,
  type ApiMailPerson,
  type ApiMailboxAccess,
  type ApiMailboxPerson,
} from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { CheckRow } from "./accounts-dialogs"
import { ChoiceCard, ChoiceGroup, IconTile, KvRows, Note, useMsgText } from "./parts"
import { ACCESS_ORDER } from "./types"

const LEVEL_ICON = { read: "eye", reply: "message-text", sendAs: "send-2", manage: "security-user" } as const

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const dateOf = (iso: string) => new Date(`${iso}T12:00`)

/** First word of a name, without a title ("Dr. Sara Nour" gives "Sara"). */
export const firstName = (name: string) => {
  const words = name.replace(/^(Dr\.|Nurse|د\.|الممرضة)\s+/, "").trim().split(/\s+/)
  return words[0] || name
}

/**
 * Overlay · Edit access (Edit on a person; Add people opens it with a person picker): person + mailbox; radio cards Read only / Reply /
 * Send as / Manage with their one-line meaning; Until (ends on its own); "Tell {name} by email"; Remove access (editing only). The
 * server keeps the grant and writes the line of the access changes. "Tell {name} by email" stores the choice only: outgoing mail is not
 * connected, and the line under it says so (D49). A failed save keeps the dialog open with the reason.
 */
export function LiveEditAccessDialog({
  page,
  person,
  onSaved,
  onOpenChange,
}: {
  page: ApiMailboxAccess
  person?: ApiMailboxPerson
  /** Called after a save or a removal, so the page reads again. */
  onSaved: () => void
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations("messages")
  const tc = useTranslations("common")
  const locale = useLocale()
  const dates = useDates()
  const { l } = useMsgText()
  const box = page.mailbox
  const name = (p: { name_en: string; name_ar: string }) => (locale === "ar" ? p.name_ar : p.name_en)
  const title = (p: ApiMailPerson) => (locale === "ar" ? p.title_ar : p.title_en)
  const editing = person !== undefined

  const [candidates, setCandidates] = React.useState<ApiMailPerson[] | null>(null)
  const [candidatesFailed, setCandidatesFailed] = React.useState(false)
  const [pickedId, setPickedId] = React.useState(person ? String(person.user.id) : "")
  const [level, setLevel] = React.useState<ApiMailLevel>(person?.level ?? "read")
  const [date, setDate] = React.useState<Date | undefined>(person?.until ? dateOf(person.until) : undefined)
  const [tell, setTell] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (editing) return
    const ctl = new AbortController()
    getMailboxCandidates(box.id, ctl.signal).then(
      (res) => setCandidates(res.data),
      (e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setCandidatesFailed(true)
      }
    )
    return () => ctl.abort()
  }, [box.id, editing])

  const who: ApiMailPerson | undefined = person?.user ?? candidates?.find((c) => String(c.id) === pickedId)
  const iso = date ? isoOf(date) : null
  const todayIso = clinicToday()
  const errors = {
    person: !pickedId ? t("editAccess.errors.person") : undefined,
    until: iso && iso <= todayIso ? t("editAccess.errors.until") : undefined,
  }
  const invalid = Object.values(errors).some(Boolean)
  const short = locale === "ar" ? box.name_ar : box.short
  const first = who ? firstName(name(who)) : ""

  const managers = page.people.filter((p) => p.level === "manage").length
  // A mailbox always keeps one person who can manage it. With more than the listed people the count is only a floor, so the server decides.
  const lastManager = editing && person.level === "manage" && managers === 1 && page.people_total === page.people.length

  const failed = (e: unknown) => {
    setBusy(false)
    if (e instanceof ApiError && e.status === 401) return
    if (e instanceof ApiError && e.status === 404) {
      onOpenChange(false)
      onSaved()
      return
    }
    const code = e instanceof ApiError && e.status === 422 ? (e.fieldErrors?.user?.[0] ?? e.fieldErrors?.level?.[0] ?? e.fieldErrors?.until?.[0]) : undefined
    setServerError(
      code === "self" ? t("editAccess.errors.self") : code === "not_in_branch" ? t("editAccess.errors.notInBranch") : code === "last_manager" ? t("editAccess.lastManager") : t("editAccess.errors.failed")
    )
  }

  const save = async () => {
    setTried(true)
    if (invalid || busy || !who) return
    setBusy(true)
    setServerError(null)
    try {
      await saveMailboxMember(box.id, who.id, { level, until: iso, notify: tell })
      toast.success(t("toasts.accessSaved"), {
        description: iso ? t("toasts.accessSavedUntil", { name: first, level: t(`level.${level}`), date: dates.dayMonth(dateOf(iso)) }) : t("toasts.accessSavedText", { name: first, level: t(`level.${level}`) }),
      })
      onSaved()
      onOpenChange(false)
    } catch (e) {
      failed(e)
    }
  }

  const remove = async () => {
    if (!person || busy || lastManager) return
    setBusy(true)
    setServerError(null)
    try {
      await removeMailboxMember(box.id, person.user.id)
      toast.success(t("toasts.removed"), { description: t("toasts.removedText", { name: first }) })
      onSaved()
      onOpenChange(false)
    } catch (e) {
      failed(e)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}
      title={editing ? t("editAccess.title") : t("editAccess.addTitle")}
      description={l(box.address)}
      icon="security-user"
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
      {((tried && invalid) || serverError) && <Note tone="destructive">{serverError ?? t("editAccess.errors.strip")}</Note>}
      {editing && who ? (
        <KvRows
          boxed
          rows={[
            [t("editAccess.person"), `${name(who).replace(/^(Nurse|الممرضة)\s+/, "")}${title(who) ? ` · ${title(who)!.toLowerCase()}` : ""}`],
            [t("editAccess.mailbox"), l(box.address)],
          ]}
        />
      ) : (
        <>
          <Field label={t("editAccess.person")} required error={tried ? errors.person : undefined}>
            {(c) => (
              <Select value={pickedId} onValueChange={setPickedId} disabled={candidates === null}>
                <SelectTrigger {...c} className="w-full">
                  <SelectValue placeholder={candidatesFailed ? t("editAccess.errors.candidatesFailed") : t("editAccess.pickPerson")} />
                </SelectTrigger>
                <SelectContent>
                  {(candidates ?? []).map((s) => (
                    <SelectItem key={s.id} value={String(s.id)}>
                      {name(s)}
                      {title(s) ? ` · ${title(s)}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <KvRows boxed rows={[[t("editAccess.mailbox"), l(box.address)]]} />
        </>
      )}
      <ChoiceGroup value={level} onValueChange={(v) => setLevel(v as ApiMailLevel)} aria-label={t("mailbox.colAccess")}>
        {ACCESS_ORDER.map((x) => (
          <ChoiceCard
            key={x}
            value={x}
            lead={<IconTile icon={LEVEL_ICON[x]} className="bg-muted group-data-[state=checked]/choice:bg-card" />}
            title={t(`access.${x}`)}
            sub={x === "reply" ? t("accessMeaning.reply", { mailbox: l(short) }) : t(`accessMeaning.${x}`)}
          />
        ))}
      </ChoiceGroup>
      <Field label={t("editAccess.until")} helper={t("editAccess.untilHint")} error={tried ? errors.until : undefined}>
        {(c) => <DatePicker {...c} value={date} onChange={setDate} placeholder={t("editAccess.untilPlaceholder")} />}
      </Field>
      <div className="flex flex-col gap-0.5">
        <CheckRow label={who ? t("editAccess.tell", { name: first }) : t("editAccess.tellAnyone")} checked={tell} onChange={setTell} />
        <p className="ps-6 text-xs text-muted-foreground">{tc("availability.thirdParty")}</p>
      </div>
      {editing && (
        <div className="flex flex-col gap-1.5 border-t pt-3">
          <Button variant="outline" className="w-fit text-destructive hover:text-destructive" onClick={() => void remove()} disabled={lastManager || busy}>
            <Icon name="trash" size={18} />
            {t("editAccess.remove")}
          </Button>
          {lastManager && <p className="text-xs text-muted-foreground">{t("editAccess.lastManager")}</p>}
        </div>
      )}
    </ResponsiveDialog>
  )
}
