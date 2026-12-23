"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { Bi } from "@/lib/mock/bi"
import { readOrgBranding, subscribeOrgBranding } from "@/lib/org"
import { holdsPermission } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { createMsgTemplate, saveMsgSignature, updateMsgTemplate, type ApiMsgSignature, type ApiMsgTemplate } from "@/lib/api"
import { MessagesFrame } from "./frame"
import { LoadFailed } from "./inbox-live-parts"
import { MsgCard, useMsgText } from "./parts"
import { Fields, Preview, SignatureDialog, SignaturesCard, TemplateDialog, TemplatesCard, TemplatesLayout, type AudienceFilter, type SignatureDraft, type SignatureItem, type TemplateDraft } from "./templates"
import { useSignaturesData, useTemplatesData } from "./templates-live-data"
import type { Template } from "./types"

/*
 * Messages > Templates and signatures on the API (MSG-03). Meta, SMS and mail are not connected: a WhatsApp text is stored as waiting for
 * approval, and every text that speaks of approval or of sending carries "Third-party service, not connected yet" (D49).
 */

type Dialog = null | { kind: "template"; row?: ApiMsgTemplate } | { kind: "signature"; row: ApiMsgSignature }

const PERM = { manage: "messages.template.manage", signature: "messages.signature.edit" }
const EMPTY: Bi = { en: "", ar: "" }

const toTemplate = (r: ApiMsgTemplate): Template => ({
  id: String(r.id),
  name: { en: r.name_en, ar: r.name_ar },
  audience: r.audience,
  channels: r.channels,
  text: { en: r.text_en, ar: r.text_ar },
  used: r.used,
  // "Approved by Meta {date}" needs its date.
  whatsapp: r.whatsapp ? (r.whatsapp.state === "approved" && r.whatsapp.approved_on ? { state: "approved", on: r.whatsapp.approved_on } : { state: "pending" }) : undefined,
  auto: r.auto ?? undefined,
  replies: r.replies ?? undefined,
})

/** The hospital's own name and short name (D103). */
function useCentre() {
  const branding = React.useSyncExternalStore(subscribeOrgBranding, readOrgBranding, () => null)
  return { name: branding?.name ?? EMPTY, short: branding?.short ?? EMPTY }
}

function useDebounced(value: string, ms: number) {
  const [late, setLate] = React.useState(value)
  React.useEffect(() => {
    const id = setTimeout(() => setLate(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return late
}

export function LiveTemplatesTab() {
  // The frame decides who may open the tab; nothing is read for the others.
  return holdsPermission("messages.template.read") ? <Page /> : <MessagesFrame tab="templates" />
}

function Page() {
  const t = useTranslations("messages")
  const [dialog, setDialog] = React.useState<Dialog>(null)
  const [q, setQ] = React.useState("")
  const [f, setF] = React.useState<AudienceFilter>("all")
  const [sel, setSel] = React.useState<ApiMsgTemplate | null>(null)
  const templates = useTemplatesData(f, useDebounced(q.trim(), 120))
  const signatures = useSignaturesData()
  const centre = useCentre()
  const off = useTranslations("common")("availability.thirdParty")
  const canManage = holdsPermission(PERM.manage)
  const canSign = holdsPermission(PERM.signature)

  const { state } = templates
  const rows = state?.rows ?? []
  // Nothing pressed yet: the first template, as drawn.
  const row = sel ?? rows[0]
  const current = row && toTemplate(row)
  const rowOf = (x: Template) => rows.find((r) => String(r.id) === x.id)
  const mine = signatures.rows?.find((s) => s.id === "me")
  const close = (o: boolean) => !o && setDialog(null)

  const saved = (next: ApiMsgTemplate, before?: ApiMsgTemplate) => {
    if (sel?.id === next.id) setSel(next)
    // A new template, or one that moved to another group, changes the order and the counts.
    if (before && before.audience === next.audience) templates.replace(next)
    else templates.reload()
  }

  const actions = (
    <>
      {canSign && (
        <Button variant="outline" disabled={!mine} onClick={() => mine && setDialog({ kind: "signature", row: mine })}>
          <Icon name="pen-tool" size={18} />
          {t("actions.editSignature")}
        </Button>
      )}
      {canManage && (
        <Button onClick={() => setDialog({ kind: "template" })}>
          <Icon name="add" size={18} />
          {t("actions.newTemplate")}
        </Button>
      )}
    </>
  )

  return (
    <MessagesFrame tab="templates" actions={actions}>
      <TemplatesLayout
        list={
          <TemplatesCard
            list={rows.map(toTemplate)}
            count={(k) => state?.counts[k] ?? 0}
            q={q}
            onSearch={setQ}
            f={f}
            onFilter={setF}
            sel={current?.id}
            onSelect={(x) => setSel(rowOf(x) ?? null)}
            onEdit={canManage ? (x) => setDialog({ kind: "template", row: rowOf(x) }) : undefined}
            busy={templates.busy}
            waNote={off}
            state={templates.failed ? <LoadFailed title={t("tplLive.loadFailed")} onRetry={templates.reload} /> : state ? undefined : <Rows n={6} />}
            footer={state && state.total > rows.length ? <More shown={rows.length} total={state.total} more={state.more} onMore={templates.loadMore} /> : undefined}
          />
        }
        preview={
          current ? (
            <>
              <Preview t={current} centre={centre.name} note={current.audience === "staff" ? undefined : off} />
              <Fields t={current} />
            </>
          ) : state || templates.failed ? null : (
            <MsgCard>
              <Rows n={4} />
            </MsgCard>
          )
        }
        signatures={<Signatures data={signatures} canSign={canSign} note={off} onEdit={(s) => setDialog({ kind: "signature", row: s })} />}
      />
      {dialog?.kind === "template" && <EditTemplate row={dialog.row} note={off} onSaved={saved} onOpenChange={close} />}
      {dialog?.kind === "signature" && <EditSignature row={dialog.row} short={centre.short} note={off} onSaved={signatures.replace} onOpenChange={close} />}
    </MessagesFrame>
  )
}

function Rows({ n }: { n: number }) {
  return (
    <div aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <SkeletonRow key={i} cells={[180, 90]} className="py-2" />
      ))}
    </div>
  )
}

/** "Showing 25 of 40 templates" and Show more, until a pager is drawn (D34). */
function More({ shown, total, more, onMore }: { shown: number; total: number; more: "idle" | "busy" | "failed"; onMore: () => void }) {
  const t = useTranslations("messages")
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground" role={more === "failed" ? "alert" : undefined}>
        {more === "failed" ? t("tplLive.moreFailed") : t("tplLive.showing", { shown, total })}
      </span>
      <Button variant="outline" size="sm" disabled={more === "busy"} onClick={onMore}>
        {more === "failed" ? t("actions.tryAgain") : t("tplLive.showMore")}
      </Button>
    </div>
  )
}

function Signatures({ data, canSign, note, onEdit }: { data: ReturnType<typeof useSignaturesData>; canSign: boolean; note: string; onEdit: (s: ApiMsgSignature) => void }) {
  const { t, b, l } = useMsgText()
  const items = (data.rows ?? []).map((s): SignatureItem => {
    const canEdit = canSign && s.can_edit
    const address = s.address ?? ""
    return {
      id: s.id,
      name: s.kind === "user" ? t("sig.yours") : s.kind === "branch" ? t("tplLive.footer") : b(s.title ?? EMPTY),
      sub: s.kind === "branch" ? t("tplLive.footerSub") : s.kind === "mailbox" && s.can_edit ? t("sig.manage", { box: address }) : l(address),
      lines: { en: s.lines_en, ar: s.lines_ar },
      locked: s.locked,
      canEdit,
      // "Added to all outside mail": there is no outside mail yet.
      note: s.kind === "branch" ? note : undefined,
    }
  })
  const state = data.failed ? <LoadFailed title={t("tplLive.sigFailed")} onRetry={data.reload} /> : data.rows ? undefined : <Rows n={3} />
  const edit = (id: string) => {
    const s = data.rows?.find((x) => x.id === id)
    if (s) onEdit(s)
  }
  return <SignaturesCard items={data.failed ? [] : items} state={state} onEdit={edit} />
}

/** New template / Edit: the shared dialog, saved on the server. A failed save keeps the dialog open with what was typed. */
function EditTemplate({ row, note, onSaved, onOpenChange }: { row?: ApiMsgTemplate; note: string; onSaved: (next: ApiMsgTemplate, before?: ApiMsgTemplate) => void; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("messages")
  const [state, setState] = React.useState<"idle" | "busy" | "failed">("idle")
  const save = (d: TemplateDraft) => {
    setState("busy")
    const body = { name_en: d.name.en, name_ar: d.name.ar, audience: d.audience, channels: d.channels, text_en: d.text.en, text_ar: d.text.ar }
    ;(row ? updateMsgTemplate(row.id, body) : createMsgTemplate(body)).then(
      ({ data }) => {
        onSaved(data, row)
        // A chat template needs no outside service; the others do before anything is sent.
        const said = data.whatsapp?.state === "pending" ? t("toasts.templateSavedWa") : t("toasts.templateSavedReady")
        toast.success(t("toasts.templateSaved"), { description: data.audience === "staff" ? said : `${said} · ${note}` })
        onOpenChange(false)
      },
      () => setState("failed")
    )
  }
  return <TemplateDialog cur={row && toTemplate(row)} onSave={save} onOpenChange={onOpenChange} busy={state === "busy"} failed={state === "failed" ? t("tplLive.saveFailed") : undefined} waNote={note} />
}

function EditSignature({ row, short, note, onSaved, onOpenChange }: { row: ApiMsgSignature; short: Bi; note: string; onSaved: (s: ApiMsgSignature) => void; onOpenChange: (open: boolean) => void }) {
  const { t, b, l, locale } = useMsgText()
  const [state, setState] = React.useState<"idle" | "busy" | "failed">("idle")
  const name = locale === "ar" ? short.ar : short.en
  const address = row.address ?? ""
  const save = (d: SignatureDraft) => {
    setState("busy")
    saveMsgSignature(row.id, { lines_en: d.lines.en, lines_ar: d.lines.ar, logo: d.logo, on_replies: d.onReplies }).then(
      ({ data }) => {
        onSaved(data)
        toast.success(t("toasts.signatureSaved"), { description: `${data.on_replies ? t("toasts.signatureSavedText") : t("toasts.signatureSavedNew")} · ${note}` })
        onOpenChange(false)
      },
      () => setState("failed")
    )
  }
  return (
    <SignatureDialog
      title={row.kind === "user" ? t("sigDlg.title") : b(row.title ?? EMPTY)}
      description={row.kind === "user" ? l(address) : t("sig.manage", { box: address })}
      start={{ lines: { en: row.lines_en, ar: row.lines_ar }, logo: row.logo, onReplies: row.on_replies }}
      logoLabel={name ? t("tplLive.logoOf", { name }) : t("tplLive.logo")}
      onSave={save}
      onOpenChange={onOpenChange}
      busy={state === "busy"}
      failed={state === "failed" ? t("tplLive.sigSaveFailed") : undefined}
      footerNote={note}
    />
  )
}
