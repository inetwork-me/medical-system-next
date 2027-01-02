"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import {
  ApiError,
  changeMailThread,
  openMailMessage,
  openMessagePage,
  replyToMail,
  uploadMailFile,
  type ApiComposeFile,
  type ApiMailEvent,
  type ApiMailLine,
  type ApiMailLinkRow,
  type ApiMailMessage,
  type ApiMailReplyCard,
  type ApiMailShort,
  type ApiMessagePage,
} from "@/lib/api"
import { clinicToday, riyadhDayOf } from "@/lib/calendar"
import { isTabEnabled } from "@/lib/modules"
import { holdsPermission, readSignedIn } from "@/lib/permissions"
import { Link, useRouter } from "@/i18n/navigation"
import { ActionMenu } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer } from "@/components/shell/page"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useLive } from "./chat-live"
import { MessagesInner, NoAccess } from "./frame"
import { mailboxHref, partnerHref } from "./href"
import { LiveAssignDialog, LiveLinkDialog, MAIL_LINK_ICON, useLinkText, useLinkableText } from "./inbox-live-dialogs"
import { BoxMark, LoadFailed } from "./inbox-live-parts"
import { Chips, FileFrame, FileRow, FromLine, linkHref } from "./inbox-live-reading"
import { reloadInboxCounts } from "./inbox-live-store"
import { FILES_MAX, FILE_MAX, FILE_TYPES, newKey } from "./mail-files"
import { IconTile, KvRows, LogoTile, MsgCard, Note } from "./parts"

/* Message on the API (MSG-05): the page of message-page.tsx with one read for the conversation; the text of an earlier message is read when it is opened. */

type State = { attempt: number; page: ApiMessagePage | null; why: "gone" | "closed" | "failed" | null }
type Change = (patch: (p: ApiMessagePage) => Partial<ApiMessagePage>) => void

/** The number in the address. A link with a sample key opens "Email not found". */
const idOf = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null)

export function LiveMessagePage() {
  const id = idOf(useSearchParams().get("id"))
  return holdsPermission("messages.mail.read") ? <Loader key={id} id={id} /> : <Closed />
}

function useTitle(title: string) {
  const t = useTranslations("messages")
  usePageTitle({
    title,
    back: "/messages",
    crumbs: [
      { label: t("title"), href: "/messages" },
      { label: t("inbox.title"), href: "/messages" },
    ],
  })
}

function Closed() {
  useTitle(useTranslations("messages")("titles.message"))
  return (
    <PageContainer>
      <NoAccess />
    </PageContainer>
  )
}

/** One read per visit: the API logs the opening of patient mail and of shared mail. */
function Loader({ id }: { id: number | null }) {
  const { t, pick } = useLive()
  const [attempt, setAttempt] = React.useState(0)
  const [state, setState] = React.useState<State>({ attempt: 0, page: null, why: id === null ? "gone" : null })

  React.useEffect(() => {
    if (id === null) return
    const stop = new AbortController()
    const markRead = () => {
      changeMailThread(id, { unread: false })
        .then(() => reloadInboxCounts())
        .catch(() => toast.error(t("inboxLive.readFailed"), { description: t("inboxLive.failedText"), retry: markRead }))
    }
    openMessagePage(id, stop.signal)
      .then(({ data }) => {
        if (stop.signal.aborted) return
        setState({ attempt, page: data, why: null })
        if (data.unread) markRead()
      })
      .catch((e: unknown) => {
        if (stop.signal.aborted) return
        const status = e instanceof ApiError ? e.status : 0
        setState({ attempt, page: null, why: status === 404 ? "gone" : status === 403 ? "closed" : "failed" })
      })
    return () => stop.abort()
    // `t` only words the toast: a new language must not read, and log, the email again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt])

  const { page, why } = state
  const loading = state.attempt !== attempt || (!page && !why)
  useTitle(page ? pick(page.subject, page.subject) : t("titles.message"))

  if (loading)
    return (
      <MessagesInner tab="inbox">
        <PageSkeleton />
      </MessagesInner>
    )
  if (page)
    return (
      <Conversation
        th={page}
        change={(patch) => setState((s) => (s.page ? { ...s, page: { ...s.page, ...patch(s.page) } } : s))}
        close={() => setState((s) => ({ ...s, page: null, why: "closed" }))}
      />
    )
  if (why === "failed")
    return (
      <MessagesInner tab="inbox">
        <LoadFailed title={t("inboxLive.openFailed")} onRetry={() => setAttempt((n) => n + 1)} />
      </MessagesInner>
    )
  const closed = why === "closed"
  return (
    <MessagesInner tab="inbox">
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon={closed ? "lock" : "sms"}
          title={closed ? t("message.noAccess") : t("message.notFound")}
          description={closed ? t("message.noAccessText") : t("message.notFoundText")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href="/messages">{t("message.backToInbox")}</Link>
            </Button>
          }
        />
      </div>
    </MessagesInner>
  )
}

function PageSkeleton() {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6" aria-busy="true">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="rounded-[14px] border bg-card p-4 md:p-6">
          <SkeletonRow cells={[320]} />
          <SkeletonRow cells={[90, 90]} />
        </div>
        <div className="rounded-[14px] border bg-card p-4 md:p-6">
          <SkeletonRow cells={[36, 200, 60]} />
          <SkeletonRow cells={[420]} />
          <SkeletonRow cells={[360]} />
        </div>
      </div>
      <div className="rounded-[14px] border bg-card p-4">
        <SkeletonRow cells={[40, 180]} />
        <SkeletonRow cells={[40, 180]} />
      </div>
    </div>
  )
}

/** A line for the Activity card, until the next read brings the server's own. */
function mine(kind: string, more: Partial<ApiMailEvent> = {}): ApiMailEvent {
  const me = { id: Number(readSignedIn()?.user ?? 0), name_en: "", name_ar: "", you: true }
  return { id: -Date.now(), at: new Date().toISOString(), kind, ref: null, actor: me, subject: null, ...more }
}

function Conversation({ th, change, close }: { th: ApiMessagePage; change: Change; close: () => void }) {
  const { t, pick } = useLive()
  const router = useRouter()
  const [dlg, setDlg] = React.useState<null | "assign" | "link">(null)
  const [busy, setBusy] = React.useState(false)
  const canAssign = holdsPermission("messages.mail.assign")
  const partner = isTabEnabled("messages", "partners") ? th.partner : null
  const canLink = holdsPermission("messages.mail.link")
  const onOpenChange = (o: boolean) => {
    if (!o) setDlg(null)
  }

  const archive = () => {
    setBusy(true)
    changeMailThread(th.id, { archived: true })
      .then(() => {
        void reloadInboxCounts()
        toast.info(t("toasts.archived"), { description: t("toasts.archivedText") })
        router.push("/messages")
      })
      .catch(() => {
        setBusy(false)
        toast.error(t("inboxLive.archiveFailed"), { description: t("inboxLive.saveFailedText"), retry: archive })
      })
  }

  return (
    <>
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/messages" aria-label={t("actions.back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("titles.message")}</h1>
        <ActionMenu
          title={pick(th.subject, th.subject)}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("actions.more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[
            [
              canAssign && { key: "assign", icon: "user-tag", label: t("actions.assign"), onSelect: () => setDlg("assign") },
              canLink && { key: "link", icon: "link-2", label: t("actions.linkRecord"), onSelect: () => setDlg("link") },
              { key: "archive", icon: "archive", label: t("actions.archive"), onSelect: archive, disabled: busy },
              partner && { key: "partner", icon: "buildings", label: t("actions.openPartner"), href: partnerHref(String(partner.id)) },
            ],
          ]}
        />
      </div>
      <MessagesInner
        tab="inbox"
        actions={
          (canLink || canAssign) && (
            <>
              {canLink && (
                <Button variant="outline" onClick={() => setDlg("link")}>
                  <Icon name="link-2" size={18} />
                  {t("actions.linkRecord")}
                </Button>
              )}
              {canAssign && (
                <Button onClick={() => setDlg("assign")}>
                  <Icon name="user-tag" size={18} />
                  {t("actions.assign")}
                </Button>
              )}
            </>
          )
        }
      >
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4">
            <SubjectCard th={th} partner={partner} />
            {th.earlier.map((m) => (
              <Earlier key={m.id} thread={th.id} m={m} />
            ))}
            <Latest th={th} />
            <Reply th={th} change={change} />
          </div>
          <div className="flex flex-col gap-4">
            <Linked th={th} onLink={canLink ? () => setDlg("link") : undefined} />
            {partner && <PartnerCard p={partner} />}
            <WhoSees th={th} />
            <Activity th={th} />
          </div>
        </div>
      </MessagesInner>
      {dlg === "assign" && (
        <LiveAssignDialog
          thread={th}
          onOpenChange={onOpenChange}
          onDone={(assignee) => {
            change((p) => ({ assignee, events: [...p.events, mine("assigned", { subject: { ...assignee, you: String(assignee.id) === readSignedIn()?.user } })] }))
            void reloadInboxCounts()
          }}
        />
      )}
      {dlg === "link" && (
        <LiveLinkDialog
          thread={th}
          onOpenChange={onOpenChange}
          onDone={({ links, visible }, later, picked) => {
            if (!visible) {
              // The patient is outside the care team of the person who linked it: the email is closed to them now.
              void reloadInboxCounts()
              return close()
            }
            change((p) => ({
              link_replies: later,
              links: links.map((x) => ({ ...x, detail: x.kind === picked.kind && x.ref === picked.ref ? picked : (p.links.find((o) => o.kind === x.kind && o.ref === x.ref)?.detail ?? null) })),
              events: [...p.events, mine("linked", { ref: `${picked.kind}:${picked.ref}` })],
            }))
          }}
        />
      )}
    </>
  )
}

/* ------------------------------------------------------------------ main column */

function SubjectCard({ th, partner }: { th: ApiMessagePage; partner: ApiMessagePage["partner"] }) {
  const { t, pick, dates } = useLive()
  const s = th.started
  return (
    <section className="flex flex-col gap-3 rounded-[14px] border bg-card p-4 md:p-6">
      <h2 className="text-xl font-semibold text-foreground md:text-2xl">{pick(th.subject, th.subject)}</h2>
      {s && (
        <p className="text-xs text-muted-foreground">
          {t("message.count", { n: th.message_count, date: dates.dayMonth(new Date(s.at)), who: s.you ? t("message.you") : pick(s.name, s.name), g: s.you ? "you" : "other" })}
        </p>
      )}
      <Chips box={<BoxMark box={th.mailbox} />} th={th} partner={partner} />
    </section>
  )
}

function Paragraphs({ body }: { body: string[] }) {
  const { pick } = useLive()
  return body.map((p, i) => (
    <p key={i} className="whitespace-pre-wrap">
      {pick(p, p)}
    </p>
  ))
}

function Queued({ m }: { m: ApiMailMessage }) {
  const { t } = useLive()
  const tc = useTranslations("common")
  return m.delivery === "queued" ? <Note icon="clock">{t("composeLive.queued", { label: tc("availability.thirdParty") })}</Note> : null
}

/** One line; opening it reads the message once. */
function Earlier({ m, thread }: { m: ApiMailLine; thread: number }) {
  const { t, pick, dates, clockText } = useLive()
  const short = (p: ApiMailShort) => (p.you ? t("message.You") : pick(p.en, p.ar))
  const [open, setOpen] = React.useState(false)
  const [full, setFull] = React.useState<ApiMailMessage | "loading" | "failed" | null>(null)
  const load = () => {
    setFull("loading")
    openMailMessage(thread, m.id)
      .then((r) => setFull(r.data))
      .catch(() => setFull("failed"))
  }
  const toggle = () => {
    if (!open && full === null) load()
    setOpen(!open)
  }
  return (
    <section className="rounded-xl border bg-card">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-4 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:px-6"
      >
        <Icon name="message-text" size={18} className="shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs font-medium text-foreground">{t("message.arrow", { a: short(m.from_short), b: m.to_short.map(short).join("، ") })}</span>
          <span className="text-xs text-muted-foreground">{pick(m.summary, m.summary)}</span>
        </span>
        <span className="hidden shrink-0 text-xs text-muted-foreground md:inline">
          {dates.dayMonth(new Date(m.at))} {clockText(m.at)}
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm text-foreground md:px-6">
          {full === "failed" ? (
            <LoadFailed title={t("inboxLive.openFailed")} onRetry={load} />
          ) : full === null || full === "loading" ? (
            <div aria-busy="true">
              <SkeletonRow cells={[320]} />
            </div>
          ) : (
            <>
              <Queued m={full} />
              <Paragraphs body={full.body} />
              {full.files.map((f) => (
                <FileRow key={f.id} file={f} />
              ))}
            </>
          )}
        </div>
      )}
    </section>
  )
}

function Latest({ th }: { th: ApiMessagePage }) {
  const { t, dates, clockText } = useLive()
  const m = th.latest
  if (!m) return null
  const at = new Date(m.at)
  const time = clockText(m.at)
  return (
    <section className="flex flex-col gap-3.5 rounded-[14px] border bg-card p-4 md:p-6">
      <FromLine th={th} m={m} time={riyadhDayOf(m.at) === clinicToday() ? t("time.today", { time }) : `${dates.dayMonth(at)} ${time}`} />
      {m.encrypted && (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Icon name="lock" size={14} />
          {t("message.encrypted")}
        </span>
      )}
      <Queued m={m} />
      <div className="flex flex-col gap-3.5 text-sm text-foreground">
        <Paragraphs body={m.body} />
      </div>
      {m.files.map((f) => (
        <FileRow key={f.id} file={f} />
      ))}
    </section>
  )
}

function Reply({ th, change }: { th: ApiMessagePage; change: Change }) {
  const { t, pick, l } = useLive()
  const { mailbox } = th
  if (th.reply) return <ReplyCard th={th} card={th.reply} change={change} />
  // Read only on the mailbox, or a role without replies: the reason. Nobody to answer: no card.
  if (mailbox.level !== "read") return null
  return (
    <MsgCard title={t("message.reply")}>
      <Note icon="lock">{t("message.readOnly", { box: mailbox.kind === "shared" ? pick(mailbox.address, mailbox.name_ar) : l(mailbox.address) })}</Note>
    </MsgCard>
  )
}

/** From the mailbox to the sender, Use template, message, signature, attach, Send reply. The text stays when sending fails. */
function ReplyCard({ th, card, change }: { th: ApiMessagePage; card: ApiMailReplyCard; change: Change }) {
  const { t, pick, l, locale } = useLive()
  const tc = useTranslations("common")
  const { mailbox } = th
  const [text, setText] = React.useState("")
  const [files, setFiles] = React.useState<ApiComposeFile[]>([])
  const [template, setTemplate] = React.useState<number | null>(null)
  const [tried, setTried] = React.useState(false)
  const [refused, setRefused] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [uploading, setUploading] = React.useState(false)
  const [sendKey, setSendKey] = React.useState(newKey)
  const fileInput = React.useRef<HTMLInputElement>(null)
  const latest = React.useRef<{ send: () => Promise<void>; upload: (files: File[]) => Promise<void> } | null>(null)
  // The plain value for the text itself, without the direction marks the screen adds.
  const plain = (en: string, ar: string) => (locale === "ar" ? ar || en : en || ar)

  const applyTemplate = (id: number) => {
    const tpl = card.templates.find((x) => x.id === id)
    if (!tpl) return
    const body = plain(tpl.text_en, tpl.text_ar).replaceAll("{first_name}", card.to.name.trim().split(/\s+/)[0] ?? "")
    setText((cur) => (cur.trim() ? `${cur.trim()}\n\n${body}` : body))
    setTemplate(id)
    setRefused(false)
    toast.info(t("toasts.templateApplied"), { description: t("toasts.templateAppliedText") })
  }

  const upload = async (picked: File[]) => {
    setUploading(true)
    const results = await Promise.allSettled(picked.map(uploadMailFile))
    const added = results.flatMap((r) => (r.status === "fulfilled" ? [r.value.data] : []))
    const failed = picked.filter((_, i) => results[i].status === "rejected")
    setUploading(false)
    if (added.length) {
      setFiles((x) => [...x, ...added])
      toast.info(t("toasts.fileAttached"), { description: added.map((f) => l(f.name)).join(", ") })
    }
    if (failed.length) toast.error(t("composeLive.uploadFailed"), { description: failed.map((f) => l(f.name)).join(", "), retry: () => void latest.current?.upload(failed) })
  }
  const attach = (list: FileList | null) => {
    if (!list?.length || uploading) return
    const picked = [...list]
    if (files.length + picked.length > FILES_MAX) return void toast.warning(t("composeLive.filesMax", { n: FILES_MAX }))
    const good = picked.filter((f) => FILE_TYPES.includes(f.type) && f.size <= FILE_MAX)
    if (good.length < picked.length) toast.warning(t("composeLive.fileRule"), { description: picked.filter((f) => !good.includes(f)).map((f) => l(f.name)).join(", ") })
    if (good.length) void upload(good)
  }

  const send = async () => {
    setTried(true)
    if (!text.trim() || busy || uploading) return
    setBusy(true)
    setRefused(false)
    try {
      const { data } = await replyToMail(th.id, { text: text.trim(), files: files.map((f) => f.id), template_id: template, send_key: sendKey })
      change((p) => {
        // A repeat of the same key answers with the reply that is already on the page.
        if (p.latest?.id === data.message.id) return { events: data.events }
        return { earlier: p.latest ? [...p.earlier, p.latest] : p.earlier, latest: data.message, message_count: p.message_count + 1, last_at: data.message.at, events: data.events }
      })
      // The first try arrived but its answer was lost, and the text was changed since: the newer text stays in the box. The stored body ends with the signature.
      const bare = (x: string) => x.replace(/\s+/g, "")
      if (bare(data.message.body.join("")).startsWith(bare(text))) setText("")
      setFiles([])
      setTemplate(null)
      setTried(false)
      setSendKey(newKey())
      const from = mailbox.kind === "shared" ? pick(mailbox.address, mailbox.name_ar) : l(mailbox.address)
      const sent = data.message.encrypted ? t("toasts.replySentEnc", { from }) : t("toasts.replySentText", { from })
      toast.success(t("toasts.replySent"), { description: `${sent} · ${tc("availability.thirdParty")}` })
    } catch (e) {
      const errors = e instanceof ApiError ? e.fieldErrors : undefined
      if (errors?.text?.includes("patient_data")) setRefused(true)
      else if (errors?.files) toast.warning(t("composeLive.fileGone"), { description: t("composeLive.fileGoneText") })
      else toast.error(t("inboxLive.replyFailed"), { description: t("composeLive.sendFailedText"), retry: () => void latest.current?.send() })
    }
    setBusy(false)
  }
  // A retry from a toast works with the form as it is then.
  React.useEffect(() => {
    latest.current = { send, upload }
  })

  return (
    <section className="flex flex-col gap-3 rounded-[14px] border bg-card p-4 md:p-6">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{t("message.reply")}</h2>
          <p className="text-xs text-muted-foreground">{t("message.replyFrom", { from: l(mailbox.address), to: pick(card.to.name, card.to.name) })}</p>
        </div>
        {card.templates.length > 0 && (
          <ActionMenu
            title={t("message.partnerTemplates")}
            trigger={
              <Button variant="outline">
                <Icon name="document-text" size={18} />
                {t("message.useTemplate")}
              </Button>
            }
            groups={[card.templates.map((x) => ({ key: String(x.id), icon: "document-text" as const, label: pick(x.name_en, x.name_ar), onSelect: () => applyTemplate(x.id) }))]}
          />
        )}
      </div>
      <Field label={t("message.message")} error={tried && !text.trim() ? t("message.errEmpty") : undefined}>
        <Textarea
          value={text}
          maxLength={50000}
          onChange={(e) => {
            setText(e.target.value)
            setRefused(false)
          }}
          placeholder={t("message.placeholder")}
          rows={4}
        />
      </Field>
      {refused && (
        <Note tone="destructive" icon="danger">
          <span className="font-medium">{t("check.title")}</span> · {t("check.sub")}
        </Note>
      )}
      {files.map((f) => (
        <FileFrame key={f.id} file={f}>
          <Button variant="ghost" size="icon" onClick={() => setFiles((x) => x.filter((o) => o.id !== f.id))} disabled={busy} aria-label={t("message.remove")}>
            <Icon name="trash" size={20} />
          </Button>
        </FileFrame>
      ))}
      {card.signature && <p className="text-xs text-muted-foreground">{t("message.signature", { sig: pick(card.signature.en, card.signature.ar) })}</p>}
      <div className="flex items-center gap-2">
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={FILE_TYPES.join(",")}
          onChange={(e) => {
            attach(e.target.files)
            e.target.value = ""
          }}
        />
        <Button variant="ghost" size="icon" onClick={() => fileInput.current?.click()} disabled={busy || uploading} aria-label={t("message.attach")}>
          <Icon name="paperclip-2" size={20} />
        </Button>
        {uploading && <span className="text-xs text-muted-foreground">{t("composeLive.uploading")}</span>}
        <span className="flex-1" />
        <Button onClick={() => void send()} disabled={busy || uploading}>
          <Icon name="send-2" size={18} />
          {busy ? t("message.sending") : t("message.send")}
        </Button>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ side */

/** A linked record as the search shows it; one this person may not open shows its number only. */
function useLinkedText() {
  const full = useLinkableText()
  const short = useLinkText()
  return (x: ApiMailLinkRow) => (x.detail ? full(x.detail) : short(x))
}

/** The number that found it: a reference rather than the patient it led to. */
const FOUND_BY = ["claim", "invoice", "request", "contract", "visit", "patient"]

function Linked({ th, onLink }: { th: ApiMessagePage; onLink?: () => void }) {
  const { t } = useLive()
  const text = useLinkedText()
  const auto = th.links.filter((x) => x.auto).sort((a, x) => FOUND_BY.indexOf(a.kind) - FOUND_BY.indexOf(x.kind))[0]
  return (
    <MsgCard title={t("message.linked")} sub={th.links.length ? (auto ? t("message.linkedAuto", { what: t(`message.what.${auto.kind}`) }) : t("message.linkedHand")) : t("message.noLinks")}>
      {th.links.length > 0 && (
        <ul className="flex flex-col">
          {th.links.map((x) => {
            const href = linkHref(x)
            const { title, sub } = text(x)
            const row = (
              <>
                <IconTile icon={MAIL_LINK_ICON[x.kind]} className="bg-accent text-primary" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{title}</span>
                  {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
                </span>
                {href && <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground rtl:-scale-x-100" />}
              </>
            )
            return (
              <li key={`${x.kind}:${x.ref}`} className="border-b last:border-b-0">
                {href ? (
                  <Link href={href} className="flex items-center gap-2.5 py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    {row}
                  </Link>
                ) : (
                  <div className="flex items-center gap-2.5 py-2.5">{row}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {onLink && (
        <Button variant="outline" className="w-full" onClick={onLink}>
          <Icon name="link-2" size={18} />
          {th.links.length ? t("message.linkAnother") : t("message.linkOne")}
        </Button>
      )}
    </MsgCard>
  )
}

function PartnerCard({ p }: { p: NonNullable<ApiMessagePage["partner"]> }) {
  const { t, personName } = useLive()
  return (
    <MsgCard title={t("message.partner")}>
      <div className="flex items-center gap-2.5">
        <LogoTile initials={p.initials} tone={p.tone} size={40} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium text-foreground">{personName(p)}</span>
          <span className="text-xs text-muted-foreground">{t("message.partnerLine", { type: t(`partnerType.${p.type}`), n: p.open_count })}</span>
        </span>
      </div>
      <Button variant="outline" className="w-full" asChild>
        <Link href={partnerHref(String(p.id))}>{t("actions.openPartner")}</Link>
      </Button>
    </MsgCard>
  )
}

function WhoSees({ th }: { th: ApiMessagePage }) {
  const { t, pick, l } = useLive()
  const { mailbox } = th
  const shared = mailbox.kind === "shared"
  const patient = th.links.some((x) => x.patient)
  return (
    <MsgCard title={t("message.who")}>
      <KvRows
        rows={[
          [t("message.mailbox"), shared ? t("message.boxShared", { box: pick(mailbox.short, l(mailbox.address)) }) : t("message.boxPersonal")],
          [t("message.people"), shared ? t("message.peopleN", { n: mailbox.people }) : t("message.onlyYou")],
          [t("message.patientData"), patient ? t("message.careTeam") : t("message.everyone"), patient ? "warning" : undefined],
          [t("message.yourAccess"), t(`access.${mailbox.level}`), "success"],
        ]}
      />
      {shared && holdsPermission("messages.account.manage") && (
        <Button variant="outline" className="w-fit" asChild>
          <Link href={mailboxHref(String(mailbox.id))}>{t("message.mailboxAccess")}</Link>
        </Button>
      )}
    </MsgCard>
  )
}

const EVENTS = ["archived", "assigned", "linked", "replied", "repliedEnc", "sent", "sentEnc", "sentRedacted", "sentAsIs"] as const
type EventKind = (typeof EVENTS)[number]

function Activity({ th }: { th: ApiMessagePage }) {
  const { t, l, personName, dates, clockText } = useLive()
  const text = useLinkedText()
  const today = clinicToday()
  /** "Fahad Al-Otaibi", "Claim CLM-1": the record as it is linked now, else its number. */
  const record = (ref: string) => {
    const x = th.links.find((o) => `${o.kind}:${o.ref}` === ref)
    return x ? text(x).title : l(ref.slice(ref.indexOf(":") + 1))
  }
  const words = (e: ApiMailEvent) =>
    t(`inboxLive.event.${e.kind as EventKind}`, { you: e.actor?.you ? "yes" : "no", who: e.actor ? personName(e.actor) : "–", name: e.subject ? personName(e.subject) : e.ref ? record(e.ref) : "–" })
  // A kind this screen has no words for is left out.
  const events = th.events.filter((e) => (EVENTS as readonly string[]).includes(e.kind))
  return (
    <MsgCard title={t("message.activity")}>
      {events.length ? (
        <ul className="flex flex-col gap-3">
          {events.map((e) => {
            const at = new Date(e.at)
            return (
              <li key={e.id} className="flex items-start gap-2.5 text-xs">
                <span className="w-12 shrink-0 font-medium text-muted-foreground tabular-nums">{riyadhDayOf(e.at) === today ? clockText(e.at) : dates.dayMonth(at)}</span>
                <span className="min-w-0 flex-1 text-foreground">{words(e)}</span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">{t("message.noActivity")}</p>
      )}
    </MsgCard>
  )
}
