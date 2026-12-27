"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import {
  ApiError,
  listMailPatientFiles,
  saveMailDraft,
  scanMail,
  sendMail,
  uploadMailFile,
  type ApiComposeContext,
  type ApiComposeFile,
  type ApiComposeMailbox,
  type ApiComposeParty,
  type ApiMailFinding,
  type ApiMailLink,
  type ApiSendMode,
  type MailFormInput,
} from "@/lib/api"
import { cn } from "@/lib/utils"
import type { Bi } from "@/lib/mock/bi"
import { holdsPermission } from "@/lib/permissions"
import { Link, useRouter } from "@/i18n/navigation"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useLive } from "./chat-live"
import { loadCompose, type ComposeStart } from "./compose-live-store"
import { NoAccess } from "./frame"
import { inboxHref } from "./href"
import { LiveLinkDialog, MAIL_LINK_ICON } from "./inbox-live-dialogs"
import { LoadFailed } from "./inbox-live-parts"
import { reloadInboxCounts } from "./inbox-live-store"
import { ChoiceCard, ChoiceGroup, IconTile, KvRows, MsgCard, Note } from "./parts"

/*
 * Messages > New message on the API (MSG-06): the same screen as the sample form in compose.tsx, reading and writing through
 * /api/messages. The server decides the mailboxes, records and files a person may use, checks the email for patient data and applies
 * the rules; the amber note here is a light copy of that check. The mail service is not connected: a sent email waits in the mailbox,
 * and every text that says it goes out carries the "not connected yet" label (D49).
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"]
const FILE_MAX = 10 * 1024 * 1024
const FILES_MAX = 20
const PEOPLE_MAX = 50

type Person = { name: Bi; email: string; short?: Bi; staff?: boolean; mobile?: boolean }
type Suggestion = Person & { sub: Bi }
type FormLink = ApiMailLink & { text?: { title: string; sub: string } }
type Form = {
  from: number
  signature: string
  to: Person[]
  cc: Person[]
  subject: string
  body: string
  files: ApiComposeFile[]
  links: FormLink[]
  encrypt: boolean
  forwardOf: number | null
}
type Mode = "enc" | "redact" | "asIs"
const API_MODE: Record<Mode, ApiSendMode> = { enc: "encrypted", redact: "redacted", asIs: "as_is" }

/* ------------------------------------------------------------------ helpers */

const domainOf = (email: string) => email.split("@")[1]?.toLowerCase() ?? ""
const both = (text: string): Bi => ({ en: text, ar: text })
const firstOf = (n: Bi): Bi => ({ en: n.en.replace(/^(Dr\.|Nurse)\s+/, "").split(" ")[0], ar: n.ar.replace(/^(د\.|الممرضة)\s+/, "").split(" ")[0] })
const rowKey = (x: { kind: string; ref: string }) => `${x.kind}:${x.ref}`
const fileKey = (f: ApiComposeFile) => `${f.type}:${f.id}`

function listJoin(items: string[], and: (a: string, b: string) => string) {
  if (items.length <= 1) return items[0] ?? ""
  return and(items.slice(0, -1).join(", "), items.at(-1)!)
}

/** Everyone the To / Cc boxes suggest: staff with a mailbox, then partner contacts. */
function directoryOf(c: ApiComposeContext): Suggestion[] {
  const bi = (en: string | null, ar: string | null): Bi => ({ en: en || ar || "", ar: ar || en || "" })
  const line = (org: string, role: string) => [org, role].filter(Boolean).join(" · ")
  return [
    ...c.directory.staff.map((s) => ({ name: bi(s.name_en, s.name_ar), email: s.email, staff: true, sub: bi(s.title_en, s.title_ar) })),
    ...c.directory.partners.map((p) => {
      const org = bi(p.org_en, p.org_ar)
      const role = bi(p.role_en, p.role_ar)
      return {
        name: bi(p.name_en, p.name_ar),
        email: p.email,
        short: { en: p.short_en || firstOf(org).en, ar: p.short_ar || firstOf(org).ar },
        mobile: p.mobile,
        sub: { en: line(org.en, role.en), ar: line(org.ar, role.ar) },
      }
    }),
  ]
}

const personOf = (p: ApiComposeParty, directory: Suggestion[]): Person =>
  directory.find((x) => x.email.toLowerCase() === p.email.toLowerCase()) ?? { name: both(p.name || p.email), email: p.email }

const MRN = /\bMRN-\d{4,}\b/i
const NATIONAL_ID = /\b[12]\d{9}\b/
const ICD10 = /\b[A-TV-Z]\d{2}(?:\.\d{1,2})?\b/

/** The light copy of the server's check, for the note under the form while the person writes. */
function lightScan(form: Form, outside: string[]): ApiMailFinding[] {
  if (!outside.length) return []
  const text = `${form.subject}\n${form.body}`
  const patients = form.links.filter((x) => x.patient)
  const named = patients.some((x) => [x.patient!.name_en, x.patient!.name_ar].some((n) => n && text.includes(n)))
  const found: ApiMailFinding[] = []
  if (named) found.push("name")
  if (MRN.test(text) || patients.some((x) => text.includes(x.ref))) found.push("mrn")
  if (NATIONAL_ID.test(text)) found.push("nationalId")
  if (ICD10.test(text)) found.push("diagnosis")
  if (form.files.some((f) => f.patient_id !== null)) found.push("file")
  return found
}

/** One key per form, sent with every try of Send. `randomUUID` is missing on a page without https. */
function newKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-")
}

/** Text that goes into the form or to the server: the plain value, without the direction marks the screen adds. */
function usePlain() {
  const { locale } = useLive()
  return (v: Bi) => (locale === "ar" ? v.ar || v.en : v.en || v.ar)
}

/** "Fahad Al-Otaibi" · "Patient · MRN-17654"; a claim without a number is named by its invoice. */
function useLinkText() {
  const { t, personName } = useLive()
  return (x: FormLink): { title: string; sub: string } => {
    if (x.text) return x.text
    if (x.patient) return { title: personName(x.patient), sub: t("inboxLive.patientSub", { mrn: x.ref }) }
    if (x.ref.startsWith("draft:")) return { title: t("inboxLive.claimOf", { no: x.ref.slice(6) }), sub: t("inboxLive.claimDraft") }
    const title = x.kind === "visit" ? t("inboxLive.visit", { no: x.ref }) : x.kind === "invoice" ? t("inboxLive.invoice", { no: x.ref }) : x.kind === "claim" ? t("inboxLive.claim", { no: x.ref }) : t("inboxLive.request", { no: x.ref })
    return { title, sub: "" }
  }
}

/* ------------------------------------------------------------------ page */

export function LiveComposePage() {
  const { t } = useLive()
  const params = useSearchParams()
  usePageTitle({
    title: t("compose.title"),
    back: "/messages",
    crumbs: [
      { label: t("title"), href: "/messages" },
      { label: t("inbox.title"), href: "/messages" },
    ],
  })
  if (!holdsPermission("messages.mail.read") || !holdsPermission("messages.mail.send"))
    return (
      <PageContainer>
        <NoAccess />
      </PageContainer>
    )
  return <Loader key={params.toString()} />
}

const idOf = (v: string | null) => (v && /^\d+$/.test(v) ? v : undefined)

function Loader() {
  const { t } = useLive()
  const params = useSearchParams()
  const draft = idOf(params.get("draft"))
  const forward = draft ? undefined : idOf(params.get("forward"))
  const link = params.get("link")?.slice(0, 100) || undefined
  const [attempt, setAttempt] = React.useState(0)
  const [state, setState] = React.useState<{ attempt: number; data: ComposeStart | null; gone: boolean } | null>(null)

  React.useEffect(() => {
    const stop = new AbortController()
    loadCompose({ draft, forward, link }, stop.signal)
      .then((data) => {
        if (!stop.signal.aborted) setState({ attempt, data, gone: false })
      })
      .catch((e: unknown) => {
        if (!stop.signal.aborted) setState({ attempt, data: null, gone: e instanceof ApiError && e.status === 404 })
      })
    return () => stop.abort()
  }, [draft, forward, link, attempt])

  const loading = !state || state.attempt !== attempt
  if (!loading && state?.data) {
    if (!state.data.context.mailboxes.length)
      return (
        <PageContainer>
          <NoAccess />
        </PageContainer>
      )
    return <Compose {...state.data} to={params.get("to") ?? ""} partner={params.get("partner") ?? ""} />
  }
  return (
    <>
      <MobileBar />
      <PageContainer>
        <PageHeader className="max-md:hidden" />
        {loading ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start xl:gap-6" aria-busy="true">
            <MsgCard title={t("compose.title")} className="md:p-6">
              {[0, 1, 2, 3, 4].map((i) => (
                <SkeletonRow key={i} cells={[120, 320]} />
              ))}
            </MsgCard>
            <MsgCard title={t("compose.linkTitle")}>
              <SkeletonRow cells={[32, 160]} />
            </MsgCard>
          </div>
        ) : state?.gone ? (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="sms"
              title={t("composeLive.gone")}
              description={t("composeLive.goneText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href="/messages">{t("actions.back")}</Link>
                </Button>
              }
            />
          </div>
        ) : (
          <MsgCard>
            <LoadFailed title={t("composeLive.loadFailed")} onRetry={() => setAttempt((n) => n + 1)} />
          </MsgCard>
        )}
      </PageContainer>
    </>
  )
}

function MobileBar({ children }: { children?: React.ReactNode }) {
  const { t } = useLive()
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href="/messages" aria-label={t("actions.back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("compose.title")}</h1>
      {children}
    </div>
  )
}

/* ------------------------------------------------------------------ the form */

type FormProps = ComposeStart & { to: string; partner: string }

/** The form as it opens: a draft, a forwarded email, or a new one to a contact or on a record. */
function initial({ context: c, start, link, to, partner }: FormProps, directory: Suggestion[], t: ReturnType<typeof useTranslations<"messages">>): Form {
  const box = (id?: number) => c.mailboxes.find((m) => m.id === id) ?? c.mailboxes.find((m) => m.kind === "personal") ?? c.mailboxes[0]
  const d = start.draft
  if (d)
    return {
      from: box(d.mailbox_id).id,
      signature: d.signature ?? "",
      to: d.to.map((p) => personOf(p, directory)),
      cc: d.cc.map((p) => personOf(p, directory)),
      subject: d.subject,
      body: d.body,
      files: d.files,
      links: d.links,
      encrypt: d.encrypt,
      forwardOf: d.forward_of,
    }
  const empty = { cc: [], encrypt: true }
  const fw = start.forward
  if (fw) {
    const from = box(fw.mailbox_id)
    const m = fw.message
    const date = m ? new Date(m.at).toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" }) : ""
    const quoted = m ? [t("compose.fwLine"), t("compose.fwFrom", { from: `${m.from.name} <${m.from.email}>`, date }), ...m.body].join("\n") : ""
    return { ...empty, from: from.id, signature: from.signature ?? "", to: [], subject: t("compose.fw", { subject: fw.subject }), body: `\n\n${quoted}`, files: fw.files, links: fw.links, forwardOf: fw.id }
  }
  const from = box()
  const contact = c.directory.partners.find((p) => String(p.partner_id) === partner)
  const email = EMAIL.test(to) ? to : (contact?.email ?? "")
  const first: FormLink[] = link ? [{ kind: link.kind, ref: link.ref, patient: link.kind === "patient" ? link.patient : null }] : []
  return { ...empty, from: from.id, signature: from.signature ?? "", to: email ? [personOf({ name: "", email }, directory)] : [], subject: "", body: "", files: [], links: first, forwardOf: null }
}

type FilesOf = Record<string, ApiComposeFile[] | "failed">

/** The files of the linked patients, for "Attach a file". Only a doctor of the patient gets them; for everyone else the list stays empty. */
function usePatientFiles(ids: string) {
  const [files, setFiles] = React.useState<FilesOf>({})
  const asked = React.useRef(new Set<string>())
  const read = React.useCallback((id: string) => {
    if (asked.current.has(id)) return
    asked.current.add(id)
    listMailPatientFiles(Number(id))
      .then((r) => setFiles((f) => ({ ...f, [id]: r.data })))
      .catch((e: unknown) => {
        const none = e instanceof ApiError && (e.status === 404 || e.status === 403)
        if (!none) asked.current.delete(id)
        setFiles((f) => ({ ...f, [id]: none ? [] : "failed" }))
      })
  }, [])
  React.useEffect(() => {
    if (holdsPermission("records.file.read")) for (const id of ids.split(",").filter(Boolean)) read(id)
  }, [ids, read])
  return { files, read }
}

function Compose(props: FormProps) {
  const { context: c, start } = props
  const { t, b, l, pick } = useLive()
  const tc = useTranslations("common")
  const plain = usePlain()
  const linkText = useLinkText()
  const router = useRouter()
  const directory = React.useMemo(() => directoryOf(c), [c])
  const [form, setForm] = React.useState<Form>(() => initial(props, directory, t))
  const [sendKey] = React.useState(newKey)
  const [draftId, setDraftId] = React.useState(start.draft?.id ?? null)
  const [template, setTemplate] = React.useState<number | null>(null)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [uploading, setUploading] = React.useState(false)
  const [linking, setLinking] = React.useState(false)
  const [check, setCheck] = React.useState<{ domain: string; found: ApiMailFinding[] } | null>(null)
  /** What the server said about the people, until they change. */
  const [refused, setRefused] = React.useState<string>()
  const fileInput = React.useRef<HTMLInputElement>(null)
  const templatesRef = React.useRef<HTMLDivElement>(null)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))
  const setPeople = (k: "to" | "cc", v: Person[]) => {
    setRefused(undefined)
    set(k, v)
  }

  const box = c.mailboxes.find((m) => m.id === form.from) ?? c.mailboxes[0]
  const patients = form.links.flatMap((x) => (x.patient ? [x.patient] : []))
  const { files: patientFiles, read: readFiles } = usePatientFiles(patients.map((p) => p.id).join(","))
  const isOutside = (email: string) => c.domain === null || domainOf(email) !== c.domain.toLowerCase()
  const recipients = [...form.to, ...form.cc]
  const outside = [...new Set(recipients.filter((r) => isOutside(r.email)).map((r) => domainOf(r.email)))]
  const found = lightScan(form, outside)
  const enforce = c.policies.encrypt_outside && found.length > 0
  const firstOutside = recipients.find((r) => isOutside(r.email))
  const outsideName = firstOutside ? b(firstOf(firstOutside.name)) : ""
  const thirdParty = tc("availability.thirdParty")

  // Blocked: shared, patient-linked or forwarded mail to a personal webmail address. The server applies the same rules.
  const forwarded = form.forwardOf !== null
  const blocked =
    (c.policies.block_personal_forward && (box.kind === "shared" || patients.length > 0 || forwarded)) || (c.policies.never_forward_patient_mail && forwarded && patients.length > 0)
  const personalHit = blocked ? recipients.find((r) => c.personal_mail.includes(domainOf(r.email).split(".")[0])) : undefined
  const errors = {
    to: !form.to.length ? t("compose.errors.to") : personalHit ? t("compose.errors.personal", { email: personalHit.email }) : refused,
    subject: !form.subject.trim() ? t("compose.errors.subject") : undefined,
    body: !form.body.trim() ? t("compose.errors.body") : undefined,
  }
  const invalid = Object.values(errors).some(Boolean)

  // In sentences: "cardiology@" / "صندوق القلب", "your mailbox" / "بريدك", or the linked mailbox's name.
  const boxName = box.kind === "shared" ? b({ en: box.short, ar: box.name_ar }) : box.kind === "personal" ? b({ en: "your mailbox", ar: "بريدك" }) : b({ en: box.name_en, ar: box.name_ar })
  const patientName = patients[0] ? b(firstOf({ en: patients[0].name_en, ar: patients[0].name_ar })) : ""
  const foundText = (list: ApiMailFinding[]) =>
    listJoin(
      list.map((f) => t(`compose.found.${f}`)),
      (a, x) => t("compose.and", { a, b: x })
    )

  const input = (): MailFormInput => {
    const people = (list: Person[]) => list.map((p) => ({ name: plain(p.name), email: p.email }))
    return {
      id: draftId,
      mailbox_id: box.id,
      signature: form.signature || null,
      to: people(form.to),
      cc: people(form.cc),
      subject: form.subject,
      body: form.body,
      encrypt: form.encrypt,
      files: form.files.map((f) => ({ type: f.type, id: f.id })),
      links: form.links.map((x) => ({ kind: x.kind, ref: x.ref })),
      forward_of: form.forwardOf,
    }
  }

  /* ---------------------------------------------------------------- actions */

  const removed = () => toast.info(t("toasts.itemRemoved"), { description: t("toasts.itemRemovedText") })
  const attachPatientFile = (f: ApiComposeFile) => {
    if (form.files.some((x) => fileKey(x) === fileKey(f))) return
    if (form.files.length >= FILES_MAX) return void toast.warning(t("composeLive.filesMax", { n: FILES_MAX }))
    set("files", [...form.files, f])
    toast.info(t("toasts.fileAttached"), { description: l(f.name) })
  }
  const upload = async (files: File[]) => {
    setUploading(true)
    const results = await Promise.allSettled(files.map(uploadMailFile))
    const added = results.flatMap((r) => (r.status === "fulfilled" ? [r.value.data] : []))
    const failed = files.filter((_, i) => results[i].status === "rejected")
    setUploading(false)
    if (added.length) {
      setForm((f) => ({ ...f, files: [...f.files, ...added] }))
      toast.info(t("toasts.fileAttached"), { description: added.map((f) => l(f.name)).join(", ") })
    }
    if (failed.length) toast.error(t("composeLive.uploadFailed"), { description: failed.map((f) => l(f.name)).join(", "), retry: () => void latest.current?.upload(failed) })
  }
  const attachLocal = (list: FileList | null) => {
    if (!list?.length || uploading) return
    const picked = [...list]
    if (form.files.length + picked.length > FILES_MAX) return void toast.warning(t("composeLive.filesMax", { n: FILES_MAX }))
    const good = picked.filter((f) => FILE_TYPES.includes(f.type) && f.size <= FILE_MAX)
    if (good.length < picked.length) toast.warning(t("composeLive.fileRule"), { description: picked.filter((f) => !good.includes(f)).map((f) => l(f.name)).join(", ") })
    if (good.length) void upload(good)
  }
  const applyTemplate = (id: number) => {
    const tpl = c.templates.find((x) => x.id === id)
    if (!tpl) return
    const text = plain({ en: tpl.text_en, ar: tpl.text_ar }).replaceAll("{first_name}", form.to[0] ? plain(firstOf(form.to[0].name)) : "")
    set("body", form.body.trim() ? `${form.body.trim()}\n\n${text}` : text)
    if (!form.subject.trim()) set("subject", plain({ en: tpl.name_en, ar: tpl.name_ar }))
    setTemplate(id)
    toast.info(t("toasts.templateApplied"), { description: t("toasts.templateAppliedText") })
  }

  const save = async () => {
    if (busy || uploading) return
    setBusy(true)
    try {
      const { data } = await saveMailDraft(input())
      setDraftId(data.id)
      void reloadInboxCounts()
      toast.info(t("toasts.draftSaved"), { description: t("toasts.draftSavedText", { box: boxName }) })
    } catch (e) {
      if (!fileGone(e)) toast.error(t("composeLive.saveFailed"), { description: t("inboxLive.saveFailedText"), retry: () => void latest.current?.save() })
    }
    setBusy(false)
  }

  /** An upload is deleted after a day when nothing uses it: the person attaches it again. */
  const fileGone = (e: unknown): boolean => {
    if (!(e instanceof ApiError) || !e.fieldErrors?.files) return false
    toast.warning(t("composeLive.fileGone"), { description: t("composeLive.fileGoneText") })
    return true
  }

  /** An answer of the server that belongs on the form; false when it is a failure to try again. */
  const refusedByServer = (e: unknown): boolean => {
    if (fileGone(e)) {
      setCheck(null)
      return true
    }
    const errs = e instanceof ApiError ? e.fieldErrors : undefined
    if (!errs) return false
    const badEmail = Object.keys(errs).some((k) => /^(to|cc)\./.test(k))
    if (!errs.to?.includes("personal") && !badEmail) return false
    setRefused(t(badEmail ? "composeLive.badEmail" : "composeLive.personal"))
    setCheck(null)
    return true
  }
  const failed = () => toast.error(t("composeLive.sendFailed"), { description: t("composeLive.sendFailedText"), retry: () => void latest.current?.send() })

  /** "Check before sending" opens when the server or the light check here finds patient data going outside. */
  const send = async () => {
    setTried(true)
    if (invalid || busy || uploading) return
    if (!outside.length) return deliver("normal")
    setBusy(true)
    try {
      const { data } = await scanMail({ ...input(), send_key: sendKey })
      if (!data.already_sent && c.policies.encrypt_outside && (data.needs_check || enforce)) {
        setCheck({ domain: data.outside[0] ?? outside[0], found: data.found.length ? data.found : found })
        setBusy(false)
        return
      }
    } catch (e) {
      setBusy(false)
      if (!refusedByServer(e)) failed()
      return
    }
    await deliver("normal")
  }

  const deliver = async (mode: ApiSendMode, reason?: string) => {
    setBusy(true)
    try {
      const { data } = await sendMail({ ...input(), send_key: sendKey, mode, reason: reason || undefined, template_id: template ?? undefined })
      void reloadInboxCounts()
      const saved = t("toasts.sentBoxText", { box: boxName })
      // Nothing left the system yet, so every one of these says what is not connected.
      const say = (text: string) => ({ description: `${text} · ${thirdParty}` })
      if (data.mode === "encrypted") toast.success(t("toasts.sentEnc"), say(patientName ? t("toasts.sentEncText", { box: boxName, name: patientName }) : saved))
      else if (data.mode === "redacted") toast.success(t("toasts.sentRedacted"), say(t("toasts.sentRedactedText", { ref: data.ref ?? "", box: boxName })))
      else if (data.mode === "as_is") toast.warning(t("toasts.sentAsIs"), say(t("toasts.sentAsIsText")))
      else toast.success(t("toasts.sent"), say(saved))
      // The person may have left the page while it was going.
      if (latest.current) router.push(inboxHref({ box: "sent", open: data.visible ? String(data.id) : undefined }))
    } catch (e) {
      setBusy(false)
      const mode422 = e instanceof ApiError ? e.fieldErrors?.mode : undefined
      if (refusedByServer(e)) return
      if (mode422?.includes("needs_check")) return setCheck({ domain: outside[0] ?? "", found })
      if (mode422?.includes("no_reference")) return void toast.warning(t("check.redactNone"))
      failed()
    }
  }

  // A toast's "Try again" runs on the form as it is now, and does nothing once the page is closed.
  const latest = React.useRef<{ save: () => Promise<void>; send: () => Promise<void>; upload: (files: File[]) => Promise<void> } | null>(null)
  React.useEffect(() => {
    latest.current = { save, send, upload }
    return () => {
      latest.current = null
    }
  })

  /* ---------------------------------------------------------------- view */

  const canLink = holdsPermission("messages.mail.link")
  const wait = busy || uploading
  const nameOf = (p: (typeof patients)[number]) => b(firstOf({ en: p.name_en, ar: p.name_ar }))
  const patientItems = patients.flatMap((p): ActionItem[] => {
    const list = patientFiles[String(p.id)]
    if (list === "failed") return [{ key: `failed-${p.id}`, icon: "refresh", label: t("composeLive.filesFailed", { name: nameOf(p) }), onSelect: () => readFiles(String(p.id)) }]
    return (list ?? []).map((f) => ({ key: fileKey(f), icon: "document-text", label: `${l(f.name)} · ${nameOf(p)}`, onSelect: () => attachPatientFile(f) }))
  })
  const refLink = form.links.find((x) => x.kind === "claim" && !x.ref.startsWith("draft:")) ?? form.links.find((x) => x.kind === "invoice")

  return (
    <>
      <MobileBar>
        <ActionMenu
          title={t("compose.title")}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("actions.more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[
            [
              canLink && { key: "link", icon: "link-2", label: t("actions.linkRecord"), onSelect: () => setLinking(true) },
              { key: "template", icon: "document-text", label: t("message.useTemplate"), onSelect: () => templatesRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }) },
              { key: "attach", icon: "paperclip-2", label: t("compose.attach"), disabled: uploading, onSelect: () => fileInput.current?.click() },
            ],
          ]}
        />
      </MobileBar>
      <PageContainer className="max-md:pb-28">
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              <Button variant="outline" onClick={() => void save()} disabled={wait}>
                {t("compose.save")}
              </Button>
              <Button onClick={() => void send()} disabled={wait}>
                <Icon name="send-2" size={18} />
                {busy ? t("compose.sending") : t("compose.send")}
              </Button>
            </>
          }
        />
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={(e) => {
            attachLocal(e.target.files)
            e.target.value = ""
          }}
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start xl:gap-6">
          <MsgCard
            title={t("compose.title")}
            sub={
              <>
                {t("compose.sub", { provider: box.provider === "google" ? "Gmail" : box.provider === "imap" ? "IMAP" : "Microsoft 365" })}
                <span className="block">{thirdParty}</span>
              </>
            }
            className="md:p-6"
          >
            {tried && invalid && <Note tone="destructive">{t("compose.errors.strip")}</Note>}
            <div className="grid gap-3 md:grid-cols-2">
              <Field label={t("compose.from")} required helper={box.kind === "shared" ? t("compose.fromHelper") : undefined}>
                {(f) => (
                  <Select
                    value={String(box.id)}
                    onValueChange={(v) => {
                      const nb = c.mailboxes.find((m) => String(m.id) === v)
                      if (nb) setForm((x) => ({ ...x, from: nb.id, signature: nb.signature ?? "" }))
                    }}
                  >
                    <SelectTrigger {...f} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {c.mailboxes.map((m) => (
                        <SelectItem key={m.id} value={String(m.id)}>
                          <FromLabel box={m} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label={t("compose.signature")} className="max-md:hidden">
                {(f) => (
                  <Select value={form.signature || "none"} onValueChange={(v) => set("signature", v === "none" ? "" : v)}>
                    <SelectTrigger {...f} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {c.signatures
                        .filter((s) => s.id === "me" || s.id === `mailbox-${box.id}` || s.id === form.signature)
                        .map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {pick(s.title.en, s.title.ar)}
                          </SelectItem>
                        ))}
                      <SelectItem value="none">{t("compose.sigNone")}</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </div>
            <Recipients label={t("compose.to")} placeholder={t("compose.toPh")} directory={directory} isOutside={isOutside} value={form.to} onChange={(v) => setPeople("to", v)} error={tried ? errors.to : undefined} />
            <Recipients label={t("compose.cc")} placeholder={t("compose.ccPh")} directory={directory} isOutside={isOutside} value={form.cc} onChange={(v) => setPeople("cc", v)} />
            <Field label={t("compose.subject")} required error={tried ? errors.subject : undefined}>
              <Input value={form.subject} maxLength={300} onChange={(e) => set("subject", e.target.value)} />
            </Field>
            <Field label={t("compose.message")} error={tried ? errors.body : undefined}>
              <Textarea value={form.body} maxLength={50000} onChange={(e) => set("body", e.target.value)} rows={4} />
            </Field>
            {form.files.map((f) => (
              <FileRow
                key={fileKey(f)}
                file={f}
                onRemove={() => {
                  set(
                    "files",
                    form.files.filter((x) => fileKey(x) !== fileKey(f))
                  )
                  removed()
                }}
              />
            ))}
            <div>
              <ActionMenu
                title={t("compose.attach")}
                trigger={
                  <Button variant="outline" disabled={uploading}>
                    <Icon name="paperclip-2" size={18} />
                    {uploading ? t("composeLive.uploading") : t("compose.attach")}
                  </Button>
                }
                groups={[patientItems, [{ key: "computer", icon: "paperclip-2", label: t("compose.fromComputer"), onSelect: () => fileInput.current?.click() }]]}
              />
            </div>
            {found.length > 0 && (
              <Note tone="warning" icon="lock">
                {enforce && form.encrypt ? (
                  <>
                    {t("compose.lock", { found: foundText(found) })} {thirdParty}
                  </>
                ) : (
                  t("compose.lockOff", { found: foundText(found) })
                )}
              </Note>
            )}
            {enforce && (
              <CheckRow
                label={firstOutside?.mobile ? t("compose.encrypt", { name: outsideName, g: "m" }) : t("compose.encryptEmail", { name: outsideName, g: "m" })}
                note={thirdParty}
                checked={form.encrypt}
                onChange={(v) => set("encrypt", v)}
              />
            )}
          </MsgCard>
          <div className="flex flex-col gap-4">
            <MsgCard title={t("compose.linkTitle")} sub={t("compose.linkSub")}>
              {form.links.map((x) => {
                const text = linkText(x)
                return (
                  <div key={rowKey(x)} className="flex items-center gap-2.5">
                    <IconTile icon={MAIL_LINK_ICON[x.kind]} className="bg-accent text-primary" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium text-foreground">{text.title}</span>
                      {text.sub && <span className="text-xs text-muted-foreground">{text.sub}</span>}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        set(
                          "links",
                          form.links.filter((y) => rowKey(y) !== rowKey(x))
                        )
                        removed()
                      }}
                      aria-label={t("message.remove")}
                    >
                      <Icon name="trash" size={20} />
                    </Button>
                  </div>
                )
              })}
              {canLink && (
                <Button variant="outline" className="w-full" onClick={() => setLinking(true)}>
                  <Icon name="link-2" size={18} />
                  {t("compose.linkOne")}
                </Button>
              )}
            </MsgCard>
            <div ref={templatesRef}>
              <MsgCard title={t("compose.templates")} sub={t("compose.templatesSub")}>
                <ul className="flex flex-col">
                  {c.templates.map((x) => (
                    <li key={x.id} className="border-b last:border-b-0">
                      <button
                        type="button"
                        onClick={() => applyTemplate(x.id)}
                        className="flex w-full items-center gap-2.5 py-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        <Icon name="document-text" size={18} className="shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 text-sm text-foreground">{pick(x.name_en, x.name_ar)}</span>
                        <span className="text-xs font-medium text-primary">{t("compose.use")}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </MsgCard>
            </div>
            <Note>{patientName ? t("compose.copy", { box: boxName, name: patientName }) : t("compose.copyBox", { box: boxName })}</Note>
          </div>
        </div>
      </PageContainer>
      <MobileActionBar>
        <Button variant="outline" onClick={() => void save()} disabled={wait}>
          {t("compose.save")}
        </Button>
        <Button onClick={() => void send()} disabled={wait}>
          <Icon name="send-2" size={18} />
          {t("compose.send")}
        </Button>
      </MobileActionBar>
      {linking && (
        <LiveLinkDialog
          links={form.links}
          onPick={(r, text) => setForm((f) => ({ ...f, links: [...f.links, { kind: r.kind, ref: r.ref, patient: r.kind === "patient" ? r.patient : null, text }] }))}
          onOpenChange={setLinking}
        />
      )}
      {check && (
        <CheckDialog
          domain={check.domain}
          found={foundText(check.found)}
          files={form.files}
          refNo={refLink?.ref}
          name={outsideName}
          bySms={!!firstOutside?.mobile}
          initial={form.encrypt ? "enc" : "asIs"}
          busy={busy}
          onSend={(mode, reason) => void deliver(API_MODE[mode], reason)}
          onOpenChange={(o) => !o && !busy && setCheck(null)}
        />
      )}
    </>
  )
}

function FromLabel({ box: m }: { box: ApiComposeMailbox }) {
  const { t, l, pick } = useLive()
  if (m.kind === "shared") return t("compose.boxShared", { box: l(m.address) })
  if (m.kind === "personal") return t("compose.boxYours", { box: l(m.address) })
  return pick(m.name_en, m.name_ar)
}

function CheckRow({ label, note, checked, onChange }: { label: React.ReactNode; note: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = React.useId()
  return (
    <div className="flex items-start gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
      <label htmlFor={id} className="cursor-pointer text-sm text-foreground">
        {label}
        <span className="block text-xs text-muted-foreground">{note}</span>
      </label>
    </div>
  )
}

function FileRow({ file, onRemove }: { file: ApiComposeFile; onRemove: () => void }) {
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
      <Button variant="ghost" size="icon" onClick={onRemove} aria-label={t("message.remove")}>
        <Icon name="trash" size={20} />
      </Button>
    </div>
  )
}

/* ------------------------------------------------------------------ To / Cc */

/** Recipient chips + type-ahead (staff, partner contacts) + any email on Enter. Outside people: amber chip with a globe. */
function Recipients({
  label,
  placeholder,
  directory,
  isOutside,
  value,
  onChange,
  error,
}: {
  label: string
  placeholder: string
  directory: Suggestion[]
  isOutside: (email: string) => boolean
  value: Person[]
  onChange: (v: Person[]) => void
  error?: string
}) {
  const { t, b, l } = useLive()
  const [q, setQ] = React.useState("")
  const [open, setOpen] = React.useState(false)
  const id = React.useId()
  const index = React.useMemo(() => directory.map((p) => ({ p, text: [p.name.en, p.name.ar, p.email, p.sub.en, p.sub.ar].join(" ").toLowerCase() })), [directory])
  const taken = new Set(value.map((v) => v.email.toLowerCase()))
  const words = q.trim().toLowerCase()
  const full = value.length >= PEOPLE_MAX
  const hits = words && !full ? index.filter((x) => !taken.has(x.p.email.toLowerCase()) && x.text.includes(words)).slice(0, 6).map((x) => x.p) : []
  const typed = !full && EMAIL.test(q.trim()) && !taken.has(words) ? q.trim() : ""
  const add = (p: Person) => {
    onChange([...value, p])
    setQ("")
  }
  // "Nurse Amal" (staff, as named), "Sara Al-Ghamdi · Bupa" (partner contact), or the address.
  const chip = (p: Person) => (p.staff ? b(p.name) : p.short ? `${b(p.name)} · ${b(p.short)}` : l(b(p.name)))
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-foreground">
        {label}
      </label>
      <div className="relative">
        <div
          className={cn(
            "flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border bg-card px-2 py-1.5 focus-within:ring-[3px] focus-within:ring-ring/50",
            error ? "border-destructive" : "border-input"
          )}
        >
          {value.map((p) => {
            const out = isOutside(p.email)
            return (
              <span
                key={p.email}
                className={cn("inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium", out ? "bg-warning-soft text-warning-soft-foreground" : "bg-accent text-primary")}
                title={out ? `${t("compose.outside")} · ${p.email}` : p.email}
              >
                {out && <Icon name="global" size={12} />}
                <bdi>{chip(p)}</bdi>
                <button
                  type="button"
                  onClick={() => onChange(value.filter((x) => x.email !== p.email))}
                  aria-label={t("compose.removeRecipient", { name: b(p.name) })}
                  className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Icon name="close-circle" size={14} />
                </button>
              </span>
            )
          })}
          <input
            id={id}
            value={q}
            maxLength={190}
            onChange={(e) => {
              setQ(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === ",") && (hits[0] || typed)) {
                e.preventDefault()
                if (hits[0]) add(hits[0])
                else add({ name: both(typed), email: typed })
              }
              if (e.key === "Backspace" && !q && value.length) onChange(value.slice(0, -1))
            }}
            placeholder={placeholder}
            aria-invalid={!!error || undefined}
            className="min-w-32 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        {open && (hits.length > 0 || typed) && (
          <ul role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border bg-popover p-1 shadow-md">
            {hits.map((p) => (
              <li key={p.email}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(p)} className="flex w-full flex-col items-start rounded-md px-2.5 py-1.5 text-start hover:bg-muted">
                  <span className="text-sm text-foreground">{b(p.name)}</span>
                  <span className="text-xs text-muted-foreground">
                    {(p.sub.en || p.sub.ar) && <>{b(p.sub)} · </>}
                    {l(p.email)}
                  </span>
                </button>
              </li>
            ))}
            {typed && !hits.length && (
              <li>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => add({ name: both(typed), email: typed })}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-sm hover:bg-muted"
                >
                  <Icon name="add" size={16} />
                  {t("compose.addEmail", { email: typed })}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

/* ------------------------------------------------------------------ Check before sending */

/**
 * Overlay · Check before sending: amber summary (the outside domain, what was found, the attachments), then Send encrypted (recommended),
 * Remove patient details (the number of the linked claim, else the invoice, goes in instead) or Send it as it is (needs a reason; the
 * privacy officer is told).
 */
function CheckDialog({
  domain,
  found,
  files,
  refNo,
  name,
  bySms,
  initial,
  busy,
  onSend,
  onOpenChange,
}: {
  domain: string
  found: string
  files: ApiComposeFile[]
  refNo?: string
  name: string
  bySms: boolean
  initial: "enc" | "asIs"
  busy: boolean
  onSend: (mode: Mode, reason?: string) => void
  onOpenChange: (open: boolean) => void
}) {
  const { t, l } = useLive()
  const tc = useTranslations("common")
  const [mode, setMode] = React.useState<Mode>(initial)
  const [reason, setReason] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const go = () => {
    setTried(true)
    if (mode === "asIs" && !reason.trim()) return
    if (mode === "redact" && !refNo) return
    onSend(mode, mode === "asIs" ? reason.trim() : undefined)
  }
  const label = mode === "enc" ? t("check.sendEnc") : mode === "redact" ? t("check.sendRedacted") : t("check.sendAsIs")
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("check.title")}
      description={t("check.sub")}
      icon="lock"
      tone="warning"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={go} disabled={busy} variant={mode === "asIs" ? "destructive" : "default"}>
          {busy ? t("compose.sending") : label}
        </Button>
      }
    >
      <KvRows
        boxed
        rows={[
          [t("check.to"), t("check.toVal", { domain: l(domain) }), "warning"],
          [t("check.found"), found],
          [t("check.attached"), files.length ? files.map((f) => l(f.name)).join("، ") : t("check.none")],
        ]}
      />
      <ChoiceGroup value={mode} onValueChange={(v) => setMode(v === "redact" || v === "asIs" ? v : "enc")} aria-label={t("check.title")}>
        <ChoiceCard
          value="enc"
          lead={<IconTile icon="lock" className="bg-muted group-data-[state=checked]/choice:bg-card" />}
          title={t("check.enc")}
          sub={`${bySms ? t("check.encSub", { name, g: "m" }) : t("check.encSubEmail", { name, g: "m" })} · ${tc("availability.thirdParty")}`}
        />
        <ChoiceCard
          value="redact"
          disabled={!refNo}
          lead={<IconTile icon="edit-2" className="bg-muted group-data-[state=checked]/choice:bg-card" />}
          title={t("check.redact")}
          sub={refNo ? t("check.redactSub", { ref: l(refNo) }) : t("check.redactNone")}
        />
        <ChoiceCard value="asIs" lead={<IconTile icon="danger" className="bg-muted group-data-[state=checked]/choice:bg-card" />} title={t("check.asIs")} sub={t("check.asIsSub")} />
      </ChoiceGroup>
      {mode === "asIs" && (
        <Field label={t("check.reason")} required error={tried && !reason.trim() ? t("check.errReason") : undefined}>
          <Textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder={t("check.reasonPh")} rows={3} />
        </Field>
      )}
    </ResponsiveDialog>
  )
}
