"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, changeMailThread, downloadMailFile, openMailThread, type ApiInboxCounts, type ApiMailFile, type ApiMailLink, type ApiMailMessage, type ApiMailRow, type ApiMailThread } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { holdsPermission, readSignedIn } from "@/lib/permissions"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { contractHref } from "@/modules/billing/href"
import { patientHref } from "@/modules/patients/href"
import { visitHref } from "@/modules/records/href"
import { initialsOf, useLive } from "./chat-live"
import { composeHref, partnerHref, threadHref } from "./href"
import { LiveAssignDialog, LiveLinkDialog } from "./inbox-live-dialogs"
import { BoxChip, LoadFailed, Off, SenderMark, useLinkChip } from "./inbox-live-parts"
import { reloadInboxCounts } from "./inbox-live-store"
import { MiniChip, Note, PersonAvatar } from "./parts"

/* The reading pane of the inbox on the API (MSG-04): one email, its links and files, and Assign, Link and Archive. */

export function PickOne() {
  const t = useTranslations("messages")
  return <EmptyState icon="sms" title={t("inbox.pick")} description={t("inbox.pickText")} className="h-full justify-center" />
}

export function ReadingSkeleton() {
  return (
    <div className="flex flex-col gap-4 p-6" aria-busy="true">
      <SkeletonRow cells={[80, 80, 80]} />
      <SkeletonRow cells={[280]} />
      <SkeletonRow cells={[36, 200, 60]} />
      <SkeletonRow cells={[420]} />
      <SkeletonRow cells={[360]} />
    </div>
  )
}

type ListProps = {
  counts: ApiInboxCounts | null
  /** The open list still holds an archived email (a search, Sent). */
  staysAfterArchive: boolean
  dropRow: (id: number) => void
  patchRow: (id: number, patch: Partial<ApiMailRow>) => void
}

type Loaded = { attempt: number; thread: ApiMailThread | null; gone: boolean }

/** One read per opened email: the API logs it when the mail is linked to a patient or sits in a shared mailbox. */
export function Reading({ id, ...list }: { id: number } & ListProps) {
  const t = useTranslations("messages")
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<Loaded | null>(null)
  React.useEffect(() => {
    const stop = new AbortController()
    openMailThread(id, stop.signal)
      .then((r) => {
        if (!stop.signal.aborted) setData({ attempt, thread: r.data, gone: false })
      })
      .catch((e: unknown) => {
        if (!stop.signal.aborted) setData({ attempt, thread: null, gone: e instanceof ApiError && e.status === 404 })
      })
    return () => stop.abort()
  }, [id, attempt])

  if (!data || data.attempt !== attempt) return <ReadingSkeleton />
  if (data.gone) return <PickOne />
  if (!data.thread) return <LoadFailed title={t("inboxLive.openFailed")} onRetry={() => setAttempt((n) => n + 1)} className="p-6" />
  return <Thread {...list} th={data.thread} onChange={(patch) => setData((d) => (d?.thread ? { ...d, thread: { ...d.thread, ...patch } } : d))} />
}

/** Reply · Forward · Assign, link and archive icons; subject, from and to, time; chips; lock note; body; files; reply box. */
function Thread({ th, counts, staysAfterArchive, dropRow, patchRow, onChange }: ListProps & { th: ApiMailThread; onChange: (patch: Partial<ApiMailThread>) => void }) {
  const { t, pick, l } = useLive()
  const tc = useTranslations("common")
  const [dlg, setDlg] = React.useState<null | "assign" | "link">(null)
  const [busy, setBusy] = React.useState(false)
  const m = th.messages.at(-1)
  const patient = th.links.find((x) => x.patient)?.patient
  const close = (o: boolean) => {
    if (!o) setDlg(null)
  }

  const archive = () => {
    setBusy(true)
    changeMailThread(th.id, { archived: true })
      .then(() => {
        if (staysAfterArchive) onChange({ folder: "archive" })
        else dropRow(th.id)
        void reloadInboxCounts()
        toast.info(t("toasts.archived"), { description: t("toasts.archivedText") })
      })
      .catch(() => toast.error(t("inboxLive.archiveFailed"), { description: t("inboxLive.saveFailedText"), retry: archive }))
      .finally(() => setBusy(false))
  }

  return (
    <div className="flex min-h-full flex-col gap-4 p-6">
      <div className="flex items-start gap-2">
        {holdsPermission("messages.mail.reply") && (
          <Button variant="outline" size="sm" asChild>
            <Link href={threadHref(String(th.id))}>{t("actions.reply")}</Link>
          </Button>
        )}
        {holdsPermission("messages.mail.send") && (
          <Button variant="outline" size="sm" asChild>
            <Link href={composeHref({ forward: String(th.id) })}>
              <Icon name="forward" size={18} />
              {t("actions.forward")}
            </Link>
          </Button>
        )}
        {holdsPermission("messages.mail.assign") && (
          <Button variant="outline" size="sm" onClick={() => setDlg("assign")}>
            <Icon name="user-tag" size={18} />
            {t("actions.assign")}
          </Button>
        )}
        <span className="flex-1" />
        {holdsPermission("messages.mail.link") && (
          <Button variant="ghost" size="icon" onClick={() => setDlg("link")} aria-label={t("actions.linkRecord")}>
            <Icon name="link-2" size={20} />
          </Button>
        )}
        <Button variant="ghost" size="icon" onClick={archive} disabled={busy} aria-label={t("actions.archive")}>
          <Icon name="archive" size={20} />
        </Button>
      </div>
      <h3 className="text-lg font-semibold text-foreground">{pick(th.subject, th.subject)}</h3>
      {m && <FromLine th={th} m={m} />}
      <Chips box={<BoxChip counts={counts} id={th.mailbox_id} />} th={th} />
      {m?.delivery === "queued" && <Note icon="clock">{t("composeLive.queued", { label: tc("availability.thirdParty") })}</Note>}
      {patient && <Note icon="lock">{t("inbox.lock", { sex: patient.sex })}</Note>}
      {m && (
        <div className="flex flex-col gap-4 text-sm text-foreground">
          {m.body.map((p, i) => (
            <p key={i} className="whitespace-pre-wrap">
              {pick(p, p)}
            </p>
          ))}
        </div>
      )}
      {m?.files.map((f) => (
        <FileRow key={f.id} file={f} />
      ))}
      <span className="flex-1" />
      {holdsPermission("messages.mail.reply") && (
        <Link
          href={threadHref(String(th.id))}
          className="flex items-center gap-2 rounded-[10px] border border-input p-2 ps-3 text-start outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Icon name="paperclip-2" size={20} className="text-foreground" />
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{t("inbox.replyTo", { name: m ? l(m.from.name.split(" ")[0]) : "" })}</span>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">
            <Icon name="send-2" size={18} />
            {t("actions.reply")}
          </span>
        </Link>
      )}
      {dlg === "assign" && (
        <LiveAssignDialog
          thread={th}
          onOpenChange={close}
          onDone={(assignee) => {
            onChange({ assignee })
            void reloadInboxCounts()
          }}
        />
      )}
      {dlg === "link" && (
        <LiveLinkDialog
          thread={th}
          onOpenChange={close}
          onDone={({ links, visible }, later) => {
            if (!visible) {
              // The patient is outside the care team of the person who linked it: the email is closed to them now.
              dropRow(th.id)
              void reloadInboxCounts()
              return
            }
            onChange({ links, link_replies: later })
            patchRow(th.id, { link: links.find((x) => x.kind !== "visit") ?? null })
          }}
        />
      )}
    </div>
  )
}

export function FromLine({ th, m, time }: { th: Pick<ApiMailRow, "sender">; m: ApiMailMessage; time?: string }) {
  const { l, pick, when } = useLive()
  return (
    <div className="flex items-center gap-2.5">
      {/* Our own messages show the person who sent them; mail from outside shows the thread's sender mark. */}
      {m.from.staff ? <PersonAvatar initials={initialsOf(m.from.name)} /> : <SenderMark sender={th.sender} size={36} />}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">
          {pick(m.from.name, m.from.name)}
          {m.from.org && <> · {pick(m.from.org, m.from.org)}</>}
        </span>
        <span className="truncate text-xs text-muted-foreground">{l(`${m.from.email} → ${m.to.join(", ")}`)}</span>
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">{time ?? when(m.at)}</span>
    </div>
  )
}

/** Where a linked record opens, when its module is on and this person may open it. */
export function linkHref(x: ApiMailLink): string | undefined {
  if (x.patient) return isModuleEnabled("patients") && (holdsPermission("patients.view") || holdsPermission("patients.view.own")) ? patientHref(String(x.patient.id)) : undefined
  if (x.kind === "visit") return isModuleEnabled("records") && holdsPermission("records.visit.view") ? visitHref(x.ref) : undefined
  if (x.kind === "contract") return isModuleEnabled("billing") && isTabEnabled("billing", "contracts") && (holdsPermission("billing.contracts.view") || holdsPermission("billing.contracts.view.own")) ? contractHref(x.ref) : undefined
  return undefined
}

/** Mailbox · assigned (amber when you) · partner (Message page) · links (blue). Visits show only on the "Linked to" card of the Message page, as drawn. */
export function Chips({ box, th, partner }: { box: React.ReactNode; th: Pick<ApiMailThread, "assignee" | "links">; partner?: { id: number; name_en: string; name_ar: string } | null }) {
  const { t, personName } = useLive()
  const chip = useLinkChip()
  const mine = th.assignee !== null && String(th.assignee.id) === readSignedIn()?.user
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {box}
      {th.assignee && (
        <MiniChip icon="user-tag" tone={mine ? "warning" : undefined}>
          {mine ? t("chips.assignedYou") : t("message.assignedTo", { name: personName(th.assignee) })}
        </MiniChip>
      )}
      {partner && (
        <Link href={partnerHref(String(partner.id))} className="rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <MiniChip icon="buildings" tone="info">
            {t("chips.partner", { name: personName(partner) })}
          </MiniChip>
        </Link>
      )}
      {th.links
        .filter((x) => x.kind !== "visit")
        .map((x) => {
          const href = linkHref(x)
          const c = (
            <MiniChip icon="link-2" tone="primary">
              {chip(x)}
            </MiniChip>
          )
          return href ? (
            <Link key={`${x.kind}:${x.ref}`} href={href} className="rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              {c}
            </Link>
          ) : (
            <React.Fragment key={`${x.kind}:${x.ref}`}>{c}</React.Fragment>
          )
        })}
    </div>
  )
}

/** A file uploaded here can be downloaded (the API logs it). The files of received mail come with the mail service: their download is switched off. */
export function FileRow({ file }: { file: ApiMailFile }) {
  const { t } = useLive()
  const tc = useTranslations("common")
  const [busy, setBusy] = React.useState(false)
  const { id, name, stored } = file
  const get = () => {
    setBusy(true)
    downloadMailFile(id)
      .then((blob) => {
        saveBlob(blob, name)
        toast.info(t("toasts.pdf"), { description: t("toasts.pdfText") })
      })
      .catch(() => toast.error(t("inboxLive.downloadFailed"), { description: t("inboxLive.failedText"), retry: get }))
      .finally(() => setBusy(false))
  }
  const button = (
    <Button variant="ghost" size="icon" onClick={get} disabled={!stored || busy} aria-label={t("actions.download")}>
      <Icon name="document-download" size={22} />
    </Button>
  )
  return (
    <FileFrame file={file}>
      {stored ? (
        button
      ) : (
        <Off label={tc("availability.notAvailable")} className="items-end">
          {button}
        </Off>
      )}
    </FileFrame>
  )
}

/** Icon, name, kind and size of a file, with its button at the end. */
export function FileFrame({ file, children }: { file: Pick<ApiMailFile, "name" | "kind" | "size">; children: React.ReactNode }) {
  const { t, l } = useLive()
  return (
    <div className="flex items-center gap-3 rounded-[10px] border px-3 py-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
        <Icon name="document-text" size={18} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm text-foreground">{l(file.name)}</span>
        <span className="text-xs text-muted-foreground">{t("inboxLive.size", { kind: file.kind.toUpperCase(), n: String(Math.max(1, Math.round(file.size / 1024))) })}</span>
      </span>
      {children}
    </div>
  )
}
