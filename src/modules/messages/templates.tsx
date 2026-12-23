"use client"

import * as React from "react"

import type { Bi } from "@/lib/mock/bi"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { CENTER, ME, SIGNATURES, STAFF, TEMPLATES } from "./data"
import { ChannelChip, KvRows, MiniChip, MsgCard, Note, useMsgText } from "./parts"
import { msgCan } from "./roles"
import { levelIn } from "./rules"
import { clinicalContent, smsParts } from "./services/patient-gateway"
import { saveSignature, saveTemplate, useMailboxes, useMe, useMemberships, useMsgRole, useSignatures, useTemplates } from "./store"
import { TEMPLATE_FIELDS, type Audience, type Signature, type Template, type TemplateChannel } from "./types"

type Lang = "en" | "ar"
const fieldsIn = (t: Template) => TEMPLATE_FIELDS.filter((f) => t.text.en.includes(f) || t.text.ar.includes(f))

/* ------------------------------------------------------------------ screen */

type Dlg = null | { kind: "template"; id?: string } | { kind: "signature"; id: string }

export function useTemplatesScreen() {
  const [dlg, setDlg] = React.useState<Dlg>(null)
  const close = (o: boolean) => !o && setDlg(null)
  const dialogs = (
    <>
      {dlg?.kind === "template" && <MockTemplateDialog id={dlg.id} onOpenChange={close} />}
      {dlg?.kind === "signature" && <MockSignatureDialog id={dlg.id} onOpenChange={close} />}
    </>
  )
  return { open: setDlg, dialogs }
}

/** Header actions: Edit signature · New template (templates are managed by admins). */
export function TemplatesActions({ open }: { open: (d: Dlg) => void }) {
  const { t } = useMsgText()
  const role = useMsgRole()
  return (
    <>
      <Button variant="outline" onClick={() => open({ kind: "signature", id: "sig-khaled" })}>
        <Icon name="pen-tool" size={18} />
        {t("actions.editSignature")}
      </Button>
      {msgCan(role, "templates") && (
        <Button onClick={() => open({ kind: "template" })}>
          <Icon name="add" size={18} />
          {t("actions.newTemplate")}
        </Button>
      )}
    </>
  )
}

/**
 * Templates (tab): desktop — Templates table and Signatures beside the preview of the selected template and the fields it
 * fills; below xl — Templates, the preview, the fields, then Signatures.
 */
export function TemplatesBody({ open }: { open: (d: Dlg) => void }) {
  const templates = useTemplates(TEMPLATES)
  const [sel, setSel] = React.useState(templates[0].id)
  const current = templates.find((x) => x.id === sel) ?? templates[0]
  return (
    <TemplatesLayout
      list={<MockTemplatesCard templates={templates} sel={current.id} onSelect={setSel} open={open} />}
      preview={
        <>
          <Preview t={current} centre={CENTER} />
          <Fields t={current} />
        </>
      }
      signatures={<MockSignatures open={open} />}
    />
  )
}

/** Where the three parts of the page sit, on desktop and below xl. */
export function TemplatesLayout({ list, preview, signatures }: { list: React.ReactNode; preview: React.ReactNode; signatures: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
      <div className="min-w-0 xl:col-start-1 xl:row-start-1">{list}</div>
      <div className="flex min-w-0 flex-col gap-4 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:gap-6">{preview}</div>
      <div className="min-w-0 xl:col-start-1 xl:row-start-2">{signatures}</div>
    </div>
  )
}

/* ------------------------------------------------------------------ templates */

export type AudienceFilter = "all" | Audience

function MockTemplatesCard({ templates, sel, onSelect, open }: { templates: Template[]; sel: string; onSelect: (id: string) => void; open: (d: Dlg) => void }) {
  const can = msgCan(useMsgRole(), "templates")
  const [q, setQ] = React.useState("")
  const [f, setF] = React.useState<AudienceFilter>("all")
  const count = (k: AudienceFilter) => (k === "all" ? templates.length : templates.filter((x) => x.audience === k).length)
  const words = q.trim().toLowerCase()
  const order: Audience[] = ["patients", "partners", "staff"]
  // Grouped Patients · Partners · Staff (as drawn), newest additions last in each group.
  const list = templates
    .filter((x) => (f === "all" || x.audience === f) && (!words || [x.name.en, x.name.ar, x.text.en, x.text.ar].join(" ").toLowerCase().includes(words)))
    .map((x, i) => ({ x, i }))
    .sort((a, b2) => order.indexOf(a.x.audience) - order.indexOf(b2.x.audience) || a.i - b2.i)
    .map(({ x }) => x)
  return <TemplatesCard list={list} count={count} q={q} onSearch={setQ} f={f} onFilter={setF} sel={sel} onSelect={(x) => onSelect(x.id)} onEdit={can ? (x) => open({ kind: "template", id: x.id }) : undefined} />
}

/**
 * Widget / Msg Templates: search, the audience filter with its counts, the table (a list below md). `onEdit` is given only to people who
 * manage templates; `state` takes the place of the rows while there is nothing to show yet; `waNote` explains the "Waiting for Meta" chip.
 */
export function TemplatesCard({
  list,
  count,
  q,
  onSearch,
  f,
  onFilter,
  sel,
  onSelect,
  onEdit,
  state,
  footer,
  busy,
  waNote,
}: {
  list: Template[]
  count: (k: AudienceFilter) => number
  q: string
  onSearch: (q: string) => void
  f: AudienceFilter
  onFilter: (f: AudienceFilter) => void
  sel?: string
  onSelect: (t: Template) => void
  onEdit?: (t: Template) => void
  state?: React.ReactNode
  footer?: React.ReactNode
  busy?: boolean
  waNote?: string
}) {
  const { t, b } = useMsgText()
  const chLabel = (c: TemplateChannel) => t(`channel.${c}`)
  return (
    <MsgCard title={t("tpl.title")} sub={t("tpl.sub")}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative md:w-56">
          <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={q} onChange={(e) => onSearch(e.target.value)} placeholder={t("tpl.search")} aria-label={t("tpl.search")} className="ps-9" />
        </div>
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
          <Segmented size="sm" className="w-max min-w-full" value={f} onValueChange={onFilter} options={(["all", "patients", "partners", "staff"] as const).map((k) => ({ value: k, label: t(`tpl.f.${k}`, { n: count(k) }) }))} />
        </div>
      </div>
      {state ?? (list.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">{t("tpl.empty")}</p>)}
      {!state && list.length > 0 && (
        <div className="hidden overflow-hidden rounded-[10px] border md:block" aria-busy={busy || undefined}>
          <table className="w-full text-sm">
            <thead className="bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-start font-normal">{t("tpl.colTemplate")}</th>
                <th className="w-48 px-2 py-3 text-start font-normal">{t("tpl.colChannels")}</th>
                <th className="w-28 px-2 py-3 text-start font-normal">{t("tpl.colFor")}</th>
                <th className="w-16 px-2 py-3 text-start font-normal">{t("tpl.colUsed")}</th>
                <th className="w-20 px-4 py-3">
                  <span className="sr-only">{t("tpl.edit")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.id} className={cn("cursor-pointer border-t", x.id === sel ? "bg-accent" : "hover:bg-muted/40")} onClick={() => onSelect(x)} aria-selected={x.id === sel}>
                  <td className="px-4 py-2.5">
                    <button type="button" onClick={() => onSelect(x)} className="flex flex-col items-start text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      <span className="text-foreground">{b(x.name)}</span>
                      <span className="text-xs text-muted-foreground" dir="ltr">
                        {t("tpl.langs")}
                      </span>
                    </button>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="flex flex-wrap items-center gap-1">
                      {x.channels.map((c) => (
                        <ChannelChip key={c} channel={c} />
                      ))}
                      {x.whatsapp?.state === "pending" && (
                        <MiniChip tone="warning" title={waNote}>
                          {t("tpl.pending")}
                        </MiniChip>
                      )}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-muted-foreground">{t(`tpl.audience.${x.audience}`)}</td>
                  <td className="px-2 py-2.5 tabular-nums">{x.used.toLocaleString("en-US")}</td>
                  <td className="px-4 py-2.5 text-end">
                    {onEdit && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation()
                          onEdit(x)
                        }}
                      >
                        {t("tpl.edit")}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ul className="flex flex-col md:hidden">
        {(state ? [] : list).map((x) => (
          <li key={x.id} className="border-b last:border-b-0">
            <button
              type="button"
              onClick={() => (onEdit ? onEdit(x) : onSelect(x))}
              className="flex w-full items-center gap-3 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-muted text-foreground">
                <Icon name="document-text" size={18} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium text-foreground">{b(x.name)}</span>
                <span className="text-xs text-muted-foreground">{t("tpl.listLine", { channels: x.channels.map(chLabel).join(" · "), n: x.used.toLocaleString("en-US") })}</span>
              </span>
              <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground rtl:-scale-x-100" />
            </button>
          </li>
        ))}
      </ul>
      {!state && footer}
    </MsgCard>
  )
}

/** Widget / Msg Template Preview: language switch, the phone bubble with its {fields}, length · when sent · where replies go. */
export function Preview({ t: x, centre, note }: { t: Template; centre: Bi; note?: string }) {
  const { t, b, locale, dates } = useMsgText()
  const [lang, setLang] = React.useState<Lang>(locale === "ar" ? "ar" : "en")
  const text = lang === "ar" ? x.text.ar : x.text.en
  const msgLike = x.channels.includes("sms") || x.channels.includes("whatsapp")
  const sub = x.whatsapp?.state === "approved" && x.channels.includes("whatsapp")
    ? t("preview.approved", { date: dates.dayMonth(x.whatsapp.on!) })
    : x.whatsapp?.state === "pending"
      ? t("preview.pending")
      : x.channels.includes("sms")
        ? t("preview.smsOnly")
        : x.channels.includes("email")
          ? t("preview.email")
          : t("preview.chat")
  const replies = x.replies ? b(x.replies) : t(x.audience === "patients" ? "preview.repliesPatients" : x.audience === "partners" ? "preview.repliesPartners" : "preview.repliesStaff")
  return (
    <MsgCard title={b(x.name)} sub={sub}>
      <Segmented
        size="sm"
        className="w-full"
        value={lang}
        onValueChange={setLang}
        options={[
          { value: "en", label: t("preview.english") },
          { value: "ar", label: t("preview.arabic") },
        ]}
      />
      <div className="rounded-[14px] bg-muted p-3.5">
        <div dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} className="flex flex-col gap-1.5 rounded-xl border bg-card px-3 py-2.5">
          <p className="text-sm whitespace-pre-wrap text-foreground">{text}</p>
          {x.audience !== "staff" && centre[lang] && <p className="text-xs text-muted-foreground">{centre[lang]}</p>}
        </div>
      </div>
      <KvRows
        rows={[
          [t("preview.length"), msgLike ? t("pm.length", smsParts(text)) : t("preview.words", { n: text.split(/\s+/).filter(Boolean).length })],
          [t("preview.sent"), x.auto ? b(x.auto) : t("preview.sentManual")],
          [t("preview.replies"), replies],
        ]}
      />
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </MsgCard>
  )
}

export function Fields({ t: x }: { t: Template }) {
  const { t, l } = useMsgText()
  const fields = fieldsIn(x)
  return (
    <MsgCard title={t("preview.fields")}>
      {fields.length ? (
        <div className="flex flex-wrap gap-1.5">
          {fields.map((f) => (
            <MiniChip key={f} tone="primary">
              {l(f)}
            </MiniChip>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t("preview.noFields")}</p>
      )}
      {x.audience === "patients" && (
        <Note tone="warning" icon="lock">
          {t("preview.rule")}
        </Note>
      )}
    </MsgCard>
  )
}

/* ------------------------------------------------------------------ signatures */

/** Widget / Msg Signatures: yours, the shared mailboxes you manage, the branch footer (locked, set by IT). */
function MockSignatures({ open }: { open: (d: Dlg) => void }) {
  const { t, b, l } = useMsgText()
  const me = useMe()
  const boxes = useMailboxes()
  const members = useMemberships()
  const sigs = useSignatures(SIGNATURES).filter((s) => {
    if (s.kind === "user") return s.owner === me
    if (s.kind === "mailbox") return !!boxes.find((m) => m.id === s.owner && levelIn(m, me, members))
    return true
  })
  const items = sigs.map((s): SignatureItem => {
    const box = s.kind === "mailbox" ? boxes.find((m) => m.id === s.owner) : undefined
    const canEdit = s.kind === "user" || (!!box && levelIn(box, me, members) === "manage")
    return {
      id: s.id,
      name: s.kind === "user" ? t("sig.yours") : b(s.title),
      sub: s.kind === "user" ? l(STAFF[me].email ?? "") : box ? (canEdit ? t("sig.manage", { box: box.address }) : l(box.address)) : b(s.sub),
      lines: s.lines,
      locked: s.locked,
      canEdit,
    }
  })
  return <SignaturesCard items={items} onEdit={(id) => open({ kind: "signature", id })} />
}

export type SignatureItem = { id: string; name: string; sub: string; lines: { en: string[]; ar: string[] }; locked?: boolean; canEdit: boolean; note?: string }

export function SignaturesCard({ items, onEdit, state }: { items: SignatureItem[]; onEdit: (id: string) => void; state?: React.ReactNode }) {
  const { t, locale } = useMsgText()
  return (
    <MsgCard title={t("sig.title")} sub={t("sig.sub")}>
      <div className="flex flex-col gap-4">
        {state}
        {items.map((s) => {
          const lines = locale === "ar" ? s.lines.ar : s.lines.en
          return (
            <div key={s.id} className="flex flex-col gap-2.5 rounded-[10px] border p-3.5">
              <div className="flex items-start gap-2.5">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{s.name}</span>
                  <span className="text-xs text-muted-foreground">{s.sub}</span>
                </div>
                {s.locked ? (
                  <MiniChip icon="lock">{t("sig.locked")}</MiniChip>
                ) : (
                  s.canEdit && (
                    <Button variant="outline" size="sm" onClick={() => onEdit(s.id)}>
                      {t("sig.edit")}
                    </Button>
                  )
                )}
              </div>
              <div className="flex flex-col gap-0.5 rounded-lg bg-muted p-3">
                {lines.map((line, i) => (
                  <p key={i} className={cn("text-xs", i === 0 && !s.locked ? "font-medium text-foreground" : "text-muted-foreground")}>
                    {line}
                  </p>
                ))}
              </div>
              {s.note && <p className="text-xs text-muted-foreground">{s.note}</p>}
            </div>
          )
        })}
      </div>
    </MsgCard>
  )
}

/* ------------------------------------------------------------------ New template */

const AUD_CHANNELS: Record<Audience, TemplateChannel[]> = { patients: ["sms", "whatsapp", "email"], partners: ["email"], staff: ["chat"] }

/** The sample data's save: straight into the store, WhatsApp back to "waiting" when the text changed. */
function MockTemplateDialog({ id, onOpenChange }: { id?: string; onOpenChange: (open: boolean) => void }) {
  const { t } = useMsgText()
  const templates = useTemplates(TEMPLATES)
  const cur = id ? templates.find((x) => x.id === id) : undefined
  return (
    <TemplateDialog
      cur={cur}
      onOpenChange={onOpenChange}
      onSave={(d) => {
        const wa = d.channels.includes("whatsapp")
        const sameWa = cur?.whatsapp?.state === "approved" && cur.text.en === d.text.en && cur.text.ar === d.text.ar
        saveTemplate({ ...(cur ?? { id: `tpl-${templates.length + 1}`, used: 0 }), ...d, whatsapp: wa ? (sameWa ? cur!.whatsapp : { state: "pending" }) : undefined })
        toast.success(t("toasts.templateSaved"), { description: wa && !sameWa ? t("toasts.templateSavedWa") : t("toasts.templateSavedReady") })
        onOpenChange(false)
      }}
    />
  )
}

export type TemplateDraft = Pick<Template, "name" | "audience" | "channels" | "text">

/**
 * Overlay · New template (New template / Edit on a row): editing English / Arabic, name, for, channels (WhatsApp needs
 * Meta's approval), text with {fields}, the no-results rule for patients. Both languages are required; only the five
 * fields are allowed; a WhatsApp text that changes goes back to Meta. → `template-saved`. `failed` keeps the dialog open with what was
 * typed; `waNote` stands under the WhatsApp channel.
 */
export function TemplateDialog({ cur, onSave, onOpenChange, busy, failed, waNote }: { cur?: Template; onSave: (d: TemplateDraft) => void; onOpenChange: (open: boolean) => void; busy?: boolean; failed?: string; waNote?: string }) {
  const { t, locale, l } = useMsgText()
  const [lang, setLang] = React.useState<Lang>(locale === "ar" ? "ar" : "en")
  const [name, setName] = React.useState(cur?.name ?? { en: "", ar: "" })
  const [aud, setAud] = React.useState<Audience>(cur?.audience ?? "patients")
  const [channels, setChannels] = React.useState<TemplateChannel[]>(cur?.channels ?? ["sms"])
  const [text, setText] = React.useState(cur?.text ?? { en: "", ar: "" })
  const [tried, setTried] = React.useState(false)
  const langName = (k: Lang) => (k === "en" ? t("tplDlg.english") : t("tplDlg.arabic"))
  const fieldList = TEMPLATE_FIELDS.join(" ")
  const check = (k: Lang) => {
    const bad = (text[k].match(/\{[^}]*\}/g) ?? []).find((f) => !TEMPLATE_FIELDS.includes(f as never))
    return {
      name: !name[k].trim() ? t("tplDlg.errName", { lang: langName(k) }) : undefined,
      text: !text[k].trim()
        ? t("tplDlg.errText", { lang: langName(k) })
        : aud === "patients" && clinicalContent(text[k])
          ? t("tplDlg.errClinical")
          : bad
            ? t("tplDlg.errField", { field: bad, list: l(fieldList) })
            : undefined,
    }
  }
  const errs = { en: check("en"), ar: check("ar") }
  const chErr = !channels.length ? t("tplDlg.errChannels") : undefined
  const invalid = !!chErr || Object.values(errs.en).some(Boolean) || Object.values(errs.ar).some(Boolean)
  const allowed = AUD_CHANNELS[aud]

  const save = () => {
    setTried(true)
    if (invalid) {
      // Show the language that still has a problem.
      if (Object.values(errs[lang]).every((x) => !x)) setLang(lang === "en" ? "ar" : "en")
      return
    }
    onSave({ name: { en: name.en.trim(), ar: name.ar.trim() }, audience: aud, channels, text: { en: text.en.trim(), ar: text.ar.trim() } })
  }

  const e = tried ? errs[lang] : { name: undefined, text: undefined }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={cur ? t("tplDlg.edit") : t("tplDlg.new")}
      description={t("tplDlg.sub")}
      icon="document-text"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={busy}>
          {t("tplDlg.save")}
        </Button>
      }
    >
      {tried && invalid && <Note tone="destructive">{t("tplDlg.strip")}</Note>}
      {failed && !invalid && <Note tone="destructive">{failed}</Note>}
      <Field label={t("tplDlg.editing")}>
        {(c) => (
          <Segmented
            {...c}
            value={lang}
            onValueChange={setLang}
            options={[
              { value: "en", label: t("tplDlg.english") },
              { value: "ar", label: t("tplDlg.arabic") },
            ]}
          />
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("tplDlg.name")} required error={e.name}>
          <Input dir={lang === "ar" ? "rtl" : "ltr"} value={name[lang]} maxLength={120} onChange={(ev) => setName({ ...name, [lang]: ev.target.value })} />
        </Field>
        <Field label={t("tplDlg.for")}>
          {(c) => (
            <Select
              value={aud}
              onValueChange={(v) => {
                const a = v as Audience
                setAud(a)
                setChannels((cs) => {
                  const keep = cs.filter((x) => AUD_CHANNELS[a].includes(x))
                  return keep.length ? keep : [AUD_CHANNELS[a][0]]
                })
              }}
            >
              <SelectTrigger {...c} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["patients", "partners", "staff"] as Audience[]).map((a) => (
                  <SelectItem key={a} value={a}>
                    {t(`tpl.audience.${a}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-col rounded-[10px] border px-3 py-1.5">
          {allowed.map((c) => {
            const idc = `tpl-ch-${c}`
            return (
              <div key={c} className="flex items-center gap-2 py-1">
                <Checkbox id={idc} checked={channels.includes(c)} onCheckedChange={(v) => setChannels((cs) => (v === true ? [...cs, c] : cs.filter((x) => x !== c)))} />
                <label htmlFor={idc} className="cursor-pointer text-sm text-foreground">
                  {c === "whatsapp" ? (cur?.whatsapp ? t("tplDlg.waEdit") : t("tplDlg.wa")) : t(`tplDlg.${c}`)}
                  {c === "whatsapp" && waNote && <span className="block text-xs text-muted-foreground">{waNote}</span>}
                </label>
              </div>
            )
          })}
        </div>
        {tried && chErr && <p className="text-xs text-destructive">{chErr}</p>}
      </div>
      <Field label={t("tplDlg.text")} required error={e.text} helper={t("tplDlg.fieldsHint", { list: l(fieldList) })}>
        <Textarea dir={lang === "ar" ? "rtl" : "ltr"} value={text[lang]} maxLength={2000} onChange={(ev) => setText({ ...text, [lang]: ev.target.value })} rows={3} />
      </Field>
      {aud === "patients" && (
        <Note tone="warning" icon="lock">
          {t("tplDlg.rule")}
        </Note>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Your signature */

function MockSignatureDialog({ id, onOpenChange }: { id: string; onOpenChange: (open: boolean) => void }) {
  const { t, b, l } = useMsgText()
  const s = useSignatures(SIGNATURES).find((x) => x.id === id) as Signature
  const isMine = s.kind === "user"
  return (
    <SignatureDialog
      title={isMine ? t("sigDlg.title") : b(s.title)}
      description={isMine ? l(STAFF[ME].email ?? "") : b(s.sub)}
      start={{ lines: s.lines, logo: !!s.logo, onReplies: s.onReplies !== false }}
      logoLabel={t("sigDlg.logo")}
      onOpenChange={onOpenChange}
      onSave={(d) => {
        saveSignature(id, d)
        toast.success(t("toasts.signatureSaved"), { description: d.onReplies ? t("toasts.signatureSavedText") : t("toasts.signatureSavedNew") })
        onOpenChange(false)
      }}
    />
  )
}

export type SignatureDraft = { lines: { en: string[]; ar: string[] }; logo: boolean; onReplies: boolean }
const splitLines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean)
/** What the server stores at most. */
const SIG_LINES = 12
const SIG_LINE = 200

/** Overlay · Your signature (Edit signature / Edit on a signature): editing English / Arabic, the text, logo, use on replies. */
export function SignatureDialog({
  title,
  description,
  start: s,
  logoLabel,
  onSave,
  onOpenChange,
  busy,
  failed,
  footerNote,
}: {
  title: string
  description: string
  start: SignatureDraft
  logoLabel: string
  onSave: (d: SignatureDraft) => void
  onOpenChange: (open: boolean) => void
  busy?: boolean
  failed?: string
  footerNote?: string
}) {
  const { t, locale } = useMsgText()
  const [lang, setLang] = React.useState<Lang>(locale === "ar" ? "ar" : "en")
  const [lines, setLines] = React.useState({ en: s.lines.en.join("\n"), ar: s.lines.ar.join("\n") })
  const [logo, setLogo] = React.useState(s.logo)
  const [replies, setReplies] = React.useState(s.onReplies)
  const [tried, setTried] = React.useState(false)
  const err = (k: Lang) => {
    const list = splitLines(lines[k])
    if (!list.length) return t("sigDlg.err", { lang: k === "en" ? t("tplDlg.english") : t("tplDlg.arabic") })
    return list.length > SIG_LINES || list.some((x) => x.length > SIG_LINE) ? t("tplLive.sigLimit", { lines: SIG_LINES, chars: SIG_LINE }) : undefined
  }
  const invalid = !!err("en") || !!err("ar")
  const save = () => {
    setTried(true)
    if (invalid) {
      if (!err(lang)) setLang(lang === "en" ? "ar" : "en")
      return
    }
    onSave({ lines: { en: splitLines(lines.en), ar: splitLines(lines.ar) }, logo, onReplies: replies })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      icon="pen-tool"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={busy}>
          {t("actions.save")}
        </Button>
      }
    >
      {tried && invalid && <Note tone="destructive">{t("sigDlg.strip")}</Note>}
      {failed && !invalid && <Note tone="destructive">{failed}</Note>}
      <Field label={t("sigDlg.editing")}>
        {(c) => (
          <Segmented
            {...c}
            value={lang}
            onValueChange={setLang}
            options={[
              { value: "en", label: t("tplDlg.english") },
              { value: "ar", label: t("tplDlg.arabic") },
            ]}
          />
        )}
      </Field>
      <Field label={t("sigDlg.signature")} error={tried ? err(lang) : undefined}>
        <Textarea dir={lang === "ar" ? "rtl" : "ltr"} value={lines[lang]} onChange={(e) => setLines({ ...lines, [lang]: e.target.value })} rows={3} />
      </Field>
      <div className="flex items-center gap-2">
        <Checkbox id="sig-logo" checked={logo} onCheckedChange={(v) => setLogo(v === true)} />
        <label htmlFor="sig-logo" className="cursor-pointer text-sm text-foreground">
          {logoLabel}
        </label>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="sig-replies" checked={replies} onCheckedChange={(v) => setReplies(v === true)} />
        <label htmlFor="sig-replies" className="cursor-pointer text-sm text-foreground">
          {t("sigDlg.replies")}
        </label>
      </div>
      <Note>
        {t("sigDlg.note")}
        {footerNote && ` · ${footerNote}`}
      </Note>
    </ResponsiveDialog>
  )
}
