"use client"

import * as React from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"

import { ApiError, FILE_CATEGORIES, FILE_GROUPS, fetchPatientFile, uploadPatientFile, type ApiFileCategory, type ApiFileGroup, type ApiPatientFileRow } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { can } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { FilterChip, Pagination } from "@/components/ds/module-controls"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { DropZone, UploadItem, toMb } from "@/components/ds/upload"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { printArea } from "../payments/overlays"
import { FILES_PER_PAGE, usePatientFiles } from "./files-source"
import { pickName } from "./file-source"
import { useFile } from "./live"
import { PCard } from "./side"

/**
 * The Files tab on the real session (PAT-10). The list, the upload with a category and the download run on
 * /api/patients/{id}/files. Files are kept by the API's secure file store; the bytes only ever come back through the signed-in
 * session (no link to share). Lab and imaging files that other modules will add show here with the same cards.
 */

const ICON_FOR: Record<ApiFileCategory, IconName> = {
  lab: "document-text",
  imaging: "gallery",
  prescription: "note-2",
  insurance: "shield-tick",
  referral: "document-text",
  consent: "tick-square",
  reports: "activity",
}

const fmtSize = (bytes: number) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`)

function ShowingLine({ from, to, total }: { from: number; to: number; total: number }) {
  const t = useTranslations("common.pagination")
  const format = useFormatter()
  return <>{t("showing", { from, to, total: format.number(total, "integer") })}</>
}

export function LiveFilesTab() {
  const file = useFile()
  const t = useTranslations("patients.page.files")
  const tl = useTranslations("patients.page.files.live")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const locale = useLocale()
  const dates = useDates()
  const [group, setGroup] = React.useState<ApiFileGroup>("all")
  const [page, setPage] = React.useState(1)
  const [upload, setUpload] = React.useState<File[] | null>(null)
  const [viewing, setViewing] = React.useState<ApiPatientFileRow | null>(null)
  const [busy, setBusy] = React.useState<Record<number, "loading" | "done">>({})
  const id = String(file.id)
  const files = usePatientFiles(id, group, page)
  const counts = files.counts
  const mayUpload = files.canUpload && can("patients", "edit")

  const pick = (g: ApiFileGroup) => {
    setGroup(g)
    setPage(1)
  }

  const download = async (row: ApiPatientFileRow) => {
    setBusy((b) => ({ ...b, [row.id]: "loading" }))
    try {
      saveBlob(await fetchPatientFile(id, row.id, "download"), row.name)
      setBusy((b) => ({ ...b, [row.id]: "done" }))
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) toast.error(tl("downloadFailed"), { description: tl("downloadFailedText"), retry: () => void download(row) })
      setBusy((b) => Object.fromEntries(Object.entries(b).filter(([k]) => k !== String(row.id))))
    }
  }

  if (files.status === "loading" && !counts) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 @min-[45rem]/tab:grid-cols-2" role="status" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-18 w-full rounded-xl" />
        ))}
      </div>
    )
  }
  if (files.status === "error" && !counts) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">{tl("loadFailed")}</p>
        <Button variant="outline" size="sm" onClick={files.reload}>
          {tryAgain}
        </Button>
      </div>
    )
  }
  if (counts && counts.all === 0) {
    return (
      <>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="document-text"
            title={t("emptyTitle")}
            description={t("emptyText")}
            className="py-16"
            actions={
              mayUpload ? (
                <Button onClick={() => setUpload([])}>
                  <Icon name="document-upload" size={20} />
                  {t("upload")}
                </Button>
              ) : undefined
            }
          />
        </div>
        {upload && <LiveUpload patient={id} name={pickName(locale, file.name_en, file.name_ar)} initial={upload} onClose={() => setUpload(null)} onSaved={files.reload} />}
      </>
    )
  }

  const size = fmtSize(files.bytes)
  return (
    <>
      {mayUpload && <DropZone onFiles={(list) => setUpload(list)} />}
      <PCard
        className="@min-[45rem]/tab:p-6"
        title={t("title")}
        description={counts ? t("count", { count: counts.all, size: locale === "ar" ? size.replace(" MB", " ميجا").replace(" KB", " كيلو") : size }) : undefined}
      >
        <div className="flex flex-wrap gap-2">
          {FILE_GROUPS.map((g) => (
            <FilterChip key={g} selected={group === g} count={counts ? counts[g] : undefined} onClick={() => pick(g)}>
              {t(g)}
            </FilterChip>
          ))}
        </div>
        {files.status === "loading" ? (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 @min-[45rem]/tab:grid-cols-2" role="status" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-18 w-full rounded-xl" />
            ))}
          </div>
        ) : files.status === "error" ? (
          <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
            <p className="text-sm text-muted-foreground">{tl("loadFailed")}</p>
            <Button variant="outline" size="sm" onClick={files.reload}>
              {tryAgain}
            </Button>
          </div>
        ) : (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 @min-[45rem]/tab:grid-cols-2">
            {files.rows.map((f) => (
              <li key={f.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                  <Icon name={ICON_FOR[f.category]} size={20} />
                </span>
                <button
                  type="button"
                  onClick={() => setViewing(f)}
                  className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 rounded-sm text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <bdi dir="ltr" className="truncate text-sm font-medium rtl:text-right">
                    {f.name}
                  </bdi>
                  <span className="truncate text-xs text-muted-foreground tabular-nums">
                    {locale === "ar" ? (
                      <>
                        {t(`category.${f.category}`)} · {dates.short(new Date(f.uploaded_at))}
                      </>
                    ) : (
                      <>
                        {t(`category.${f.category}`)} · {f.ext} · {fmtSize(f.bytes)} · {dates.short(new Date(f.uploaded_at))}
                      </>
                    )}
                  </span>
                  <span className="truncate text-xs text-muted-foreground tabular-nums">
                    {locale === "ar" ? (
                      <>
                        <bdi dir="ltr">
                          {f.ext} · {fmtSize(f.bytes)}
                        </bdi>
                        {f.uploaded_by ? <> · {t("uploadedBy", { by: f.uploaded_by.name })}</> : null}
                      </>
                    ) : f.uploaded_by ? (
                      t("uploadedBy", { by: f.uploaded_by.name })
                    ) : null}
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("download", { name: f.name })}
                  disabled={busy[f.id] === "loading"}
                  onClick={() => void download(f)}
                >
                  <Icon name={busy[f.id] === "done" ? "tick-circle" : "document-download"} size={16} className={busy[f.id] === "done" ? "text-success" : undefined} />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {files.status === "ready" && files.lastPage > 1 && (
          <Pagination
            page={page}
            pageCount={files.lastPage}
            onPage={setPage}
            info={<ShowingLine from={(page - 1) * FILES_PER_PAGE + 1} to={Math.min(page * FILES_PER_PAGE, files.total)} total={files.total} />}
          />
        )}
      </PCard>
      {upload && <LiveUpload patient={id} name={pickName(locale, file.name_en, file.name_ar)} initial={upload} onClose={() => setUpload(null)} onSaved={files.reload} />}
      {viewing && <LiveViewer patient={id} row={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

/* ================================================================== upload */

let pendingSeq = 0
type Pending = { id: string; file: File; status: "ready" | "uploading" | "error"; progress: number }

/**
 * Upload files. Each file is checked in the browser first (type and size, by the drop zone) and waits as "Ready to save"; Save sends
 * them one at a time with the chosen category, each with its own progress, error and Retry. A removed file is never sent.
 */
function LiveUpload({ patient, name, initial, onClose, onSaved }: { patient: string; name: string; initial: File[]; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("patients.ov.upload")
  const tf = useTranslations("patients.page.files")
  const tl = useTranslations("patients.page.files.live")
  const tc = useTranslations("common.upload")
  const tCancel = useTranslations("patients.ov")
  const [category, setCategory] = React.useState<ApiFileCategory>("lab")
  const toPending = (list: File[]): Pending[] => list.map((f) => ({ id: `p${++pendingSeq}`, file: f, status: "ready", progress: 0 }))
  const [items, setItems] = React.useState<Pending[]>(() => toPending(initial))
  const [saving, setSaving] = React.useState(false)
  const saved = React.useRef(0)
  const patch = (id: string, over: Partial<Pending>) => setItems((x) => x.map((i) => (i.id === id ? { ...i, ...over } : i)))

  const send = async (item: Pending) => {
    patch(item.id, { status: "uploading", progress: 0 })
    try {
      await uploadPatientFile(patient, category, item.file, (p) => patch(item.id, { progress: p }))
      saved.current += 1
      setItems((x) => x.filter((i) => i.id !== item.id))
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return false
      patch(item.id, { status: "error", progress: 0 })
      return false
    }
  }

  const save = async () => {
    const todo = items.filter((i) => i.status === "ready" || i.status === "error")
    if (!todo.length || saving) return
    setSaving(true)
    saved.current = 0
    let failed = 0
    for (const item of todo) {
      if (!(await send(item))) failed += 1
    }
    setSaving(false)
    if (saved.current > 0) {
      onSaved()
      toast.success(tf("uploaded", { count: saved.current }), { description: tf("uploadedText", { name }) })
    }
    if (failed === 0) onClose()
    else toast.error(tl("uploadFailed"), { description: tl("uploadFailedText"), retry: () => void save() })
  }

  const retry = async (item: Pending) => {
    if (saving) return
    setSaving(true)
    saved.current = 0
    const ok = await send(item)
    setSaving(false)
    if (ok) {
      onSaved()
      toast.success(tf("uploaded", { count: 1 }), { description: tf("uploadedText", { name }) })
    }
  }

  const waiting = items.filter((i) => i.status === "ready" || i.status === "error").length
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && !saving && onClose()}
      icon="document-upload"
      width="sm:max-w-140"
      title={t("title")}
      description={t("text")}
      secondary={
        <Button variant="outline" onClick={onClose} disabled={saving}>
          {tCancel("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={saving || waiting === 0}>
          <Icon name="tick-circle" size={20} />
          {t("confirm", { count: waiting })}
        </Button>
      }
    >
      <Field label={t("category")} required>
        {(c) => (
          <Select value={category} onValueChange={(v) => setCategory(v as ApiFileCategory)} disabled={saving}>
            <SelectTrigger {...c} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FILE_CATEGORIES.map((k) => (
                <SelectItem key={k} value={k}>
                  {tf(`category.${k}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <DropZone onFiles={(list) => setItems((x) => [...x, ...toPending(list)])} />
      {items.map((i) => (
        <UploadItem
          key={i.id}
          name={i.file.name}
          state={i.status === "uploading" ? "uploading" : i.status === "error" ? "error" : "complete"}
          progress={i.progress}
          doneMb={toMb((i.file.size * i.progress) / 100)}
          totalMb={toMb(i.file.size)}
          completeText={tc("ready", { size: toMb(i.file.size) })}
          onRemove={saving && i.status === "uploading" ? undefined : () => setItems((x) => x.filter((y) => y.id !== i.id))}
          onRetry={() => void retry(i)}
        />
      ))}
    </ResponsiveDialog>
  )
}

/* ================================================================== viewer */

/**
 * The file viewer: the bytes come from the download route with purpose=view (so the API writes the "viewed" entry), are shown from
 * the signed-in session and are dropped when the viewer closes. Images and PDFs show; the page arrows and zoom are not connected
 * yet and say so.
 */
function LiveViewer({ patient, row, onClose }: { patient: string; row: ApiPatientFileRow; onClose: () => void }) {
  const t = useTranslations("patients.ov.viewer")
  const tf = useTranslations("patients.page")
  const tl = useTranslations("patients.page.files.live")
  const na = useTranslations("common.availability")("notAvailable")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const [attempt, setAttempt] = React.useState(0)
  const [state, setState] = React.useState<{ key: number; status: "ready" | "error"; url: string | null; blob: Blob | null } | null>(null)

  React.useEffect(() => {
    const ctl = new AbortController()
    let url: string | null = null
    fetchPatientFile(patient, row.id, "view", ctl.signal).then(
      (blob) => {
        url = URL.createObjectURL(blob)
        setState({ key: attempt, status: "ready", url, blob })
      },
      (e: unknown) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setState({ key: attempt, status: "error", url: null, blob: null })
      },
    )
    return () => {
      ctl.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [patient, row.id, attempt])

  const current = state?.key === attempt ? state : null
  const isImage = row.mime.startsWith("image/")
  const meta = `${tf(`files.category.${row.category}`)} · ${fmtSize(row.bytes)}`
  const iconButton = (name: IconName, label: string, onClick: () => void, disabled = false) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      disabled={disabled}
      className="flex size-8 cursor-pointer items-center justify-center rounded-md bg-zinc-700 text-white outline-none hover:bg-zinc-600 focus-visible:ring-[3px] focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Icon name={name} size={16} />
    </button>
  )
  const print = () => {
    if (isImage) printArea()
    else document.querySelector<HTMLIFrameElement>("iframe[data-file-frame]")?.contentWindow?.print()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex h-dvh max-h-dvh w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-zinc-900 p-0 sm:h-180 sm:max-h-[90dvh] sm:max-w-225 sm:rounded-2xl"
      >
        <div className="flex items-center gap-2 bg-zinc-800 px-4 py-2.5">
          <div className="flex min-w-0 flex-1 flex-col">
            <DialogTitle className="truncate text-sm font-medium text-zinc-50">
              <bdi dir="ltr">{row.name}</bdi>
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-400 tabular-nums">{meta}</DialogDescription>
          </div>
          {iconButton("document-download", t("download"), () => current?.blob && saveBlob(current.blob, row.name), !current?.blob)}
          {iconButton("printer", t("print"), print, !current?.url)}
          {iconButton("close-circle", t("close"), onClose)}
        </div>
        <div className="flex flex-1 items-center justify-center overflow-auto p-6">
          {!current ? (
            <Skeleton className="h-full w-full max-w-120 bg-zinc-700" role="status" aria-busy="true" />
          ) : current.status === "error" || !current.url ? (
            <div role="alert" className="flex flex-col items-center gap-3 text-center text-zinc-200">
              <p className="text-sm font-medium">{tl("viewFailed")}</p>
              <p className="text-xs text-zinc-400">{tl("viewFailedText")}</p>
              <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                {tryAgain}
              </Button>
            </div>
          ) : isImage ? (
            <div data-print-area className="flex max-h-full w-full max-w-120 items-center justify-center bg-white p-2 shadow-lg">
              {/* eslint-disable-next-line @next/next/no-img-element -- a blob from the signed-in session, not a public image */}
              <img src={current.url} alt={row.name} className="max-h-full max-w-full object-contain" />
            </div>
          ) : (
            <iframe data-file-frame src={current.url} title={row.name} className={cn("h-full w-full rounded-md bg-white")} />
          )}
        </div>
        <div className="flex items-center justify-center gap-3 bg-zinc-800 px-4 py-2.5 text-xs text-zinc-300 tabular-nums">
          {iconButton("arrow-left-1", t("prev"), () => undefined, true)}
          <span className="font-medium text-zinc-50">
            <bdi dir="ltr">1 / 1</bdi>
          </span>
          {iconButton("arrow-right-1", t("next"), () => undefined, true)}
          <span className="text-zinc-400">{na}</span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
