"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  deleteHelpGuide,
  getHelpGuideVersion,
  listHelpGuideReaders,
  listHelpGuideVersions,
  publishHelpGuide,
  type ApiHelpDraftChoices,
  type ApiHelpGuideVersion,
} from "@/lib/api"
import { useRequestKey } from "@/lib/request-key"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { GuideBlocks } from "./guide-blocks"
import type { GuideConflict } from "./guide-draft"
import { both } from "./live"
import { KvRows, Note, useHelpText } from "./parts"

type Close = { onClose: () => void }

export function CheckRow({ checked, onChange, disabled, children }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="text-sm font-normal">
        {children}
      </Label>
    </div>
  )
}

/** Publish (D459, D460). The draft is already saved; `revision` is the one the writer looked at. */
export function PublishLive({
  id,
  revision,
  title,
  branches,
  roles,
  screens,
  chat,
  onClose,
  onDone,
  onConflict,
}: Close & {
  id: number
  revision: number
  title: string
  branches: string
  roles: string
  screens: number
  chat: ApiHelpDraftChoices["chat"]
  onDone: () => void
  onConflict: (c: GuideConflict) => void
}) {
  const t = useTranslations("help.dialog.publish")
  const tt = useTranslations("help.toast")
  const ta = useTranslations("help.actions")
  const { b } = useHelpText()
  const keyFor = useRequestKey()
  const [room, setRoom] = React.useState<number | null>(chat.rooms[0]?.id ?? null)
  const [tell, setTell] = React.useState(room !== null)
  const [confirm, setConfirm] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<"failed" | "guide_owner" | "guide_incomplete" | "guide_block_empty" | null>(null)
  const who = `${branches} · ${roles}`
  const roomName = (r: { name_en: string; name_ar: string | null }) => b(both(r.name_en, r.name_ar))
  const picked = chat.rooms.find((r) => r.id === room)

  const go = async () => {
    setBusy(true)
    setFailed(null)
    const body = { revision, confirm, chat: tell ? room : null }
    try {
      const res = await publishHelpGuide(id, { ...body, key: keyFor(body) })
      if (res.data.told === false) toast.warning(tt("published"), { description: t("notTold") })
      else toast.success(tt("published"), { description: res.data.told ? tt("publishedText", { who }) : tt("publishedQuiet") })
      onDone()
    } catch (e) {
      const err = e instanceof ApiError ? e : null
      if (err?.draftChanged) onConflict(err.draftChanged)
      else {
        setFailed(err?.code === "guide_owner" || err?.code === "guide_incomplete" || err?.code === "guide_block_empty" ? err.code : "failed")
        setBusy(false)
      }
    }
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      icon="document-text"
      title={t("title")}
      description={<bdi>{title}</bdi>}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" disabled={busy} onClick={onClose}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button loading={busy} onClick={() => void go()}>
          {t("publish")}
        </Button>
      }
    >
      {failed && <Note tone="destructive">{t(`errors.${failed}`)}</Note>}
      <KvRows
        boxed
        rows={[
          [t("branches"), branches],
          [t("roles"), roles],
          [t("panel"), t("screens", { n: screens })],
        ]}
      />
      <div className="flex flex-col gap-2">
        <CheckRow checked={tell} onChange={setTell} disabled={room === null}>
          {picked ? t("tell", { chat: roomName(picked) }) : t("tellNone")}
        </CheckRow>
        {chat.why && <p className="text-xs text-muted-foreground">{t(chat.why === "off" ? "chatOff" : "chatNone")}</p>}
        {tell && chat.rooms.length > 1 && (
          <Select value={String(room)} onValueChange={(v) => setRoom(Number(v))}>
            <SelectTrigger className="w-full" aria-label={t("chatLabel")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {chat.rooms.map((r) => (
                <SelectItem key={r.id} value={String(r.id)}>
                  {roomName(r)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <CheckRow checked={confirm} onChange={setConfirm}>
        {t("confirm")}
      </CheckRow>
      <Note>{t("note")}</Note>
    </ResponsiveDialog>
  )
}

export function DeleteLive({ id, title, reads, onClose, onDone }: Close & { id: number; title: string; reads: number; onDone: () => void }) {
  const t = useTranslations("help.dialog.delete")
  const tt = useTranslations("help.toast")
  const ta = useTranslations("help.actions")
  const [archive, setArchive] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const go = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await deleteHelpGuide(id, archive)
    } catch (e) {
      // Already gone: a repeated tap, or a colleague was faster.
      if (!(e instanceof ApiError && e.status === 404)) {
        setFailed(true)
        setBusy(false)
        return
      }
    }
    toast.success(tt("deleted"), { description: archive ? tt("deletedText") : tt("deletedGone") })
    onDone()
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      icon="trash"
      tone="destructive"
      title={t("title")}
      description={<bdi>{title}</bdi>}
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" disabled={busy} onClick={onClose}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" loading={busy} onClick={() => void go()}>
          {t("delete")}
        </Button>
      }
    >
      {failed && <Note tone="destructive">{t("failed")}</Note>}
      <p className="text-sm text-muted-foreground">{reads ? t("month", { n: reads }) : t("textNone")}</p>
      <CheckRow checked={archive} onChange={setArchive}>
        {t("archive")}
      </CheckRow>
      {!archive && <Note tone="warning">{t("forGood")}</Note>}
    </ResponsiveDialog>
  )
}

/** Rows that come a page at a time in a small window. */
function usePages<T>(load: (offset: number, signal?: AbortSignal) => Promise<{ data: T[]; total: number }>) {
  const [rows, setRows] = React.useState<T[]>([])
  const [total, setTotal] = React.useState<number | null>(null)
  const [state, setState] = React.useState<"loading" | "ready" | "failed">("loading")
  const loadRef = React.useRef(load)
  const read = React.useCallback(
    (offset: number, signal?: AbortSignal) =>
      loadRef.current(offset, signal).then(
        (res) => {
          if (signal?.aborted) return
          setRows((old) => (offset === 0 ? res.data : [...old, ...res.data]))
          setTotal(res.total)
          setState("ready")
        },
        () => !signal?.aborted && setState("failed")
      ),
    []
  )
  React.useEffect(() => {
    const abort = new AbortController()
    void read(0, abort.signal)
    return () => abort.abort()
  }, [read])
  const more = () => {
    setState("loading")
    void read(rows.length)
  }
  return { rows, total, state, more }
}

function Pages({ pages, empty, children }: { pages: { rows: unknown[]; total: number | null; state: "loading" | "ready" | "failed"; more: () => void }; empty: string; children: React.ReactNode }) {
  const ta = useTranslations("help.actions")
  const tl = useTranslations("help.load")
  const tc = useTranslations("common.actions")
  return (
    <>
      {children}
      {pages.state === "failed" ? (
        <div className="flex flex-col items-start gap-2">
          <Note tone="destructive" className="w-full">
            {tl("error")}
          </Note>
          <Button variant="outline" size="sm" onClick={pages.more}>
            {tc("tryAgain")}
          </Button>
        </div>
      ) : pages.total === null ? (
        <div role="status" aria-busy className="flex flex-col gap-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : pages.total === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        pages.rows.length < pages.total && (
          <Button variant="outline" size="sm" className="self-center" loading={pages.state === "loading"} onClick={pages.more}>
            {ta("showMore")}
          </Button>
        )
      )}
    </>
  )
}

/** Every published version: read one, or put it back as the draft (D458). */
export function HistoryDialog({ id, onUse, onClose }: Close & { id: number; onUse: (v: ApiHelpGuideVersion) => void }) {
  const t = useTranslations("help.dialog.history")
  const tc = useTranslations("common.actions")
  const { b, date } = useHelpText()
  const pages = usePages((offset, signal) => listHelpGuideVersions(id, offset, signal).then((r) => ({ data: r.data, total: r.meta.total })))
  const [shown, setShown] = React.useState<ApiHelpGuideVersion | null>(null)
  const [busy, setBusy] = React.useState<number | null>(null)
  const [failed, setFailed] = React.useState(false)
  const open = async (number: number, then: (v: ApiHelpGuideVersion) => void) => {
    setBusy(number)
    setFailed(false)
    try {
      then((await getHelpGuideVersion(id, number)).data)
    } catch {
      setFailed(true)
    }
    setBusy(null)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      icon="document-text"
      title={shown ? t("version", { n: shown.number }) : t("title")}
      width="sm:max-w-160"
      secondary={
        <Button variant="outline" onClick={() => (shown ? setShown(null) : onClose())}>
          {tc(shown ? "back" : "close")}
        </Button>
      }
      primary={shown && <Button onClick={() => onUse(shown)}>{t("use")}</Button>}
    >
      {failed && <Note tone="destructive">{t("failed")}</Note>}
      {shown ? (
        <div lang={shown.language} dir={shown.language === "ar" ? "rtl" : "ltr"} className="flex min-w-0 flex-col gap-5">
          <h2 className="text-xl font-semibold break-words text-foreground">{shown.title}</h2>
          {shown.summary && <p className="text-sm text-foreground">{shown.summary}</p>}
          <GuideBlocks guide={id} blocks={shown.blocks} />
        </div>
      ) : (
        <Pages pages={pages} empty={t("none")}>
          <ul className="flex flex-col divide-y">
            {pages.rows.map((v) => (
              <li key={v.number} className="flex flex-wrap items-center gap-2 py-2">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{t("version", { n: v.number })}</span>
                  <span className="text-xs text-muted-foreground">{[v.by && b(both(v.by.name, v.by.name_ar)), date(v.published_at, true)].filter(Boolean).join(" · ")}</span>
                </span>
                <Button variant="outline" size="sm" loading={busy === v.number} disabled={busy !== null} aria-label={t("viewN", { n: v.number })} onClick={() => void open(v.number, setShown)}>
                  {t("view")}
                </Button>
                <Button variant="outline" size="sm" disabled={busy !== null} aria-label={t("useN", { n: v.number })} onClick={() => void open(v.number, onUse)}>
                  {t("use")}
                </Button>
              </li>
            ))}
          </ul>
        </Pages>
      )}
    </ResponsiveDialog>
  )
}

/** The names that are still missing for the published version (D459). */
export function ReadersDialog({ id, count, onClose }: Close & { id: number; count: string }) {
  const t = useTranslations("help.dialog.readers")
  const tc = useTranslations("common.actions")
  const { b } = useHelpText()
  const pages = usePages((offset, signal) => listHelpGuideReaders(id, offset, signal).then((r) => ({ data: r.data, total: r.meta.missing })))
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      icon="tick-circle"
      title={count}
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={onClose}>
          {tc("close")}
        </Button>
      }
    >
      <Pages pages={pages} empty={t("all")}>
        {pages.rows.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="text-xs text-muted-foreground">{t("missing")}</p>
            <ul className="flex flex-col divide-y">
              {pages.rows.map((p) => (
                <li key={p.id} className="py-2 text-sm text-foreground">
                  {b(both(p.name, p.name_ar))}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Pages>
    </ResponsiveDialog>
  )
}
