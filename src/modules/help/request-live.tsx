"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import {
  ApiError,
  checkSupportRequest,
  closeSupportRequest,
  downloadSupportFile,
  getSupportRequest,
  olderSupportMessages,
  removeSupportFile,
  removeSupportMessage,
  replySupportRequest,
  type ApiSupportDetails,
  type ApiSupportMessage,
  type ApiSupportReply,
  type ApiSupportThread,
  type ApiSupportThreadFile,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { bi } from "@/lib/mock/bi"
import { holdsPermission } from "@/lib/permissions"
import { useRequestKey } from "@/lib/request-key"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { useSampleData } from "@/components/shell/session"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { RadioGroup } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { HelpLoadFailed, both, useHelpRead } from "./live"
import { Card, HELP_HREF, KvRows, Latin, MobilePageBar, NEW_REQUEST_HREF, Note, PriorityText, REQUESTS_HREF, requestHref } from "./parts"
import { RequestPage } from "./requests"
import { SupportStatus, useSupportText } from "./support"
import { Check, NotPatientCheck, PictureCheckDialog, SUPPORT_ACCEPT, useNotPatient, useSupportFile } from "./support-form"

const CHECK_MS = 30_000
const RATINGS = ["1", "2", "3", "4"] as const

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0]?.toUpperCase() ?? "")
    .join("")

/** Asks every 30 seconds if the request changed, only while the tab is shown, and at once when it is shown again. A failed check waits for the next. */
function useChanges(number: string, revision: number | null, onChange: (thread: ApiSupportThread) => void) {
  const tell = React.useRef(onChange)
  React.useEffect(() => {
    tell.current = onChange
  })
  React.useEffect(() => {
    if (revision === null) return
    const abort = new AbortController()
    let asking = false
    const ask = () => {
      if (document.hidden || asking) return
      asking = true
      checkSupportRequest(number, revision, abort.signal)
        .then((r) => !abort.signal.aborted && r.changed && tell.current(r))
        .catch(() => undefined)
        .finally(() => {
          asking = false
        })
    }
    const timer = window.setInterval(ask, CHECK_MS)
    document.addEventListener("visibilitychange", ask)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", ask)
      abort.abort()
    }
  }, [number, revision])
}

/* ------------------------------------------------------------------ messages */

function SystemLine({ m }: { m: ApiSupportMessage }) {
  const t = useTranslations("help.request")
  const tp = useTranslations("help.priority")
  const { person, replyTime } = useSupportText()
  const d = m.event_data
  const name = person(m.by) || t("support")
  const text =
    m.event === "opened"
      ? [d?.priority && t("sysPriority", { p: tp(d.priority) }), d?.reply_time && t("sysWithin", { target: replyTime(d.reply_time, false) })].filter(Boolean).join(" · ")
      : m.event === "reopened"
        ? t("sysReopened", { name })
        : m.event === "closed"
          ? t("sysClosed", { name })
          : ""
  if (!text) return null
  return (
    <li className="flex items-center justify-center gap-1.5 py-1 text-xs text-muted-foreground">
      <Icon name="info-circle" size={14} />
      {text}
    </li>
  )
}

type Removing = { message: ApiSupportMessage; file?: ApiSupportThreadFile }

function Message({ m, number, onRemove }: { m: ApiSupportMessage; number: string; onRemove: (r: Removing) => void }) {
  const t = useTranslations("help.request")
  const locale = useLocale()
  const { person, stamp, date } = useSupportText()
  const [busy, setBusy] = React.useState<number | null>(null)
  if (m.side === "system") return <SystemLine m={m} />
  const support = m.side === "support"
  const removes = m.may_remove && holdsPermission("help.requests.remove")
  const open = async (f: ApiSupportThreadFile) => {
    setBusy(f.id)
    try {
      saveBlob(await downloadSupportFile(number, f.id), f.name ?? `file-${f.id}`)
    } catch {
      toast.error(t("downloadFailed"), { description: t("tryLater"), retry: () => void open(f) })
    } finally {
      setBusy(null)
    }
  }
  const who = person(m.by)
  return (
    <li className="flex gap-3">
      {support ? (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Icon name="message-question" size={16} />
        </span>
      ) : (
        <span dir="ltr" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-primary">
          {initials(m.by?.name ?? "")}
        </span>
      )}
      <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5 rounded-[10px] p-3", support ? "bg-accent" : "bg-muted")}>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xs font-medium text-foreground">{who || (support ? t("support") : "")}</span>
          <span className="text-xs text-muted-foreground">{support ? who && t("support") : m.role && bi(both(m.role.name_en, m.role.name_ar), locale)}</span>
          <span className="ms-auto text-xs text-muted-foreground">{stamp(m.at)}</span>
        </div>
        {m.removed ? (
          <p className="text-sm text-muted-foreground italic">{m.removed.side === "support" ? t("removedByUs") : t("removed", { name: person(m.removed.by), date: date(m.removed.at) })}</p>
        ) : (
          <>
            <p dir="auto" className="text-sm break-words whitespace-pre-line text-foreground">
              {m.body}
            </p>
            {m.files.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {m.files.map((f) =>
                  f.removed ? (
                    <span key={f.id} className="inline-flex h-6 items-center gap-1 rounded-md bg-card px-2 text-xs text-muted-foreground italic">
                      <Icon name="gallery" size={14} />
                      {t("fileRemoved")}
                    </span>
                  ) : (
                    <span key={f.id} className="inline-flex max-w-full items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void open(f)}
                        disabled={busy === f.id}
                        aria-label={t("downloadFile", { name: f.name ?? "" })}
                        className="inline-flex h-6 min-w-0 items-center gap-1 rounded-md bg-card px-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                      >
                        <Icon name="gallery" size={14} className="shrink-0" />
                        <span className="truncate">
                          <Latin>{f.name}</Latin>
                        </span>
                      </button>
                      {removes && (
                        <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" aria-label={t("removeNamed", { name: f.name ?? "" })} onClick={() => onRemove({ message: m, file: f })}>
                          {t("remove")}
                        </Button>
                      )}
                    </span>
                  )
                )}
              </div>
            )}
            {removes && (
              <Button variant="ghost" size="sm" className="h-6 self-start px-0 text-xs text-muted-foreground" onClick={() => onRemove({ message: m })}>
                {t("remove")}
              </Button>
            )}
          </>
        )}
      </div>
    </li>
  )
}

/** Removing cannot be undone, so it is asked once. */
function RemoveDialog({ number, what, onDone, onOpenChange }: { number: string; what: Removing; onDone: () => void; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("help.request")
  const ta = useTranslations("help.actions")
  const [busy, setBusy] = React.useState(false)
  const go = async () => {
    setBusy(true)
    try {
      await (what.file ? removeSupportFile(number, what.file.id) : removeSupportMessage(number, what.message.id))
      onDone()
    } catch {
      setBusy(false)
      toast.error(t("removeFailed"), { description: t("tryLater"), retry: () => void go() })
    }
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="danger"
      title={t(what.file ? "removeFileTitle" : "removeTitle")}
      description={t("removeText")}
      primary={
        <Button variant="destructive" onClick={() => void go()} loading={busy}>
          {t("remove")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
    />
  )
}

/* ------------------------------------------------------------------ reply */

function Reply({ r, onThread, onReload }: { r: ApiSupportDetails; onThread: (thread: ApiSupportThread) => void; onReload: () => void }) {
  const t = useTranslations("help.request")
  const tw = useTranslations("help.new")
  const tt = useTranslations("help.toast")
  const tav = useTranslations("common.availability")
  const keyOf = useRequestKey()
  const upload = useSupportFile()
  const [text, setText] = React.useState("")
  const [clean, setClean] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const guess = useNotPatient(text)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const closed = r.sending_closed !== null
  const empty = !text.trim()

  const send = async () => {
    setTried(true)
    if (closed || empty || guess.blocks || !clean || sending || upload.busy || upload.checking) return
    const body: Omit<ApiSupportReply, "request_key"> = {
      details: text.trim(),
      notice: true,
      notice_version: r.notice_version,
      not_patient: { details: guess.confirmed },
      file_id: upload.file?.id ?? null,
      file_checked: upload.file !== null,
    }
    setSending(true)
    try {
      const thread = await replySupportRequest(r.number, { ...body, request_key: keyOf(body) })
      setText("")
      setClean(false)
      setTried(false)
      upload.clear()
      toast.success(tt("reply"), { description: tt("replyText", { name: r.support_name ?? t("support") }) })
      onThread(thread)
    } catch (e) {
      const why = e instanceof ApiError ? e.reason : undefined
      if (why === "file_gone") upload.gone()
      else if (why === "request_closed" || why?.startsWith("sending_")) onReload()
      else toast.error(t("replyFailed"), { description: t("tryLater"), retry: () => void send() })
    } finally {
      setSending(false)
    }
  }
  const error = guess.blocks ? tw("looksLike") : tried && empty ? t("errReply") : tried && !clean ? tw("errTick") : null
  const button = (
    <Button onClick={() => void send()} disabled={closed || sending || upload.busy}>
      <Icon name="send-2" size={18} />
      {t("send")}
    </Button>
  )
  return (
    <div className="flex flex-col gap-2 max-md:sticky max-md:bottom-0 max-md:-mx-4 max-md:-mb-4 max-md:rounded-b-xl max-md:border-t max-md:bg-card max-md:p-4">
      {closed && (
        <Note tone="warning">
          {tav("notAvailable")}
          {r.sending_closed === "not_agreed" && <> · {tw("notAgreed")}</>}
        </Note>
      )}
      <Note tone="warning">{tw("notice")}</Note>
      <div className={cn("flex items-end gap-2 rounded-[10px] border p-2", error && "border-destructive")}>
        {holdsPermission("help.requests.attach") && (
          <>
            <Button variant="ghost" size="icon" aria-label={t("attach")} disabled={closed || upload.busy} onClick={() => fileRef.current?.click()}>
              <Icon name="attach-circle" size={20} />
            </Button>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              accept={SUPPORT_ACCEPT}
              onChange={(e) => {
                void upload.pick(e.target.files?.[0])
                e.target.value = ""
              }}
            />
          </>
        )}
        <Textarea
          dir="auto"
          value={text}
          maxLength={5000}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("reply")}
          aria-label={t("reply")}
          rows={1}
          className="max-h-40 min-h-9 flex-1 resize-none border-0 px-1 shadow-none focus-visible:ring-0"
        />
        {closed ? <UnavailableTip>{button}</UnavailableTip> : button}
      </div>
      {(upload.busy || upload.file) && (
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {upload.busy ? tw("uploading", { n: upload.sent }) : <Latin>{upload.file?.name}</Latin>}
          {upload.file && !upload.busy && (
            <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={upload.remove}>
              {tw("removeFile")}
            </Button>
          )}
        </span>
      )}
      <NotPatientCheck guess={guess} />
      <Check checked={clean} onChange={setClean}>
        {tw("tick")}
      </Check>
      {upload.error && <Note tone="destructive">{upload.error}</Note>}
      {error && <Note tone="destructive">{error}</Note>}
      <PictureCheckDialog upload={upload} />
    </div>
  )
}

/* ------------------------------------------------------------------ close */

/** No rating is chosen in advance; Skip closes without one. */
function CloseDialog({ r, onDone, onOpenChange }: { r: ApiSupportDetails; onDone: () => void; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("help.dialog.close")
  const tr = useTranslations("help.request")
  const tw = useTranslations("help.new")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const [rating, setRating] = React.useState("")
  const [comment, setComment] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [now] = React.useState(() => Date.now())
  const guess = useNotPatient(comment)
  const days = Math.max(1, Math.round((now - Date.parse(r.opened_at)) / 86_400_000))
  const go = async (skip: boolean) => {
    if (busy || guess.blocks) return
    setBusy(true)
    try {
      await closeSupportRequest(r.number, { rating: skip ? null : Number(rating), skip, comment: comment.trim() || null, not_patient: { comment: guess.confirmed } })
      toast.success(tt("closed"), skip ? undefined : { description: tt("closedText") })
      onDone()
    } catch {
      setBusy(false)
      toast.error(tr("closeFailed"), { description: tr("tryLater"), retry: () => void go(skip) })
    }
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="tick-circle"
      title={t("title")}
      description={<Latin>{r.number}</Latin>}
      width="sm:max-w-130"
      primary={
        <Button onClick={() => void go(false)} disabled={!rating || busy || guess.blocks}>
          {t("close")}
        </Button>
      }
      secondary={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {ta("cancel")}
          </Button>
          <Button variant="outline" onClick={() => void go(true)} disabled={busy || guess.blocks}>
            {tr("skip")}
          </Button>
        </>
      }
    >
      <KvRows
        boxed
        rows={[
          [t("request"), <bdi key="s">{r.subject}</bdi>],
          [t("openFor"), t("days", { n: days })],
        ]}
      />
      <Field label={t("how")}>
        {() => (
          <RadioGroup value={rating} onValueChange={setRating} aria-label={t("how")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {RATINGS.map((x) => (
              <RadioOption key={x} value={x} title={t(`r${x}`)} />
            ))}
          </RadioGroup>
        )}
      </Field>
      <Field label={t("comment")} error={guess.blocks ? tw("looksLike") : undefined}>
        <Textarea value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} rows={2} placeholder={t("placeholder")} />
      </Field>
      <NotPatientCheck guess={guess} />
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ side */

function Side({ r }: { r: ApiSupportDetails }) {
  const t = useTranslations("help.request")
  const tw = useTranslations("help.new")
  const tp = useTranslations("help.priority")
  const tl = useTranslations("help.requests")
  const locale = useLocale()
  const { area, page, person, replyTime, dayTime } = useSupportText()
  const x = r.technical
  const shared: string[] = []
  if (x) {
    if (x.page) shared.push(t("screen", { screen: page(x.page) }))
    if (x.release) shared.push(t("release", { v: `⁦${x.release}⁩`, browser: x.browser ?? "" }))
    else if (x.browser) shared.push(x.browser)
    if (x.branch) shared.push(tw("branchLine", { branch: bi(both(x.branch.name_en, x.branch.name_ar), locale) }))
    if (x.error_code) shared.push(t("lastError", { error: `${x.error_code === "network" ? tw("noConnection") : `⁦${x.error_code}⁩`}${x.error_at ? ` · ${dayTime(x.error_at)}` : ""}` }))
  }
  if (r.source) shared.push(tw(r.source.kind === "guide" ? "fromGuide" : "fromArticle", { title: bi(both(r.source.title_en, r.source.title_ar), locale) }))
  const minutes = r.first_reply_minutes
  const answered = r.first_reply_at !== null
  return (
    <>
      <Card title={t("details")}>
        <KvRows
          rows={[
            [t("priority"), r.priority ? <PriorityText key="p" p={r.priority} /> : tl("idea")],
            [t("area"), area(r.area)],
            [t("branch"), r.branch ? bi(both(r.branch.name_en, r.branch.name_ar), locale) : t("allBranches")],
            [t("openedBy"), r.opened_by.name ? person({ name: r.opened_by.name, name_ar: r.opened_by.name_ar }) : "—"],
            [t("opened"), dayTime(r.opened_at)],
            ...(r.support_name ? [[t("with"), t("withText", { name: r.support_name })] as [string, string]] : []),
            ...(r.follows ? [[t("followsLabel"), <Link key="f" href={requestHref(r.follows)} className="text-primary hover:underline"><Latin>{r.follows}</Latin></Link>] as [string, React.ReactNode]] : []),
          ]}
        />
      </Card>
      {(answered || r.status !== "closed") && (
        <Card title={t("replyTime")}>
          <div className="flex items-start gap-3">
            <Icon name={answered ? "tick-circle" : "timer-1"} size={20} className={cn("shrink-0", answered ? "text-success" : "text-muted-foreground")} />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm text-foreground">
                {!answered ? t("waitFirst") : minutes === null ? dayTime(r.first_reply_at!) : t("firstReply", { h: Math.floor(minutes / 60), m: minutes % 60 })}
              </span>
              {r.reply_time && r.priority && <span className="text-xs text-muted-foreground">{t("target", { p: tp(r.priority), target: replyTime(r.reply_time, false) })}</span>}
            </div>
          </div>
        </Card>
      )}
      {shared.length > 0 && (
        <Card title={t("shared")} description={t("keepOut")}>
          <ul className="flex flex-col gap-2 text-xs text-muted-foreground">
            {shared.map((line) => (
              <li key={line} className="flex items-center gap-2">
                <Icon name="document-text" size={16} className="shrink-0" />
                {line}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ page */

function LoadingThread() {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6" aria-busy="true">
      <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-7 w-72 max-w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </section>
      <Skeleton className="h-64 w-full rounded-xl max-md:hidden" />
    </div>
  )
}

/** One request on a real session (HLP-10). */
function LiveRequestPage({ number }: { number: string }) {
  const t = useTranslations("help.request")
  const ta = useTranslations("help.actions")
  const tn = useTranslations("shell.nav")
  const tg = useTranslations("help.tabs")
  const read = useHelpRead(number || null, (key, signal) => getSupportRequest(key, signal))
  const [older, setOlder] = React.useState<{ rows: ApiSupportMessage[]; more: boolean } | null>(null)
  const [loadingOlder, setLoadingOlder] = React.useState(false)
  const [closing, setClosing] = React.useState(false)
  const [removing, setRemoving] = React.useState<Removing | null>(null)
  const thread = read.data
  const r = thread?.data

  /** New content brings the newest messages; older ones on the screen stay when the two still meet, and are asked again otherwise. */
  const take = (next: ApiSupportThread) => {
    const from = next.messages[0]?.id ?? 0
    const shown = [...(older?.rows ?? []), ...(thread?.messages ?? [])]
    const keep = older && shown.some((m) => m.id === from) ? shown.filter((m) => m.id < from) : null
    setOlder(keep && keep.length > 0 ? { rows: keep, more: older!.more } : null)
    read.set(next)
  }
  useChanges(number, r?.revision ?? null, take)

  /** After closing or removing: everything from the server again, so nothing removed stays on the screen. */
  const again = async () => {
    setClosing(false)
    setRemoving(null)
    if (!r) return
    try {
      const next = await checkSupportRequest(number, r.revision)
      if (!next.changed) return
      setOlder(null)
      read.set(next)
    } catch {
      setOlder(null)
      read.reload()
    }
  }
  const loadOlder = async () => {
    const first = (older?.rows[0] ?? thread?.messages[0])?.id
    if (!first || loadingOlder) return
    setLoadingOlder(true)
    try {
      const got = await olderSupportMessages(number, first)
      setOlder((o) => ({ rows: [...got.messages, ...(o?.rows ?? [])], more: got.more }))
    } catch {
      toast.error(t("olderFailed"), { description: t("tryLater"), retry: () => void loadOlder() })
    } finally {
      setLoadingOlder(false)
    }
  }

  const crumbs = [
    { label: tn("help"), href: HELP_HREF },
    { label: tg("requests"), href: REQUESTS_HREF },
  ]
  if (read.state === "missing") {
    return (
      <>
        <PageTitle title={t("notFound")} crumbs={crumbs} back={REQUESTS_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="message-question"
              title={t("notFound")}
              description={t("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={REQUESTS_HREF}>{tg("requests")}</Link>
                </Button>
              }
            />
          </div>
        </PageContainer>
      </>
    )
  }

  const closed = r?.status === "closed"
  const closes = !!r && !closed && holdsPermission("help.requests.close")
  const creates = holdsPermission("help.requests.create")
  const newHref = r && closed ? `${NEW_REQUEST_HREF}?follows=${encodeURIComponent(r.number)}` : NEW_REQUEST_HREF
  const messages = [...(older?.rows ?? []), ...(thread?.messages ?? [])]
  const more = older ? older.more : (thread?.more ?? false)
  return (
    <>
      <PageTitle title={number} crumbs={crumbs} back={REQUESTS_HREF} />
      <MobilePageBar
        back={REQUESTS_HREF}
        title={<Latin>{number}</Latin>}
        items={[
          ...(closes ? [{ key: "close", icon: "tick-circle" as const, label: ta("closeRequest"), onSelect: () => setClosing(true) }] : []),
          ...(creates ? [{ key: "new", icon: "add" as const, label: ta("newRequest"), href: newHref }] : []),
        ]}
      />
      <PageContainer>
        {closes && (
          <PageHeader
            className="max-md:hidden"
            actions={
              <Button variant="outline" onClick={() => setClosing(true)}>
                <Icon name="tick-circle" size={18} />
                {ta("closeRequest")}
              </Button>
            }
          />
        )}
        {read.state === "error" && <HelpLoadFailed onRetry={read.reload} />}
        {read.state === "loading" && <LoadingThread />}
        {r && (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
            <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-5 items-center rounded-sm bg-secondary px-2 text-xs font-medium text-muted-foreground">
                  <Latin>{r.number}</Latin>
                </span>
                <SupportStatus status={r.status} />
              </div>
              <h2 dir="auto" className="text-xl font-semibold text-foreground">
                {r.subject || "—"}
              </h2>
              {r.follows && <p className="text-xs text-muted-foreground">{t("follow", { number: `⁦${r.follows}⁩` })}</p>}
              <details className="rounded-[10px] border md:hidden">
                <summary className="cursor-pointer p-3 text-sm font-medium text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{t("details")}</summary>
                <div className="flex flex-col gap-4 p-3 pt-0">
                  <Side r={r} />
                </div>
              </details>
              {more && (
                <Button variant="outline" size="sm" className="self-center" onClick={() => void loadOlder()} loading={loadingOlder}>
                  {t("older")}
                </Button>
              )}
              <ol className="flex flex-col gap-3" aria-live="polite">
                {messages.map((m) => (
                  <Message key={m.id} m={m} number={r.number} onRemove={setRemoving} />
                ))}
              </ol>
              {closed ? (
                <>
                  <Note>{t("closed")}</Note>
                  <p className="text-xs text-muted-foreground">{t("kept")}</p>
                  {creates && (
                    <Button variant="outline" className="self-start" asChild>
                      <Link href={newHref}>
                        <Icon name="add" size={18} />
                        {ta("newRequest")}
                      </Link>
                    </Button>
                  )}
                </>
              ) : (
                holdsPermission("help.requests.reply") && <Reply r={r} onThread={take} onReload={() => void read.reload()} />
              )}
            </section>
            <div className="flex min-w-0 flex-col gap-4 max-md:hidden xl:gap-6">
              <Side r={r} />
            </div>
          </div>
        )}
      </PageContainer>
      {closing && r && <CloseDialog r={r} onDone={() => void again()} onOpenChange={setClosing} />}
      {removing && r && <RemoveDialog number={r.number} what={removing} onDone={() => void again()} onOpenChange={(open) => !open && setRemoving(null)} />}
    </>
  )
}

/** The API on a real session, the sample content in the sample build. A move to another request starts from nothing. */
export function RequestRoute() {
  const number = useSearchParams().get("id") ?? ""
  return useSampleData() ? <RequestPage /> : <LiveRequestPage key={number} number={number} />
}
