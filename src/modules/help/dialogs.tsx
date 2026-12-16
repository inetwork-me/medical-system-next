"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { BRANCH_NAME } from "@/modules/stock/data"
import { VIEWER, type BlockKind, type Guide, type SupportRequest } from "./data"
import { closeRequest, deleteGuide, publishGuide, sendFeedback, setReleaseEmails, setStatusUpdates } from "./store"
import { KvRows, Latin, Note, ltr, useHelpText } from "./parts"

/* Help dialogs (FigCraft "Help · Overlays"): desktop / tablet = centred dialog, mobile = bottom sheet. Every confirm swaps
 * to its toast. Errors show on the fields plus a destructive strip, never as a toast. */

type Open = { onOpenChange: (open: boolean) => void }

function useActions({ onCancel, primary, label, destructive }: { onCancel: () => void; primary: () => void; label: string; destructive?: boolean }) {
  const t = useTranslations("help.actions")
  return {
    secondary: (
      <Button variant="outline" onClick={onCancel}>
        {t("cancel")}
      </Button>
    ),
    primary: (
      <Button variant={destructive ? "destructive" : "default"} onClick={primary}>
        {label}
      </Button>
    ),
  }
}
function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="text-sm font-normal">
        {children}
      </Label>
    </div>
  )
}
function Radios<T extends string>({ value, onChange, options, label, cols = 1 }: { value: T; onChange: (v: T) => void; options: { value: T; title: string; description?: string }[]; label: string; cols?: 1 | 2 | 4 }) {
  return (
    <RadioGroup value={value} onValueChange={(v) => onChange(v as T)} aria-label={label} className={cn("grid gap-2", cols === 2 && "sm:grid-cols-2", cols === 4 && "grid-cols-2 sm:grid-cols-4")}>
      {options.map((o) => (
        <RadioOption key={o.value} value={o.value} title={o.title} description={o.description} />
      ))}
    </RadioGroup>
  )
}

/** Helpful = Yes: thanks toast (and logged). */
export function useHelpfulYes() {
  const t = useTranslations("help.toast")
  return (target: string) => {
    sendFeedback({ target, helpful: true })
    toast.success(t("thanks"), { description: t("thanksText") })
  }
}

/* ------------------------------------------------------------------ What was missing? */

const REASONS = ["mismatch", "missing", "hard", "notWhat"] as const
export function FeedbackDialog({ onOpenChange, target, title }: Open & { target: string; title: string }) {
  const t = useTranslations("help.dialog.feedback")
  const tt = useTranslations("help.toast")
  const [reason, setReason] = React.useState<(typeof REASONS)[number]>("mismatch")
  const [comment, setComment] = React.useState("")
  const send = () => {
    sendFeedback({ target, helpful: false, reason, comment: comment.trim() })
    toast.success(tt("feedback"), { description: tt("feedbackText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: send, label: t("send") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="message-question" title={t("title")} description={title} width="sm:max-w-130" {...a}>
      <Radios label={t("title")} value={reason} onChange={setReason} cols={2} options={REASONS.map((r) => ({ value: r, title: t(r) }))} />
      <Field label={t("comment")}>
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t("placeholder")} rows={3} />
      </Field>
      <Note>{t("note")}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Publish / Delete guide */

export function PublishDialog({ onOpenChange, guide, onDone }: Open & { guide: Guide; onDone: () => void }) {
  const t = useTranslations("help.dialog.publish")
  const tt = useTranslations("help.toast")
  const tr = useTranslations("help.roles")
  const { b, ar } = useHelpText()
  const [tell, setTell] = React.useState(true)
  const [confirmRead, setConfirmRead] = React.useState(true)
  const branches = guide.branches === "all" ? t("allBranches") : guide.branches.map((x) => b(BRANCH_NAME[x])).join(ar ? "، " : ", ")
  const roles = guide.roles.map((r) => tr(r)).join(ar ? " و" : ", ")
  const who = `${branches} · ${roles}`
  const messages = isModuleEnabled("messages")
  const go = () => {
    publishGuide(guide.id)
    toast.success(tt("published"), { description: messages && tell ? tt("publishedText", { who }) : tt("publishedQuiet") })
    onOpenChange(false)
    onDone()
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("publish") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="document-text" title={t("title")} description={b(guide.title)} width="sm:max-w-130" {...a}>
      <KvRows
        boxed
        rows={[
          [t("branches"), branches],
          [t("roles"), roles],
          [t("panel"), t("screens", { n: guide.screens.length })],
        ]}
      />
      {messages && (
        <CheckRow checked={tell} onChange={setTell}>
          {t("tell", { chat: guide.branches === "all" ? t("allChat") : t("branchChat", { branch: b(BRANCH_NAME[guide.branches[0]]) }) })}
        </CheckRow>
      )}
      <CheckRow checked={confirmRead} onChange={setConfirmRead}>
        {t("confirm")}
      </CheckRow>
      <Note>{t("note")}</Note>
    </ResponsiveDialog>
  )
}

export function DeleteGuideDialog({ onOpenChange, guide, onDone }: Open & { guide: Guide; onDone: () => void }) {
  const t = useTranslations("help.dialog.delete")
  const tt = useTranslations("help.toast")
  const { b } = useHelpText()
  const [archive, setArchive] = React.useState(true)
  const go = () => {
    deleteGuide(guide.id)
    toast.success(tt("deleted"), { description: archive ? tt("deletedText") : tt("deletedGone") })
    onOpenChange(false)
    onDone()
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("delete"), destructive: true })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="trash" tone="destructive" title={t("title")} description={b(guide.title)} width="sm:max-w-120" {...a}>
      <p className="text-sm text-muted-foreground">{guide.reads ? t("text", { n: guide.reads }) : t("textNone")}</p>
      <CheckRow checked={archive} onChange={setArchive}>
        {t("archive")}
      </CheckRow>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Add a block */

export const BLOCK_KINDS: BlockKind[] = ["heading", "steps", "picture", "tip", "link"]
export function AddBlockDialog({ onOpenChange, onAdd, initial = "steps" }: Open & { onAdd: (k: BlockKind) => void; initial?: BlockKind }) {
  const t = useTranslations("help.dialog.block")
  const [kind, setKind] = React.useState<BlockKind>(initial)
  const go = () => {
    onAdd(kind)
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("add") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="add" title={t("title")} description={t("sub")} width="sm:max-w-130" {...a}>
      <Radios label={t("title")} value={kind} onChange={setKind} options={BLOCK_KINDS.map((k) => ({ value: k, title: t(k), description: t(`${k}Sub`) }))} />
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Close request */

const RATINGS = ["1", "2", "3", "4"] as const
export function CloseRequestDialog({ onOpenChange, request }: Open & { request: SupportRequest }) {
  const t = useTranslations("help.dialog.close")
  const tt = useTranslations("help.toast")
  const { b } = useHelpText()
  const [rating, setRating] = React.useState<(typeof RATINGS)[number]>("4")
  const [comment, setComment] = React.useState("")
  const days = Math.max(1, Math.round((Date.parse("2026-11-25") - Date.parse(request.openedAt.slice(0, 10))) / 86_400_000))
  const go = () => {
    closeRequest(request.id, Number(rating), comment.trim())
    toast.success(tt("closed"), { description: tt("closedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("close") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="tick-circle" title={t("title")} description={<Latin>{request.id}</Latin>} width="sm:max-w-130" {...a}>
      <KvRows
        boxed
        rows={[
          [t("request"), b(request.subject)],
          [t("openFor"), t("days", { n: days })],
        ]}
      />
      <Field label={t("how")}>{() => <Radios label={t("how")} value={rating} onChange={setRating} cols={4} options={RATINGS.map((r) => ({ value: r, title: t(`r${r}`) }))} />}</Field>
      <Field label={t("comment")}>
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder={t("placeholder")} />
      </Field>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Status updates / release emails */

const STATUS_SERVICES = ["nphies", "zatca", "messaging", "rest"] as const
export function StatusUpdatesDialog({ onOpenChange }: Open) {
  const t = useTranslations("help.dialog.statusUpdates")
  const tt = useTranslations("help.toast")
  const [picked, setPicked] = React.useState<string[]>(["nphies", "zatca", "messaging"])
  const [email, setEmail] = React.useState(true)
  const [sms, setSms] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const err = !picked.length ? t("errServices") : !email && !sms ? t("errHow") : undefined
  const go = () => {
    setTried(true)
    if (err) return
    setStatusUpdates({ services: picked, email, sms })
    toast.success(tt("subscribed"), { description: tt("subscribedText", { n: picked.length, how: [email && t("byEmail"), sms && t("bySms")].filter(Boolean).join(" · ") }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("save") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="notification" title={t("title")} description={t("sub")} width="sm:max-w-130" {...a}>
      <Field label={t("services")}>
        {() => (
          <div className="flex flex-col gap-3">
            {STATUS_SERVICES.map((sv) => (
              <CheckRow key={sv} checked={picked.includes(sv)} onChange={(v) => setPicked((p) => (v ? [...p, sv] : p.filter((x) => x !== sv)))}>
                {t(sv)}
              </CheckRow>
            ))}
          </div>
        )}
      </Field>
      <Field label={t("how")}>
        {() => (
          <div className="flex flex-col gap-3">
            <CheckRow checked={email} onChange={setEmail}>
              {t("email", { email: ltr(VIEWER.email) })}
            </CheckRow>
            <CheckRow checked={sms} onChange={setSms}>
              {t("sms")}
            </CheckRow>
          </div>
        )}
      </Field>
      {tried && err && <Note tone="destructive">{err}</Note>}
    </ResponsiveDialog>
  )
}

export function ReleaseEmailsDialog({ onOpenChange }: Open) {
  const t = useTranslations("help.dialog.release")
  const tt = useTranslations("help.toast")
  const { b } = useHelpText()
  const [v, setV] = React.useState<"every" | "roles" | "monthly">("roles")
  const go = () => {
    setReleaseEmails(v)
    toast.success(tt("updatesOn"), { description: tt(`updatesOn_${v}`) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("save") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="sms" title={t("title")} description={t("sub", { email: ltr(VIEWER.email) })} width="sm:max-w-130" {...a}>
      <Radios
        label={t("title")}
        value={v}
        onChange={setV}
        options={[
          { value: "every", title: t("every"), description: t("everySub") },
          { value: "roles", title: t("roles"), description: b(VIEWER.roles) },
          { value: "monthly", title: t("monthly"), description: t("monthlySub") },
        ]}
      />
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Ask for an Al Noor guide */

export function AskGuideDialog({ onOpenChange, topic }: Open & { topic: string }) {
  const t = useTranslations("help.dialog.ask")
  const tt = useTranslations("help.toast")
  const [f, setF] = React.useState({ topic, why: "" })
  const [tried, setTried] = React.useState(false)
  const err = !f.topic.trim() ? t("errTopic") : undefined
  const go = () => {
    setTried(true)
    if (err) return
    toast.success(tt("suggested"), { description: tt("suggestedText") })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: t("send") })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="document-text" title={t("title")} description={t("sub")} width="sm:max-w-130" {...a}>
      <Field label={t("topic")} required error={tried ? err : undefined}>
        <Input value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} />
      </Field>
      <KvRows boxed rows={[[t("sendTo"), t("admins")]]} />
      <Field label={t("why")}>
        <Textarea value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} rows={3} placeholder={t("whyPlaceholder")} />
      </Field>
      {tried && err && <Note tone="destructive">{t("errFix")}</Note>}
    </ResponsiveDialog>
  )
}

