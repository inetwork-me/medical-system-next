"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import type { Bi } from "@/lib/mock/bi"
import { bi } from "@/lib/mock/bi"
import { can } from "@/lib/permissions"
import { isModuleEnabled } from "@/lib/modules"
import { useRouter } from "@/i18n/navigation"
import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import type { Patient, Tag } from "../data"
import { toggleTag, usePatientsStore } from "../store"
import { ExportDialog } from "./export-dialog"

/*
 * Patients list · bulk actions (design v9.5, "Patients · Overlays · Bulk actions"): Send message · Export · ⋯ (Mark as
 * VIP · Print patient cards · Merge files [exactly 2] | Archive · Ban). Dialogs on desktop / tablet, bottom sheets on
 * mobile. Every action writes one activity-log entry per patient, clears the selection when it succeeds, and the
 * state-changing ones (VIP, Archive, Ban) offer Undo. Actions the role can't do are hidden; Send message hides when
 * Messages is off for the branch.
 */

/** Upcoming visits per file (mock, same as the single Archive dialog: Fahad has 1); others none. */
const UPCOMING: Record<string, number> = { "004812": 1, "004833": 1, "004891": 1 }
const BALANCE: Record<string, number> = { "004891": 180 }

const FIRST_NAME = "{first_name}"
const TEMPLATES: Record<"flu" | "follow" | "none", Bi> = {
  flu: {
    en: `Hi ${FIRST_NAME}, flu vaccines are now available at Al Noor Hospital. Book from the app or call 920 000 123.`,
    ar: `هلا ${FIRST_NAME}، لقاح الإنفلونزا صار متوفر في مستشفى النور. احجز من التطبيق أو كلمنا على 920 000 123.`,
  },
  follow: {
    en: `Hi ${FIRST_NAME}, it's time for your follow-up visit at Al Noor Hospital. Book from the app or call 920 000 123.`,
    ar: `هلا ${FIRST_NAME}، جا وقت موعد المتابعة في مستشفى النور. احجز من التطبيق أو كلمنا على 920 000 123.`,
  },
  none: { en: "", ar: "" },
}

/** Clears the selection; `navigating` = the action opens another page (Merge). */
type Done = (navigating?: boolean) => void

/** Who the toasts and logs name: first name in the page language, gender for Arabic agreement. */
function usePeople() {
  const locale = useLocale()
  const name = (p: Patient) => bi(p.name, locale)
  const first = (p: Patient) => name(p).split(" ")[0]
  const g = (p: Patient) => (p.gender === "female" ? "female" : "male")
  return { name, first, g, locale }
}

/* ------------------------------------------------------------------ the actions (bar or mobile bar) */

export function BulkActions({
  patients,
  onDone,
  onView,
  layout,
}: {
  patients: Patient[]
  /** Clears the selection after a successful action. */
  onDone: Done
  /** Toast "View": show the list filtered to the tag the action set. */
  onView: (chip: Tag) => void
  layout: "bar" | "mobile"
}) {
  const t = useTranslations("patients.bulk")
  const router = useRouter()
  const store = usePatientsStore()
  const { name, first, g } = usePeople()
  const [dialog, setDialog] = React.useState<null | "message" | "export" | "archive" | "ban">(null)
  const n = patients.length
  const ids = patients.map((p) => p.id)

  const canMessage = isModuleEnabled("messages")
  const canExport = can("patients", "export")
  const canEdit = can("patients", "edit")
  // Archive and Ban are patients-admin actions (Settings › Roles: Patients · Approve).
  const canAdmin = can("patients", "approve")

  /** Undo: put the files back as they were, and log that it was undone. */
  const undoable = (snap: ReturnType<typeof store.snapshot>, what: Bi) => ({
    label: t("undo"),
    onClick: () => {
      store.restore(snap)
      store.log(ids, { en: `Bulk action undone: ${what.en}`, ar: `انلغى الإجراء الجماعي: ${what.ar}` })
      toast.info(t("undone"), { description: t("undoneText") })
    },
  })

  const markVip = () => {
    const snap = store.snapshot(ids)
    const already = patients.filter((p) => p.tags.includes("vip"))
    for (const p of patients) if (!p.tags.includes("vip")) store.setTags(p.id, toggleTag(p.tags, "vip", true))
    const what = { en: "Marked VIP", ar: "انحط VIP" }
    store.log(ids, { en: `${what.en} (bulk action)`, ar: `${what.ar} (إجراء جماعي)` })
    const changed = n - already.length
    const text =
      changed === 0
        ? t("vip.textAll")
        : already.length === 0
          ? t("vip.textNone", { changed })
          : already.length === 1
            ? t("vip.textOne", { name: first(already[0]), g: g(already[0]), changed })
            : t("vip.textMany", { already: already.length, changed })
    toast.success(t("vip.done", { n }), { description: text, action: undoable(snap, what), secondaryAction: { label: t("view"), onClick: () => onView("vip") } })
    onDone()
  }

  const print = () => {
    store.log(ids, { en: "Patient card printed (bulk action)", ar: "انطبعت بطاقة المريض (إجراء جماعي)" })
    toast.info(t("print.done", { n }), { description: t("print.text") })
    onDone()
  }

  const menuTitle = t("selected", { n })
  const more = (
    <ActionMenu
      title={menuTitle}
      width="w-64"
      trigger={
        <Button variant="outline" size={layout === "bar" ? "icon-sm" : "icon"} aria-label={t("more")} className={layout === "mobile" ? "size-10 shrink-0" : undefined}>
          <Icon name="more" size={20} />
        </Button>
      }
      groups={[
        [
          canEdit && { key: "vip", icon: "star-1", label: t("menu.vip"), onSelect: markVip },
          { key: "print", icon: "printer", label: t("menu.print"), onSelect: print },
          canEdit && {
            key: "merge",
            icon: "people",
            label: n === 2 ? t("menu.merge") : t("menu.mergeHint"),
            disabled: n !== 2,
            onSelect: () => {
              onDone(true)
              router.push(`/patients/merge?a=${ids[0]}&b=${ids[1]}`)
            },
          },
        ],
        [
          canAdmin && { key: "archive", icon: "trash", label: t("menu.archive", { n }), destructive: true, onSelect: () => setDialog("archive") },
          canAdmin && { key: "ban", icon: "lock", label: t("menu.ban", { n }), destructive: true, onSelect: () => setDialog("ban") },
        ],
      ]}
    />
  )

  return (
    <>
      {layout === "bar" ? (
        <>
          {canMessage && (
            <Button data-flow="pt-b-message" variant="outline" size="sm" onClick={() => setDialog("message")}>
              <Icon name="sms" size={18} />
              {t("sendMessage")}
            </Button>
          )}
          {canExport && (
            <Button data-flow="pt-b-export" variant="outline" size="sm" onClick={() => setDialog("export")}>
              <Icon name="export" size={18} />
              {t("export")}
            </Button>
          )}
          {more}
        </>
      ) : (
        <>
          {canMessage && (
            <Button data-flow="pt-b-message" className="flex-1" onClick={() => setDialog("message")}>
              <Icon name="sms" size={20} />
              {t("message")}
            </Button>
          )}
          {canExport && (
            <Button data-flow="pt-b-export" variant="outline" className="flex-1" onClick={() => setDialog("export")}>
              <Icon name="export" size={20} />
              {t("export")}
            </Button>
          )}
          {more}
        </>
      )}

      {dialog === "message" && (
        <BulkMessageDialog
          patients={patients}
          onOpenChange={(o) => !o && setDialog(null)}
          onSent={(sent, skipped, via, tpl) => {
            store.log(
              sent.map((p) => p.id),
              { en: `Message sent by ${via === "sms" ? "SMS" : "WhatsApp"}${tpl ? `: ${tpl.en}` : ""} (bulk action)`, ar: `انرسلت ${via === "sms" ? "رسالة نصية" : "رسالة واتساب"}${tpl ? `: ${tpl.ar}` : ""} (إجراء جماعي)` },
              "added"
            )
            store.log(
              skipped.map((p) => p.id),
              { en: "Bulk message skipped · no mobile number", ar: "ما وصلته الرسالة الجماعية · ما فيه رقم جوال" }
            )
            const desc =
              skipped.length === 0 ? t("msg.allGot") : skipped.length === 1 ? t("msg.skippedOne", { name: name(skipped[0]), g: g(skipped[0]) }) : t("msg.skippedMany", { n: skipped.length })
            toast.success(t("msg.sent", { n: sent.length }), { description: desc })
            setDialog(null)
            onDone()
          }}
        />
      )}
      <ExportDialog
        open={dialog === "export"}
        onOpenChange={(o) => !o && setDialog(null)}
        rows={patients}
        selected
        onExported={(file) => {
          store.log(ids, { en: `Included in an export · ${file}`, ar: `انضاف لتصدير · ${file}` })
          onDone()
        }}
      />
      {dialog === "archive" && (
        <BulkArchiveDialog
          patients={patients}
          onOpenChange={(o) => !o && setDialog(null)}
          onArchived={(visits) => {
            const snap = store.snapshot(ids)
            for (const id of ids) store.archive(id)
            const what = { en: "File archived", ar: "انأرشف الملف" }
            store.log(ids, { en: `${what.en} (bulk action)`, ar: `${what.ar} (إجراء جماعي)` }, "flagged")
            toast.success(t("archive.done", { n }), { description: t("archive.doneText", { n: visits }), action: undoable(snap, what) })
            setDialog(null)
            onDone()
          }}
        />
      )}
      {dialog === "ban" && (
        <BulkBanDialog
          patients={patients}
          onOpenChange={(o) => !o && setDialog(null)}
          onBanned={(reason, notified) => {
            const snap = store.snapshot(ids)
            for (const p of patients) store.setTags(p.id, toggleTag(p.tags, "banned", true))
            const what = { en: `Banned · ${reason.en}`, ar: `انحظر · ${reason.ar}` }
            store.log(ids, { en: `${what.en} (bulk action)`, ar: `${what.ar} (إجراء جماعي)` }, "flagged")
            toast.success(t("ban.done", { n }), {
              description: notified ? t("ban.doneText") : t("ban.doneTextQuiet"),
              action: undoable(snap, what),
              secondaryAction: { label: t("view"), onClick: () => onView("banned") },
            })
            setDialog(null)
            onDone()
          }}
        />
      )}
    </>
  )
}

/* ------------------------------------------------------------------ Send message */

/**
 * Overlay · Message 3 patients: recipients with their numbers (no mobile → "No mobile · skipped"), the warning, Send by
 * (SMS / WhatsApp) and Template, the message with {first_name}, "Send to 2" (skipped patients don't count).
 */
function BulkMessageDialog({
  patients,
  onOpenChange,
  onSent,
}: {
  patients: Patient[]
  onOpenChange: (o: boolean) => void
  onSent: (sent: Patient[], skipped: Patient[], via: "sms" | "whatsapp", template?: Bi) => void
}) {
  const t = useTranslations("patients.bulk.msg")
  const tc = useTranslations("common.actions")
  const { name, g, locale } = usePeople()
  const [via, setVia] = React.useState<"sms" | "whatsapp">("sms")
  const [tpl, setTpl] = React.useState<"flu" | "follow" | "none">("flu")
  const [body, setBody] = React.useState(bi(TEMPLATES.flu, locale))
  const [tried, setTried] = React.useState(false)
  const reachable = patients.filter((p) => p.mobile)
  const skipped = patients.filter((p) => !p.mobile)
  const tplLabel: Record<typeof tpl, Bi> = {
    flu: { en: "Flu vaccine reminder", ar: "تذكير بلقاح الإنفلونزا" },
    follow: { en: "Follow-up reminder", ar: "تذكير بموعد المتابعة" },
    none: { en: "", ar: "" },
  }

  const send = () => {
    setTried(true)
    if (!body.trim() || !reachable.length) return
    onSent(reachable, skipped, via, tpl === "none" ? undefined : tplLabel[tpl])
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="sms"
      title={t("title", { n: patients.length })}
      description={t("description")}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="pt-m-send" onClick={send} disabled={!reachable.length}>
          <Icon name="sms" size={20} />
          {t("send", { n: reachable.length })}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{t("to")}</p>
        <dl className="max-h-56 overflow-y-auto rounded-lg bg-muted">
          {patients.map((p) => (
            <div key={p.id} className="flex items-center gap-2 border-b px-3 py-2.5 text-xs last:border-0">
              <dt className="min-w-0 flex-1 truncate text-muted-foreground">{name(p)}</dt>
              <dd className="shrink-0 font-medium tabular-nums">{p.mobile ? <bdi dir="ltr">{p.mobile}</bdi> : t("noMobile", { g: g(p) })}</dd>
            </div>
          ))}
        </dl>
      </div>
      {skipped.length > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-xs text-warning-soft-foreground">
          <Icon name="danger" size={18} className="shrink-0" />
          <span>
            {reachable.length === 0
              ? t("noneReachable")
              : skipped.length === 1
                ? t("warnOne", { name: name(skipped[0]), g: g(skipped[0]) })
                : t("warnMany", { n: skipped.length })}
          </span>
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
        <Field label={t("sendBy")}>
          {(c) => (
            <Select value={via} onValueChange={(v) => setVia(v as typeof via)}>
              <SelectTrigger {...c} data-flow="pt-m-via" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sms">{t("sms")}</SelectItem>
                <SelectItem value="whatsapp">{t("whatsapp")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("template")}>
          {(c) => (
            <Select
              value={tpl}
              onValueChange={(v) => {
                const k = v as typeof tpl
                setTpl(k)
                setBody(bi(TEMPLATES[k], locale))
              }}
            >
              <SelectTrigger {...c} data-flow="pt-m-tpl" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="flu">{t("tplFlu")}</SelectItem>
                <SelectItem value="follow">{t("tplFollow")}</SelectItem>
                <SelectItem value="none">{t("tplNone")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("body")} helper={t(via === "sms" ? "helperSms" : "helperWa", { ph: FIRST_NAME })} error={tried && !body.trim() ? t("bodyError") : undefined}>
        <Textarea data-flow="pt-m-body" value={body} onChange={(e) => setBody(e.target.value)} className="min-h-24" />
      </Field>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Archive */

/** Overlay · Archive 3 files?: patients, upcoming visits (cancelled), balance due, the required "I understand…". */
function BulkArchiveDialog({ patients, onOpenChange, onArchived }: { patients: Patient[]; onOpenChange: (o: boolean) => void; onArchived: (visits: number) => void }) {
  const t = useTranslations("patients.bulk.archive")
  const tb = useTranslations("patients.bulk")
  const tc = useTranslations("common.actions")
  const ts = useTranslations("patients.sheet")
  const { name, locale } = usePeople()
  const [ok, setOk] = React.useState(false)
  const visits = patients.reduce((s, p) => s + (UPCOMING[p.id] ?? 0), 0)
  const balance = patients.reduce((s, p) => s + (BALANCE[p.id] ?? 0), 0)
  const rows: [string, React.ReactNode][] = [
    [t("patients"), patients.map(name).join(locale === "ar" ? "، " : ", ")],
    [t("upcoming"), t("upcomingValue", { n: visits })],
    [t("balance"), ts("sar", { amount: balance })],
  ]
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="trash"
      tone="destructive"
      title={t("title", { n: patients.length })}
      description={t("description")}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => onArchived(visits)} disabled={!ok}>
          {tb("menu.archive", { n: patients.length })}
        </Button>
      }
    >
      <dl className="overflow-hidden rounded-lg bg-muted">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-start gap-3 border-b px-3 py-2.5 text-xs last:border-0">
            <dt className="shrink-0 text-muted-foreground">{k}</dt>
            <dd className="min-w-0 flex-1 text-end font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <Checkbox checked={ok} onCheckedChange={(v) => setOk(v === true)} />
        {t("understand")}
      </label>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Ban */

/** Overlay · Ban 3 patients?: one reason for all (radio cards) and "Notify the patients by SMS". */
function BulkBanDialog({ patients, onOpenChange, onBanned }: { patients: Patient[]; onOpenChange: (o: boolean) => void; onBanned: (reason: Bi, notified: boolean) => void }) {
  const t = useTranslations("patients.bulk.ban")
  const tb = useTranslations("patients.bulk")
  const tr = useTranslations("patients.ban")
  const tc = useTranslations("common.actions")
  const [reason, setReason] = React.useState<"noShows" | "unpaid" | "abusive" | "other">("noShows")
  const [notify, setNotify] = React.useState(true)
  const REASONS: Record<typeof reason, Bi> = {
    noShows: { en: "Repeated no-shows", ar: "غياب متكرر" },
    unpaid: { en: "Unpaid balance", ar: "مبالغ ما انسددت" },
    abusive: { en: "Abusive behaviour", ar: "سلوك مسيء" },
    other: { en: "Other", ar: "سبب ثاني" },
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="lock"
      tone="destructive"
      title={t("title", { n: patients.length })}
      description={t("description")}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => onBanned(REASONS[reason], notify)}>
          {tb("menu.ban", { n: patients.length })}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium">{t("reason")}</p>
        <RadioGroup value={reason} onValueChange={(v) => setReason(v as typeof reason)} className="gap-2">
          <RadioOption value="noShows" title={tr("noShows")} />
          <RadioOption value="unpaid" title={tr("unpaid")} />
          <RadioOption value="abusive" title={tr("abusive")} />
          <RadioOption value="other" title={tr("other")} />
        </RadioGroup>
      </div>
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm font-medium">
        <span className="flex-1">{t("notify")}</span>
        <Switch checked={notify} onCheckedChange={setNotify} />
      </label>
    </ResponsiveDialog>
  )
}
