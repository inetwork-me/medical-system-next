"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { changesFrom, type TemplateClause } from "@/lib/contract-templates/engine"
import { holdsPermission } from "@/lib/permissions"
import {
  ApiError,
  getContractTemplateVersion,
  publishContractTemplateVersion,
  saveContractTemplateVersion,
  type ApiContractTemplateClause,
  type ApiContractTemplateVersion,
  type ContractTemplateClauseInput,
} from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { AddClausesView } from "./add-clauses-view"
import { useClauseLibrary } from "./clause-library-live"
import { templatesHref } from "./href"
import { PublishTemplateView, TemplateEditorBody, TemplateEditorFrame, TemplateEditorNotFound, useClauseEditing, useMinutesSince } from "./template-editor-view"
import { draftableKinds, parseTemplateKey, templateKey } from "./templates-rules"

const toClause = (c: ApiContractTemplateClause): TemplateClause => ({ key: c.key, title: c.title, text: c.text, locked: c.locked, isNew: c.is_new, showChanges: c.show_changes })
const toInput = (c: TemplateClause): ContractTemplateClauseInput => ({ key: c.key, title: c.title, text: c.text, locked: c.locked, show_changes: !!c.showChanges })

/** The version in the address. `missing` when there is none like it. */
function useVersion(key: string | null) {
  const [state, setState] = React.useState<{ key: string; data: ApiContractTemplateVersion | null; missing: boolean } | null>(null)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    const k = parseTemplateKey(key)
    if (!key || !k) return
    const c = new AbortController()
    getContractTemplateVersion(k.id, k.version, c.signal).then(
      (res) => {
        if (!c.signal.aborted) setState({ key, data: res.data, missing: false })
      },
      (e: unknown) => {
        if (!c.signal.aborted) setState({ key, data: null, missing: e instanceof ApiError && e.status === 404 })
      }
    )
    return () => c.abort()
  }, [key, tick])

  const shown = state && state.key === key ? state : null
  return {
    data: shown?.data ?? null,
    missing: shown?.missing ?? false,
    failed: shown !== null && shown.data === null && !shown.missing,
    set: (data: ApiContractTemplateVersion) => setState({ key: templateKey(data.id, data.version), data, missing: false }),
    reload: () => {
      setState(null)
      setTick((n) => n + 1)
    },
  }
}

function Editor({ v, onVersion, onStale }: { v: ApiContractTemplateVersion; onVersion: (v: ApiContractTemplateVersion) => void; onStale: () => void }) {
  const t = useTranslations("billing.templateEditor")
  const tl = useTranslations("billing.templateEditor.live")
  const ta = useTranslations("common.availability")
  const tc = useTranslations("billing.newContract.addClauses")
  const ar = useLocale() === "ar"
  const dates = useDates()
  const router = useRouter()
  const minutes = useMinutesSince()
  const stored = React.useMemo(() => v.clauses.map(toClause), [v])
  const base = React.useMemo(() => v.base_clauses.map(toClause), [v])
  const edit = useClauseEditing(stored)
  const [adding, setAdding] = React.useState(false)
  const [publishing, setPublishing] = React.useState(false)
  const [noClauses, setNoClauses] = React.useState(false)
  const [busy, setBusy] = React.useState<"save" | "publish" | null>(null)
  const library = useClauseLibrary(v.kind, adding)

  const name = ar ? v.name.ar : v.name.en
  const readOnly = v.status !== "draft" || !draftableKinds(holdsPermission).includes(v.kind)
  const mayPublish = !readOnly && holdsPermission("billing.templates.publish")
  const baseVersion = v.status === "draft" ? (v.based_on ?? undefined) : undefined
  const changes = baseVersion !== undefined ? changesFrom(base, edit.clauses) : []

  /** What a refused save or publish says: someone else published the draft meanwhile (409), or a failure to try again. */
  const refused = (e: unknown, title: string, again: () => void) => {
    if (e instanceof ApiError && e.status === 401) return
    if (e instanceof ApiError && e.status === 409) {
      toast.warning(tl("stale"), { description: tl("staleText") })
      onStale()
      return
    }
    toast.error(title, { description: tl("errorText"), retry: again })
  }

  const save = async () => {
    if (busy || !edit.check()) return
    const sent = edit.edited
    setBusy("save")
    try {
      const { data } = await saveContractTemplateVersion(v.id, v.version, edit.clauses.map(toInput))
      onVersion(data)
      edit.saved(sent)
      toast.success(t("savedToast"), { description: baseVersion !== undefined ? t("savedToastText", { v: baseVersion }) : t("savedToastTextNew") })
    } catch (e) {
      refused(e, tl("saveFailed"), () => void latest.current.save())
    } finally {
      setBusy(null)
    }
  }
  const askPublish = () => {
    if (!edit.check()) return
    setNoClauses(edit.clauses.length === 0)
    if (edit.clauses.length) setPublishing(true)
  }
  const publish = async (email: boolean) => {
    if (busy || !edit.check()) return
    setBusy("publish")
    try {
      await publishContractTemplateVersion(v.id, v.version, { email, clauses: edit.dirty ? edit.clauses.map(toInput) : null })
      setPublishing(false)
      toast.success(t("publishedToast", { v: v.version }), { description: t("publishedToastText") })
      router.push(templatesHref(templateKey(v.id, v.version)))
    } catch (e) {
      setBusy(null)
      refused(e, tl("publishFailed"), () => void latest.current.publish(email))
    }
  }
  // Try again in a toast sends what is on the screen then, not what it was when the request failed.
  const latest = React.useRef({ save, publish })
  React.useEffect(() => {
    latest.current = { save, publish }
  })

  const savedText = () => {
    if (!v.saved_at) return t("status.notSaved")
    const min = minutes(v.saved_at)
    if (min < 1) return t("status.savedNow")
    return min < 60 ? t("status.savedAgo", { n: min }) : tl("savedOn", { date: dates.dayMonth(new Date(v.saved_at)) })
  }
  const saved = edit.dirty ? t("status.unsaved") : savedText()
  const status = readOnly
    ? t(v.status === "draft" ? "status.readOnlyDraft" : "status.readOnly", { v: v.version, name })
    : baseVersion !== undefined
      ? t("status.draft", { v: v.version, name, base: baseVersion, saved })
      : t("status.draftNew", { v: v.version, name, saved })

  return (
    <>
      <TemplateEditorFrame
        title={t(v.status === "draft" ? "titleDraft" : "titleVersion", { name, v: v.version })}
        back={templatesHref(templateKey(v.id, v.version))}
        actions={
          readOnly ? undefined : (
            <>
              <Button variant="outline" onClick={() => void save()} loading={busy === "save"} disabled={busy !== null} className="max-md:flex-1">
                {t("save")}
              </Button>
              {mayPublish && (
                <Button onClick={askPublish} disabled={busy !== null} className="max-md:flex-1">
                  <Icon name="send-2" size={18} />
                  {t("publishBtn")}
                </Button>
              )}
            </>
          )
        }
      >
        <TemplateEditorBody
          edit={edit}
          error={noClauses && !edit.clauses.length ? tl("noClauses") : undefined}
          blanks={v.blanks}
          version={v.version}
          changes={changes}
          baseVersion={baseVersion}
          status={status}
          onAdd={() => setAdding(true)}
          readOnly={readOnly}
          showChangesNote={ta("notAvailable")}
        />
      </TemplateEditorFrame>
      {adding && (
        <AddClausesView
          library={library.data?.library ?? null}
          loadError={
            library.failed ? (
              <>
                {tl("libraryFailed")}
                <Button variant="outline" size="sm" onClick={library.reload}>
                  {tl("retry")}
                </Button>
              </>
            ) : undefined
          }
          have={edit.clauses.map((c) => c.key)}
          takenText={tc("inTemplate")}
          onOpenChange={setAdding}
          onAdd={edit.add}
        />
      )}
      {publishing && (
        <PublishTemplateView
          name={name}
          version={v.version}
          changes={changes}
          current={v.current}
          draftsNote={ta("notAvailable")}
          emailNote={ta("thirdParty")}
          busy={busy === "publish"}
          onOpenChange={(open) => {
            if (busy === null) setPublishing(open)
          }}
          onPublish={(email) => void publish(email)}
        />
      )}
    </>
  )
}

/**
 * Template editor on the real API (`?id=12&v=4`), for who holds `billing.templates.view`. One request opens it; the clause library is asked for when the
 * Add dialog opens. Only a draft of a type the user drafts can be changed, and Publish needs `billing.templates.publish`.
 */
export function TemplateEditorLive() {
  const t = useTranslations("billing.templateEditor")
  const tl = useTranslations("billing.templateEditor.live")
  const tf = useTranslations("billing.frame")
  const params = useSearchParams()
  const allowed = holdsPermission("billing.templates.view")
  const asked = `${params.get("id") ?? ""}@${params.get("v") ?? ""}`
  const valid = parseTemplateKey(asked) !== null
  const version = useVersion(allowed && valid ? asked : null)

  if (!allowed)
    return (
      <TemplateEditorFrame title={t("mobileTitle")} back={templatesHref()}>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="lock" title={tf("noAccess")} description={tf("noAccessText")} className="py-16" />
        </div>
      </TemplateEditorFrame>
    )
  if (!valid || version.missing) return <TemplateEditorNotFound />
  if (version.data) return <Editor key={asked} v={version.data} onVersion={version.set} onStale={version.reload} />
  return (
    <TemplateEditorFrame title={t("mobileTitle")} back={templatesHref()}>
      {version.failed ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="note-2"
            title={tl("errorTitle")}
            description={tl("errorText")}
            className="py-16"
            actions={
              <Button variant="outline" onClick={version.reload}>
                {tl("retry")}
              </Button>
            }
          />
        </div>
      ) : (
        <div role="status" aria-busy className="grid gap-4 md:gap-6 xl:grid-cols-[300px_minmax(0,1fr)] xl:items-start">
          <Skeleton className="h-96 w-full rounded-xl" />
          <div className="flex flex-col gap-4">
            <Skeleton className="h-11 w-full rounded-lg" />
            <Skeleton className="h-96 w-full rounded-xl" />
          </div>
        </div>
      )}
    </TemplateEditorFrame>
  )
}
