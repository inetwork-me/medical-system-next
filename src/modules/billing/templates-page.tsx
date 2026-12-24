"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link, useRouter } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { BILL_TODAY, BILL_USERS, type ContractKind, type ContractTemplate, type TemplateVersion } from "./data"
import { newContractHref, templateEditHref, templatesHref } from "./href"
import { canDraft } from "./roles"
import { currentUser } from "./session"
import { useBillRole } from "./store"
import { NewTemplateView, type NewTemplateValues } from "./template-new-view"
import { clausesOfVersion, createTemplate, duplicateTemplate, newVersion, publishedVersion, useTemplates } from "./templates-store"
import { scrollToPreview, TemplatePreviewView, TemplatesLayout, TemplatesLibraryView, type TemplateFilter } from "./templates-view"
import { useBillText } from "./text"

/** Contract templates in the sample build. The API session uses templates-live. */

/**
 * A library row is one version of a template: the published one, and a draft next to it when one exists
 * ("Provider agreement · CCHI · v2" Published + "… · v3" Draft).
 */
type Row = { t: ContractTemplate; v: TemplateVersion; key: string }
const rowsOf = (list: ContractTemplate[]): Row[] =>
  list.flatMap((t) =>
    t.versions
      .filter((v) => v.status === "published" || v.status === "draft")
      .sort((a, b) => a.version - b.version)
      .map((v) => ({ t, v, key: `${t.id}@${v.version}` }))
  )

/** "Edited 3 Nov · Nora Al-Fahad" — "Edited Today …" for today. */
function useEdited() {
  const t = useTranslations("billing.templates")
  const { b, date } = useBillText()
  return (v: TemplateVersion) => t("edited", { date: v.at === BILL_TODAY ? t("today") : date(v.at).replace(/\s\d{4}$/, ""), name: b(BILL_USERS[v.by].name) })
}

/** The library: search and filter over the sample templates. */
export function TemplatesLibrary({ selected, onSelect }: { selected?: string; onSelect: (key: string) => void }) {
  const { b } = useBillText()
  const edited = useEdited()
  const all = rowsOf(useTemplates())
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<TemplateFilter>("all")
  const q = query.trim().toLowerCase()
  const rows = all.filter((r) => (filter === "all" || r.t.kind === filter) && (!q || r.t.name.en.toLowerCase().includes(q) || r.t.name.ar.includes(query.trim())))
  const count = (f: TemplateFilter) => all.filter((r) => f === "all" || r.t.kind === f).length

  return (
    <TemplatesLibraryView
      rows={rows.map((r) => ({
        key: r.key,
        kind: r.t.kind,
        name: b(r.t.name),
        version: r.v.version,
        edited: edited(r.v),
        clauses: clausesOfVersion(r.t, r.v.version).length,
        used: r.v.status === "published" ? r.t.usedIn : 0,
        published: r.v.status === "published",
      }))}
      counts={{ all: count("all"), staff: count("staff"), partner: count("partner"), insurer: count("insurer") }}
      query={query}
      onQuery={setQuery}
      filter={filter}
      onFilter={setFilter}
      selected={selected}
      onSelect={onSelect}
    />
  )
}

/**
 * The preview, with Use template (New contract with that type, prefilled), New version (version-created) and Duplicate
 * (template-duplicated).
 */
export function TemplatePreview({ rowKey }: { rowKey: string }) {
  const t = useTranslations("billing.templates.preview")
  const tt = useTranslations("billing.templates")
  const { b, date } = useBillText()
  const router = useRouter()
  const role = useBillRole()
  const list = useTemplates()
  const [id, ver] = rowKey.split("@")
  const tpl = list.find((x) => x.id === id)
  if (!tpl) return null
  const v = tpl.versions.find((x) => x.version === Number(ver)) ?? publishedVersion(tpl) ?? tpl.versions[0]
  const owns = canDraft(role, tpl.kind)
  const isPublished = v.status === "published"
  const me = currentUser()?.key ?? "nora"
  const dm = (iso: string) => date(iso).replace(/\s\d{4}$/, "")

  const makeVersion = () => {
    const r = newVersion(tpl.id, me)
    if (!r) return
    if (r.created) toast.success(tt("versionToast", { v: r.version }), { description: tt("versionToastText") })
    else toast.info(tt("versionExists", { v: r.version }), { description: tt("versionExistsText") })
    router.push(templateEditHref(tpl.id, r.version))
  }
  const duplicate = () => {
    const d = duplicateTemplate(tpl.id, me, { en: "(copy)", ar: "(نسخة)" })
    if (!d) return
    toast.success(tt("duplicateToast"), { description: tt("duplicateToastText", { name: b(d.name) }) })
    router.replace(templatesHref(`${d.id}@1`), { scroll: false })
  }

  const statusLine = (x: TemplateVersion) =>
    x.status === "published"
      ? t("published", { date: dm(x.at), name: b(BILL_USERS[x.by].name) })
      : x.status === "draft"
        ? t("started", { date: x.at === BILL_TODAY ? tt("today") : dm(x.at), name: b(BILL_USERS[x.by].name) })
        : x.signedOn
          ? t("signedOn", { n: x.signedOn })
          : t("replaced", { date: date(x.at).replace(/^\d+\s/, "") })

  return (
    <TemplatePreviewView
      p={{
        name: b(tpl.name),
        kind: tpl.kind,
        version: v.version,
        published: isPublished ? dm(v.at) : null,
        languages: tpl.languages,
        centerFirst: tpl.firstSigner === "center",
        used: isPublished ? tpl.usedIn : 0,
        clauses: clausesOfVersion(tpl, v.version).map((c) => b(c)),
        placeholders: tpl.placeholders,
        versions: [...tpl.versions].sort((a, z) => z.version - a.version).map((x) => ({ version: x.version, status: x.status, line: statusLine(x) })),
      }}
      actions={
        owns ? (
          <div className="flex items-center gap-2">
            {isPublished && (
              <Button size="sm" asChild>
                <Link href={newContractHref(tpl.kind, tpl.id)}>
                  <Icon name="add" size={18} />
                  {t("use")}
                </Link>
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={makeVersion}>
              <Icon name="edit-2" size={18} />
              {t("newVersion")}
            </Button>
            <Button size="icon-sm" variant="outline" onClick={duplicate} aria-label={t("duplicate", { name: b(tpl.name) })} className="ms-auto">
              <Icon name="copy" size={18} />
            </Button>
          </div>
        ) : undefined
      }
    />
  )
}

/** Overlay · New template → template-created. */
export function NewTemplateDialog({ onOpenChange, onCreated }: { onOpenChange: (open: boolean) => void; onCreated?: (key: string) => void }) {
  const tt = useTranslations("billing.templates")
  const { b } = useBillText()
  const role = useBillRole()
  const list = useTemplates()
  const kinds = (["staff", "partner", "insurer"] as ContractKind[]).filter((k) => canDraft(role, k))
  // Opens on Partner when the user drafts partner contracts (as drawn), else their first type (HR: Staff).
  const [kind, setKind] = React.useState<ContractKind>(kinds.includes("partner") ? "partner" : (kinds[0] ?? "partner"))
  const sources = list
    .filter((x) => x.kind === kind)
    .map((x) => ({ id: x.id, name: b(x.name), version: (publishedVersion(x) ?? x.versions[0]).version, published: !!publishedVersion(x) }))

  const create = (values: NewTemplateValues) => {
    const tpl = createTemplate(values, currentUser()?.key ?? (kind === "staff" ? "nora" : "abeer"))
    onOpenChange(false)
    toast.success(tt("createdToast"), { description: tt("createdToastText", { name: b(tpl.name) }) })
    onCreated?.(`${tpl.id}@1`)
  }

  return <NewTemplateView kinds={kinds} kind={kind} onKind={setKind} sources={sources} onOpenChange={onOpenChange} onSubmit={create} />
}

/** The page: `?id=partner-reference-lab@3` selects a row, else the first one. */
export function TemplatesPage() {
  const router = useRouter()
  const role = useBillRole()
  const list = useTemplates()
  const params = useSearchParams()
  const rows = rowsOf(list)
  const asked = params.get("id")
  const selected = rows.find((r) => r.key === asked)?.key ?? rows[0]?.key
  const [creating, setCreating] = React.useState(false)
  const previewRef = React.useRef<HTMLDivElement>(null)
  const canCreate = (["staff", "partner", "insurer"] as ContractKind[]).some((k) => canDraft(role, k))

  const select = (key: string) => {
    router.replace(templatesHref(key), { scroll: false })
    scrollToPreview(previewRef)
  }

  return (
    <>
      <TemplatesLayout
        onNew={canCreate ? () => setCreating(true) : undefined}
        library={<TemplatesLibrary selected={selected} onSelect={select} />}
        preview={selected && <TemplatePreview rowKey={selected} />}
        previewRef={previewRef}
      />
      {creating && <NewTemplateDialog onOpenChange={setCreating} onCreated={(k) => router.replace(templatesHref(k), { scroll: false })} />}
    </>
  )
}
