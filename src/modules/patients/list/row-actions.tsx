"use client"

import { patientHref } from "@/modules/patients/href"
import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { toast } from "@/components/ds/toast"

import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { ApiError } from "@/lib/api"
import { archivePatient, banPatient, getArchiveCheck, setPatientVip, type ApiArchiveCheck, type BanReason } from "@/lib/api/patients-list"
import { useAuthMode } from "@/components/shell/session"
import { bi } from "@/lib/mock/bi"
import { bareMrn } from "@/lib/mrn"
import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { toggleTag, usePatientsStore } from "../store"
import { notifyPatientsChanged, type ListPatient } from "./source"

/** Book visit on the real session opens New appointment with the patient filled in (APT-03). */
const bookHref = (mrn: string) => `/appointments/new?patient=${encodeURIComponent(mrn)}`

const REASONS: Record<string, BanReason> = { noShows: "no_shows", unpaid: "unpaid", abusive: "abusive", other: "other" }

/**
 * Overlay · Row actions menu: View profile · Edit details · Book visit | Mark as VIP · Merge with another file |
 * Ban patient · Archive file (destructive). Dropdown on desktop, bottom sheet (name + MRN) on mobile.
 * Ban / Archive confirm in dialogs.
 */
export function RowActions({ patient, trigger }: { patient: ListPatient; trigger?: React.ReactElement }) {
  const t = useTranslations("patients")
  const locale = useLocale()
  const { setTags } = usePatientsStore()
  const live = useAuthMode() === "api"
  const [dialog, setDialog] = React.useState<null | "ban" | "archive">(null)
  const name = bi(patient.name, locale)
  const isVip = patient.tags.includes("vip")

  return (
    <>
      <ActionMenu
        title={name}
        description={<bdi dir="ltr">MRN {bareMrn(patient.mrn)}</bdi>}
        trigger={
          trigger ?? (
            <Button variant="ghost" size="icon-sm" aria-label={t("list.rowActions", { name })}>
              <Icon name="more" size={16} />
            </Button>
          )
        }
        groups={[
          [
            { key: "view", icon: "eye", label: t("rowMenu.view"), href: patientHref(patient.id) },
            can("patients", "edit") && { key: "edit", icon: "edit-2", label: t("rowMenu.edit"), href: patientHref(patient.id, "edit") },
            isModuleEnabled("appointments") &&
              (live
                ? can("appointments", "create") && { key: "book", icon: "calendar-add", label: t("rowMenu.book"), href: bookHref(patient.mrn) }
                : { key: "book", icon: "calendar-add", label: t("rowMenu.book"), href: patientHref(patient.id, undefined, { action: "book" }) }),
          ],
          [
            can("patients", "edit") && {
              key: "vip",
              icon: "star-1",
              label: isVip ? t("rowMenu.unvip") : t("rowMenu.vip"),
              onSelect: function flip() {
                if (!live) {
                  setTags(patient.id, toggleTag(patient.tags, "vip", !isVip))
                  toast.success(isVip ? t("vipToast.off") : t("vipToast.on"), { description: t("vipToast.text", { name }) })
                  return
                }
                setPatientVip(Number(patient.id), !isVip).then(
                  () => {
                    notifyPatientsChanged()
                    toast.success(isVip ? t("vipToast.off") : t("vipToast.on"), { description: t("vipToast.text", { name }) })
                  },
                  () => toast.error(t("actionFailed"), { description: t("actionFailedText"), retry: flip })
                )
              },
            },
            can("patients", "approve") && {
              key: "merge",
              icon: "people",
              label: t("rowMenu.merge"),
              href: `/patients/merge?a=${patient.id}${patient.duplicateOf ? `&b=${patient.duplicateOf}` : ""}`,
            },
          ],
          [
            can("patients", "edit") && !patient.tags.includes("banned") && { key: "ban", icon: "lock", label: t("rowMenu.ban"), destructive: true, onSelect: () => setDialog("ban") },
            can("patients", "edit") && { key: "archive", icon: "trash", label: t("rowMenu.archive"), destructive: true, onSelect: () => setDialog("archive") },
          ],
        ]}
      />
      <BanDialog patient={patient} open={dialog === "ban"} onOpenChange={(o) => setDialog(o ? "ban" : null)} />
      <ArchiveDialog patient={patient} open={dialog === "archive"} onOpenChange={(o) => setDialog(o ? "archive" : null)} />
    </>
  )
}

/** Overlay · Ban patient: reason (radio cards), internal note, notify by SMS. */
export function BanDialog({ patient, open, onOpenChange }: { patient: ListPatient; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("patients.ban")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const { setTags } = usePatientsStore()
  const [reason, setReason] = React.useState("noShows")
  const [note, setNote] = React.useState("")
  const [sendSms, setSendSms] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const live = useAuthMode() === "api"
  const tn = useTranslations("common.availability")
  const tp = useTranslations("patients")
  const name = bi(patient.name, locale)

  const confirm = () => {
    if (!live) {
      setTags(patient.id, toggleTag(patient.tags, "banned", true))
      onOpenChange(false)
      toast.success(t("done", { name }), { description: t("doneText") })
      return
    }
    setBusy(true)
    banPatient(Number(patient.id), { reason: REASONS[reason] ?? "other", note: note.trim() || undefined })
      .then(
        () => {
          notifyPatientsChanged()
          onOpenChange(false)
          toast.success(t("done", { name }), { description: t("doneText") })
        },
        () => toast.error(tp("actionFailed"), { description: tp("actionFailedText"), retry: confirm })
      )
      .finally(() => setBusy(false))
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="lock"
      tone="destructive"
      title={t("title", { name })}
      description={t("description")}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={confirm} loading={busy}>
          {t("confirm")}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{t("reason")}</p>
        <RadioGroup value={reason} onValueChange={setReason} className="gap-2">
          <RadioOption value="noShows" title={t("noShows")} description={t("noShowsHint")} />
          <RadioOption value="unpaid" title={t("unpaid")} />
          <RadioOption value="abusive" title={t("abusive")} />
          <RadioOption value="other" title={t("other")} />
        </RadioGroup>
      </div>
      <Field label={t("note")}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")} className="min-h-18" />
      </Field>
      <label className={live ? "flex items-center gap-3 rounded-lg border p-3 text-sm font-medium opacity-70" : "flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm font-medium"}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span>{t("notify")}</span>
          {live && <span className="text-xs font-normal text-muted-foreground">{tn("thirdParty")}</span>}
        </span>
        <Switch checked={live ? false : sendSms} onCheckedChange={setSendSms} disabled={live} />
      </label>
    </ResponsiveDialog>
  )
}

/** Overlay · Archive patient: summary (patient, upcoming visits, balance) + acknowledgement checkbox. */
export function ArchiveDialog({
  patient,
  open,
  onOpenChange,
  onArchived,
}: {
  patient: ListPatient
  open: boolean
  onOpenChange: (o: boolean) => void
  /** Called after the file is archived (the patient page uses it to go back to the list). */
  onArchived?: () => void
}) {
  const t = useTranslations("patients.archive")
  const tc = useTranslations("common.actions")
  const ts = useTranslations("patients.sheet")
  const locale = useLocale()
  const { archive } = usePatientsStore()
  const live = useAuthMode() === "api"
  const tb = useTranslations("patients.bulk")
  const tp = useTranslations("patients")
  const [ok, setOk] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  // Real session: the visits archiving will cancel and the balance due come from the API (D269).
  const [check, setCheck] = React.useState<ApiArchiveCheck | "error" | "loading">("loading")
  React.useEffect(() => {
    if (!live || !open) return
    const ctl = new AbortController()
    getArchiveCheck(Number(patient.id), ctl.signal).then(
      (res) => setCheck(res.data),
      (e: unknown) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setCheck("error")
      }
    )
    return () => {
      ctl.abort()
      setCheck("loading")
    }
  }, [live, open, patient.id])
  const name = bi(patient.name, locale)
  // Mock: the design's sample (Fahad) has 1 upcoming visit and SAR 180 due; others none.
  const sample = patient.id === "004891"
  const ready = typeof check === "object" ? check : null
  const blocked = live && ready !== null && !ready.can_archive
  const value = (v: (c: ApiArchiveCheck) => React.ReactNode) => (ready ? v(ready) : check === "loading" ? <Skeleton className="h-4 w-16" /> : "—")
  const rows: [string, React.ReactNode][] = [
    [t("patient"), <>{name} · <bdi dir="ltr">{locale === "ar" ? bareMrn(patient.mrn) : `MRN ${bareMrn(patient.mrn)}`}</bdi></>],
    [t("upcoming"), live ? value((c) => t("upcomingValue", { count: c.upcoming_visits })) : t("upcomingValue", { count: sample ? 1 : 0 })],
    [t("balance"), live ? value((c) => ts("sar", { amount: c.balance })) : ts("sar", { amount: sample ? 180 : 0 })],
  ]

  const done = () => {
    onOpenChange(false)
    onArchived?.()
    toast.success(t("done"), { description: t("doneText", { name }) })
  }
  const confirm = () => {
    if (!live) {
      archive(patient.id)
      done()
      return
    }
    setBusy(true)
    archivePatient(Number(patient.id))
      .then(
        () => {
          notifyPatientsChanged()
          done()
        },
        (e: unknown) => {
          if (e instanceof ApiError && e.reason === "has_visits") toast.warning(tb("hasVisits", { n: 1 }))
          else toast.error(tp("actionFailed"), { description: tp("actionFailedText"), retry: confirm })
        }
      )
      .finally(() => setBusy(false))
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
        if (!o) setOk(false)
      }}
      icon="trash"
      tone="destructive"
      title={t("title")}
      description={t("description")}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={confirm} disabled={!ok || (live && (!ready || blocked))} loading={busy}>
          {t("confirm")}
        </Button>
      }
    >
      <dl className="overflow-hidden rounded-lg bg-muted">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center gap-2 border-b px-3 py-2.5 text-xs last:border-0">
            <dt className="flex-1 text-muted-foreground">{k}</dt>
            <dd className="font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {blocked && <p className="text-xs text-warning-soft-foreground">{tb("hasVisits", { n: 1 })}</p>}
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <Checkbox checked={ok} onCheckedChange={(v) => setOk(v === true)} />
        {t("understand")}
      </label>
    </ResponsiveDialog>
  )
}
