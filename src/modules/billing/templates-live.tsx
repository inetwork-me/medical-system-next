"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { holdsPermission } from "@/lib/permissions"
import {
  ApiError,
  createContractTemplate,
  createContractTemplateVersion,
  duplicateContractTemplate,
  getContractTemplateVersion,
  listContractTemplates,
  type ApiContractTemplateFilter,
  type ApiContractTemplateKind,
  type ApiContractTemplateList,
  type ApiContractTemplateRow,
  type ApiContractTemplateVersion,
  type ApiContractTemplateVersionLine,
} from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { templatesHref } from "./href"
import { NewTemplateView, type NewTemplateValues } from "./template-new-view"
import { appendTemplateRows, draftableKinds, parseTemplateKey, templateKey, templateSources } from "./templates-rules"
import { scrollToPreview, TemplatePreviewView, TemplatesLayout, TemplatesLibraryView } from "./templates-view"

const useNamed = () => {
  const ar = useLocale() === "ar"
  return (n: { en: string; ar: string }) => (ar ? n.ar : n.en)
}

/** "3 Nov", or "Today" (the day in Riyadh). */
function useDay() {
  const t = useTranslations("billing.templates")
  const dates = useDates()
  return (iso: string) => (iso === riyadhToday() ? t("today") : dates.dayMonth(iso))
}

const signedOut = (e: unknown) => e instanceof ApiError && e.status === 401

/* ------------------------------------------------------------------ data */

type View = { rows: ApiContractTemplateRow[]; total: number; page: number; lastPage: number }

/**
 * Page 1 for a type and a search (the search waits 250 ms after the last key), then "Show more" appends the next page. A newer request cancels the older
 * one. `first` is the first row of the whole library: the one shown when the address names none.
 */
function useTemplateList(allowed: boolean, kind: ApiContractTemplateFilter, term: string) {
  const [view, setView] = React.useState<View>({ rows: [], total: 0, page: 0, lastPage: 0 })
  const [counts, setCounts] = React.useState<ApiContractTemplateList["meta"]["counts"] | null>(null)
  const [first, setFirst] = React.useState<string | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [more, setMore] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    if (!allowed) return
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    const timer = window.setTimeout(
      () => {
        setPhase((p) => (p === "ready" ? p : "loading"))
        listContractTemplates({ kind, q: term, page: 1 }, c.signal).then(
          (res) => {
            if (c.signal.aborted) return
            const top = res.data[0]
            setView({ rows: res.data, total: res.meta.total, page: res.meta.page, lastPage: res.meta.last_page })
            setCounts(res.meta.counts)
            if (top) setFirst((f) => f ?? templateKey(top.id, top.version))
            setMore(false)
            setMoreFailed(false)
            setPhase("ready")
          },
          () => {
            if (!c.signal.aborted) setPhase("error")
          }
        )
      },
      term ? 250 : 0
    )
    return () => {
      window.clearTimeout(timer)
      ctl.current?.abort()
      c.abort()
    }
  }, [allowed, kind, term, tick])

  const showMore = () => {
    if (more || view.page >= view.lastPage) return
    const c = new AbortController()
    ctl.current = c
    setMore(true)
    setMoreFailed(false)
    listContractTemplates({ kind, q: term, page: view.page + 1 }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => ({ rows: appendTemplateRows(v.rows, res.data), total: res.meta.total, page: res.meta.page, lastPage: res.meta.last_page }))
        setMore(false)
      },
      () => {
        if (c.signal.aborted) return
        setMore(false)
        setMoreFailed(true)
      }
    )
  }

  return { view, counts, first, phase, more, moreFailed, showMore, reload: () => setTick((n) => n + 1) }
}

/** The version on the right. A version that is gone (or archived: the library lists none) goes to `onMissing`. */
function useTemplateVersion(key: string | null, onMissing: (key: string) => void) {
  const [state, setState] = React.useState<{ key: string; data: ApiContractTemplateVersion | null } | null>(null)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    const k = parseTemplateKey(key)
    if (!key || !k) return
    const c = new AbortController()
    getContractTemplateVersion(k.id, k.version, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        const archived = res.data.status === "archived"
        setState({ key, data: archived ? null : res.data })
        if (archived) onMissing(key)
      },
      (e: unknown) => {
        if (c.signal.aborted) return
        setState({ key, data: null })
        if (e instanceof ApiError && e.status === 404) onMissing(key)
      }
    )
    return () => c.abort()
  }, [key, tick, onMissing])

  const shown = state && state.key === key ? state : null
  return {
    data: shown?.data ?? null,
    failed: shown !== null && shown.data === null,
    reload: () => {
      setState(null)
      setTick((n) => n + 1)
    },
  }
}

/* ------------------------------------------------------------------ preview */

/** The preview's actions, for who may draft the type. Use template waits for New contract to be on the API (D49). */
function PreviewActions({ v, name, onVersion, onDuplicated }: { v: ApiContractTemplateVersion; name: string; onVersion: (key: string) => void; onDuplicated: (key: string) => void }) {
  const t = useTranslations("billing.templates.preview")
  const tt = useTranslations("billing.templates")
  const tl = useTranslations("billing.templates.live")
  const na = useTranslations("common.availability")("notAvailable")
  const [busy, setBusy] = React.useState<"version" | "duplicate" | null>(null)

  const makeVersion = async () => {
    setBusy("version")
    try {
      const { data } = await createContractTemplateVersion(v.id)
      // Both texts send the reader to the editor, which is not on the API yet: the wording stays and says so (D49).
      if (data.created) toast.success(tt("versionToast", { v: data.version }), { description: `${tt("versionToastText")} · ${na}` })
      else toast.info(tt("versionExists", { v: data.version }), { description: `${tt("versionExistsText")} · ${na}` })
      onVersion(templateKey(data.id, data.version))
    } catch (e) {
      if (!signedOut(e)) toast.error(tl("versionFailed"), { description: tl("errorText"), retry: () => void makeVersion() })
    } finally {
      setBusy(null)
    }
  }
  const duplicate = async () => {
    setBusy("duplicate")
    try {
      const { data } = await duplicateContractTemplate(v.id)
      toast.success(tt("duplicateToast"), { description: `${tt("duplicateToastText")} · ${na}` })
      onDuplicated(templateKey(data.id, data.version))
    } catch (e) {
      if (!signedOut(e)) toast.error(tl("duplicateFailed"), { description: tl("errorText"), retry: () => void duplicate() })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex items-start gap-2">
      {v.status === "published" && (
        <Unavailable reason="notAvailable" align="start">
          <Button size="sm" disabled>
            <Icon name="add" size={18} />
            {t("use")}
          </Button>
        </Unavailable>
      )}
      <Button size="sm" variant="outline" onClick={() => void makeVersion()} loading={busy === "version"} disabled={busy !== null}>
        <Icon name="edit-2" size={18} />
        {t("newVersion")}
      </Button>
      <Button size="icon-sm" variant="outline" onClick={() => void duplicate()} loading={busy === "duplicate"} disabled={busy !== null} aria-label={t("duplicate", { name })} className="ms-auto">
        <Icon name="copy" size={18} />
      </Button>
    </div>
  )
}

function Preview({ v, mayDraft, onVersion, onDuplicated }: { v: ApiContractTemplateVersion; mayDraft: boolean; onVersion: (key: string) => void; onDuplicated: (key: string) => void }) {
  const t = useTranslations("billing.templates.preview")
  const na = useTranslations("common.availability")("notAvailable")
  const named = useNamed()
  const day = useDay()
  const dates = useDates()
  const line = (x: ApiContractTemplateVersionLine) =>
    x.status === "published"
      ? t("published", { date: dates.dayMonth(x.at), name: x.by ?? "—" })
      : x.status === "draft"
        ? t("started", { date: day(x.at), name: x.by ?? "—" })
        : x.signed_on
          ? t("signedOn", { n: x.signed_on })
          : t("replaced", { date: dates.monthYear(x.at) })

  return (
    <TemplatePreviewView
      p={{
        name: named(v.name),
        kind: v.kind,
        version: v.version,
        published: v.status === "published" ? dates.dayMonth(v.at) : null,
        languages: v.languages,
        centerFirst: v.first_signer === "center",
        used: v.used,
        clauses: v.clauses.map((c) => named(c.title)),
        placeholders: v.placeholders,
        versions: v.versions.map((x) => ({ version: x.version, status: x.status, line: line(x) })),
      }}
      noClauses={`${t("noClauses")} · ${na}`}
      actions={mayDraft ? <PreviewActions v={v} name={named(v.name)} onVersion={onVersion} onDuplicated={onDuplicated} /> : undefined}
    />
  )
}

/* ------------------------------------------------------------------ new template */

/** Every template of a type, for "Start from". */
async function loadSources(kind: ApiContractTemplateKind, signal: AbortSignal) {
  const rows: ApiContractTemplateRow[] = []
  for (let page = 1, last = 1; page <= last; page++) {
    const res = await listContractTemplates({ kind, q: "", page }, signal)
    rows.push(...res.data)
    last = res.meta.last_page
  }
  return templateSources(rows)
}

function NewTemplateLive({ kinds, onOpenChange, onCreated }: { kinds: ApiContractTemplateKind[]; onOpenChange: (open: boolean) => void; onCreated: (key: string) => void }) {
  const tt = useTranslations("billing.templates")
  const tl = useTranslations("billing.templates.live")
  const na = useTranslations("common.availability")("notAvailable")
  const named = useNamed()
  // Opens on Partner when the user drafts partner contracts (as drawn), else their first type (HR: Staff).
  const [kind, setKind] = React.useState<ApiContractTemplateKind>(kinds.includes("partner") ? "partner" : kinds[0])
  const [found, setFound] = React.useState<{ kind: ApiContractTemplateKind; rows: ApiContractTemplateRow[]; failed: boolean } | null>(null)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    const c = new AbortController()
    loadSources(kind, c.signal).then(
      (rows) => {
        if (!c.signal.aborted) setFound({ kind, rows, failed: false })
      },
      () => {
        if (!c.signal.aborted) setFound({ kind, rows: [], failed: true })
      }
    )
    return () => c.abort()
  }, [kind])

  const sources = found && found.kind === kind ? found : null

  const create = async (values: NewTemplateValues) => {
    setBusy(true)
    try {
      const { data } = await createContractTemplate({ name: values.name, kind: values.kind, languages: values.bilingual ? "both" : "ar", from: values.from ? Number(values.from) : null })
      onOpenChange(false)
      toast.success(tt("createdToast"), { description: `${tt("createdToastText")} · ${na}` })
      onCreated(templateKey(data.id, data.version))
    } catch (e) {
      setBusy(false)
      if (!signedOut(e)) toast.error(tl("saveFailed"), { description: tl("errorText"), retry: () => void create(values) })
    }
  }

  return (
    <NewTemplateView
      kinds={kinds}
      kind={kind}
      onKind={setKind}
      sources={sources ? sources.rows.map((r) => ({ id: String(r.id), name: named(r.name), version: r.version, published: r.status === "published" })) : null}
      sourcesError={sources?.failed ? tl("sourcesFailed") : undefined}
      busy={busy}
      onOpenChange={(open) => {
        if (!busy) onOpenChange(open)
      }}
      onSubmit={(values) => void create(values)}
    />
  )
}

/* ------------------------------------------------------------------ page */

/**
 * Contract templates on the real API, for who holds `billing.templates.view`; anyone else sees the no-access state and no request is sent. Two requests: the
 * library and the version on the right (`?id=12@3`, else the first row). "Used in" is the server's figure.
 */
export function TemplatesLive() {
  const t = useTranslations("billing.templates")
  const tl = useTranslations("billing.templates.live")
  const tf = useTranslations("billing.frame")
  const router = useRouter()
  const params = useSearchParams()
  const named = useNamed()
  const day = useDay()
  const allowed = holdsPermission("billing.templates.view")
  const kinds = draftableKinds(holdsPermission)
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<ApiContractTemplateFilter>("all")
  const [gone, setGone] = React.useState<string | null>(null)
  const [creating, setCreating] = React.useState(false)
  const previewRef = React.useRef<HTMLDivElement>(null)
  const { view, counts, first, phase, more, moreFailed, showMore, reload } = useTemplateList(allowed, filter, query.trim())

  const asked = params.get("id")
  const selected = asked && asked !== gone && parseTemplateKey(asked) ? asked : first
  const preview = useTemplateVersion(allowed ? selected : null, setGone)

  const open = (key: string) => {
    setGone(null)
    router.replace(templatesHref(key), { scroll: false })
  }
  const openNew = (key: string) => {
    open(key)
    reload()
  }

  if (!allowed)
    return (
      <TemplatesLayout
        library={
          <div className="rounded-xl border bg-card">
            <EmptyState icon="lock" title={tf("noAccess")} description={tf("noAccessText")} className="py-16" />
          </div>
        }
        preview={null}
      />
    )

  const retry = (again: () => void) => (
    <Button variant="outline" onClick={again}>
      {tl("retry")}
    </Button>
  )

  return (
    <>
      <TemplatesLayout
        onNew={kinds.length ? () => setCreating(true) : undefined}
        previewRef={previewRef}
        library={
          <TemplatesLibraryView
            rows={view.rows.map((r) => ({
              key: templateKey(r.id, r.version),
              kind: r.kind,
              name: named(r.name),
              version: r.version,
              edited: t("edited", { date: day(r.at), name: r.by ?? "—" }),
              clauses: r.clauses,
              used: r.used,
              published: r.status === "published",
            }))}
            counts={counts}
            query={query}
            onQuery={setQuery}
            filter={filter}
            onFilter={setFilter}
            selected={selected ?? undefined}
            onSelect={(key) => {
              open(key)
              scrollToPreview(previewRef)
            }}
            state={
              phase === "loading" ? (
                <div role="status" aria-busy className="flex flex-col gap-2">
                  {Array.from({ length: 6 }, (_, i) => (
                    <Skeleton key={i} className="h-14 w-full rounded-lg" />
                  ))}
                </div>
              ) : phase === "error" ? (
                <EmptyState icon="note-2" title={tl("errorTitle")} description={tl("errorText")} className="py-12" actions={retry(reload)} />
              ) : undefined
            }
            footer={
              view.total > view.rows.length ? (
                <footer className="flex flex-wrap items-center gap-3">
                  <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
                    {moreFailed ? tl("moreFailed") : tl("showing", { shown: view.rows.length, total: view.total })}
                  </span>
                  <Button variant="outline" size="sm" onClick={showMore} disabled={more}>
                    {tl("showMore")}
                  </Button>
                </footer>
              ) : undefined
            }
          />
        }
        preview={
          preview.data ? (
            <Preview key={templateKey(preview.data.id, preview.data.version)} v={preview.data} mayDraft={kinds.includes(preview.data.kind)} onVersion={openNew} onDuplicated={openNew} />
          ) : preview.failed ? (
            <div className="rounded-xl border bg-card">
              <EmptyState icon="note-2" title={tl("previewFailed")} description={tl("errorText")} className="py-12" actions={retry(preview.reload)} />
            </div>
          ) : selected || phase === "loading" ? (
            <div role="status" aria-busy className="flex flex-col gap-4">
              <Skeleton className="h-64 w-full rounded-xl" />
              <Skeleton className="h-72 w-full rounded-xl" />
            </div>
          ) : null
        }
      />
      {creating && <NewTemplateLive kinds={kinds} onOpenChange={setCreating} onCreated={openNew} />}
    </>
  )
}
