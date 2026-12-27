"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { useRouter } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { BILL_NOW, INSERTABLE, type ContractTemplate } from "./data"
import { AddClausesDialog } from "./contract-dialogs"
import { templatesHref } from "./href"
import { canDraft } from "./roles"
import { useBillRole, useContracts } from "./store"
import { ClauseEditorView, PublishTemplateView, TemplateEditorBody, TemplateEditorFrame, TemplateEditorNotFound, useClauseEditing, useMinutesSince } from "./template-editor-view"
import { changesFrom, publishedVersion, publishTemplate, saveTemplateDraft, useTemplates, versionClauses, type TemplateChange } from "./templates-store"
import { useBillText } from "./text"

export { TemplateClausesList } from "./template-editor-view"

/** The clause editor with the sample blanks of the template's type. */
export function ClauseEditor({ tpl, ...props }: { tpl: ContractTemplate } & Omit<React.ComponentProps<typeof ClauseEditorView>, "blanks">) {
  return <ClauseEditorView blanks={INSERTABLE[tpl.kind]} {...props} />
}

/** The publish dialog with the figures of the sample contracts. */
export function PublishTemplateDialog({
  tpl,
  ...props
}: {
  tpl: ContractTemplate
  version: number
  changes: TemplateChange[]
  onOpenChange: (open: boolean) => void
  onPublish: (email: boolean) => void
}) {
  const { b } = useBillText()
  const contracts = useContracts()
  const current = publishedVersion(tpl)
  return (
    <PublishTemplateView
      {...props}
      name={b(tpl.name)}
      current={
        current
          ? { version: current.version, signed: tpl.usedIn, drafts: contracts.filter((c) => c.template === tpl.id && c.templateVersion === current.version && !c.sent).length }
          : null
      }
    />
  )
}

/**
 * Template editor (New version in the template preview): header "Reference lab services · draft v4" with Save draft and
 * Publish (mobile: fixed action bar); the clause list (300) beside the clause editor; tablet and mobile stacked.
 * A published or archived version opens read-only. The finance manager owns the Partner and Insurer templates.
 */
export function TemplateEditorPage() {
  const t = useTranslations("billing.templateEditor")
  const { b } = useBillText()
  const router = useRouter()
  const role = useBillRole()
  const params = useSearchParams()
  const list = useTemplates()
  const tpl = list.find((x) => x.id === params.get("id"))
  const version = Number(params.get("v"))
  const v = tpl?.versions.find((x) => x.version === version)
  const stored = React.useMemo(() => (tpl && v ? versionClauses(tpl, v.version) : []), [tpl, v])
  const edit = useClauseEditing(stored)
  const [adding, setAdding] = React.useState(false)
  const [publishing, setPublishing] = React.useState(false)
  const minutes = useMinutesSince()

  if (!tpl || !v) return <TemplateEditorNotFound />

  const readOnly = v.status !== "draft" || !canDraft(role, tpl.kind)
  const baseVersion = v.basedOn
  const base = baseVersion != null ? versionClauses(tpl, baseVersion) : []
  const changes = baseVersion != null ? changesFrom(base, edit.clauses) : []
  // "saved 2 min ago" from the draft's save time (this session).
  const savedText = () => {
    if (!v.savedAt) return t("status.notSaved")
    const min = minutes(v.savedAt)
    return min < 1 ? t("status.savedNow") : t("status.savedAgo", { n: min })
  }

  const saveDraft = () => {
    if (!edit.check()) return
    saveTemplateDraft(tpl.id, v.version, edit.clauses, new Date().toISOString())
    edit.saved(edit.edited)
    toast.success(t("savedToast"), { description: baseVersion ? t("savedToastText", { v: baseVersion }) : t("savedToastTextNew") })
  }
  const askPublish = () => {
    if (edit.check()) setPublishing(true)
  }
  const publish = () => {
    // The demo's clock (BILL_NOW) dates the published version, like every other record in Billing.
    publishTemplate(tpl.id, v.version, edit.clauses, BILL_NOW)
    edit.saved(edit.edited)
    setPublishing(false)
    toast.success(t("publishedToast", { v: v.version }), { description: t("publishedToastText") })
    router.push(templatesHref(`${tpl.id}@${v.version}`))
  }

  const saved = edit.dirty ? t("status.unsaved") : savedText()
  const status = readOnly
    ? t(v.status === "draft" ? "status.readOnlyDraft" : "status.readOnly", { v: v.version, name: b(tpl.name) })
    : baseVersion != null
      ? t("status.draft", { v: v.version, name: b(tpl.name), base: baseVersion, saved })
      : t("status.draftNew", { v: v.version, name: b(tpl.name), saved })

  return (
    <>
      <TemplateEditorFrame
        title={t(v.status === "draft" ? "titleDraft" : "titleVersion", { name: b(tpl.name), v: v.version })}
        back={templatesHref(`${tpl.id}@${v.version}`)}
        actions={
          readOnly ? undefined : (
            <>
              <Button variant="outline" onClick={saveDraft} className="max-md:flex-1">
                {t("save")}
              </Button>
              <Button onClick={askPublish} className="max-md:flex-1">
                <Icon name="send-2" size={18} />
                {t("publishBtn")}
              </Button>
            </>
          )
        }
      >
        <TemplateEditorBody edit={edit} blanks={INSERTABLE[tpl.kind]} version={v.version} changes={changes} baseVersion={baseVersion} status={status} onAdd={() => setAdding(true)} readOnly={readOnly} />
      </TemplateEditorFrame>
      {adding && <AddClausesDialog have={edit.clauses.map((c) => c.key)} onOpenChange={setAdding} onAdd={edit.add} />}
      {publishing && <PublishTemplateDialog tpl={tpl} version={v.version} changes={changes} onOpenChange={setPublishing} onPublish={publish} />}
    </>
  )
}
