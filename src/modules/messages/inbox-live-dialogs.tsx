"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { assignMailThread, linkMailThread, listMailAssignees, searchMailLinkables, type ApiMailAssignee, type ApiMailCandidate, type ApiMailLink, type ApiMailLinkable, type ApiMailThread } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { initialsOf, useLive } from "./chat-live"
import { LoadFailed } from "./inbox-live-parts"
import { ChoiceCard, ChoiceGroup, IconTile, Note, PersonAvatar } from "./parts"

/* The Assign and Link dialogs of the inbox on the API (MSG-04): the dialogs of mail-dialogs.tsx, with the people and records of the server. */

const SEARCH_WAIT_MS = 120

export const MAIL_LINK_ICON: Record<ApiMailLinkable["kind"], IconName> = { patient: "profile-2user", visit: "calendar", invoice: "receipt-2", claim: "shield-tick", contract: "document-text", request: "document-text" }

function CheckRow({ label, checked, onChange, disabled }: { label: React.ReactNode; checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange?.(v === true)} />
      <label htmlFor={id} className={disabled ? "text-sm text-muted-foreground" : "cursor-pointer text-sm text-foreground"}>
        {label}
      </label>
    </div>
  )
}

const keyOf = (r: { kind: string; ref: string }) => `${r.kind}:${r.ref}`

/** Title and second line of a result, as the sample dialog writes them. */
export function useLinkableText() {
  const { t, pick, personName, dates } = useLive()
  const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ")
  const date = (at: string | null) => (at ? dates.dayMonth(new Date(at)) : null)
  return (r: ApiMailLinkable): { title: string; sub: string } => {
    if (r.kind === "patient") return { title: personName(r.patient), sub: t("inboxLive.patientSub", { mrn: r.ref }) }
    if (r.kind === "visit") return { title: t("inboxLive.visit", { no: r.ref }), sub: join(date(r.at), pick(r.clinic_en, r.clinic_ar)) }
    if (r.kind === "contract") return { title: t("inboxLive.contract", { no: r.ref }), sub: pick(r.party_en, r.party_ar) }
    if (r.kind === "request") return { title: t("inboxLive.request", { no: r.ref }), sub: pick(r.asked_by, r.asked_by) }
    const payer = r.payer === "cash" ? t("inboxLive.cash") : pick(r.payer_en, r.payer_ar)
    if (r.kind === "invoice") return { title: t("inboxLive.invoice", { no: r.ref }), sub: join(payer, date(r.at)) }
    if (r.ref.startsWith("draft:")) return { title: t("inboxLive.claimWith", { payer }), sub: t("inboxLive.claimDraft") }
    return { title: t("inboxLive.claim", { no: r.ref }), sub: join(payer, date(r.at)) }
  }
}

/** "Fahad Al-Otaibi" · "Patient · MRN-17654"; a claim without a number is named by its invoice. */
export function useLinkText() {
  const { t, personName } = useLive()
  return (x: ApiMailLink & { text?: { title: string; sub: string } }): { title: string; sub: string } => {
    if (x.text) return x.text
    if (x.patient) return { title: personName(x.patient), sub: t("inboxLive.patientSub", { mrn: x.ref }) }
    if (x.ref.startsWith("draft:")) return { title: t("inboxLive.claimOf", { no: x.ref.slice(6) }), sub: t("inboxLive.claimDraft") }
    const title = x.kind === "visit" ? t("inboxLive.visit", { no: x.ref }) : x.kind === "invoice" ? t("inboxLive.invoice", { no: x.ref }) : x.kind === "claim" ? t("inboxLive.claim", { no: x.ref }) : x.kind === "contract" ? t("inboxLive.contract", { no: x.ref }) : t("inboxLive.request", { no: x.ref })
    return { title, sub: "" }
  }
}

/** Link to a record: search, results, "Link later replies", and the note that a patient link limits who can open the email. */
export function LiveLinkDialog({
  thread,
  links,
  onDone,
  onPick,
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void
} & (
  // A saved email: the link is stored on it.
  | { thread: Pick<ApiMailThread, "id" | "links" | "link_replies">; onDone: (r: { links: ApiMailLink[]; visible: boolean }, later: boolean, picked: ApiMailLinkable) => void; links?: undefined; onPick?: undefined }
  // New message: the form's links, and what to do with the pick. It is saved with the email.
  | { links: ApiMailLink[]; onPick: (r: ApiMailLinkable, text: { title: string; sub: string }) => void; thread?: undefined; onDone?: undefined }
)) {
  const existing = thread?.links ?? links ?? []
  const { t, pick: pickText, personName } = useLive()
  const tc = useTranslations("common")
  const text = useLinkableText()
  const [q, setQ] = React.useState(() => existing.find((l) => l.patient)?.patient?.name_en.split(" ")[0] ?? "")
  const [found, setFound] = React.useState<{ key: string; rows: ApiMailLinkable[]; failed: boolean }>({ key: "", rows: [], failed: false })
  const [attempt, setAttempt] = React.useState(0)
  const [picked, setPicked] = React.useState("")
  const [later, setLater] = React.useState(thread?.link_replies ?? false)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const term = q.trim()
  const key = `${attempt}|${term}`

  React.useEffect(() => {
    if (!term) return
    const stop = new AbortController()
    const id = setTimeout(() => {
      searchMailLinkables(term, stop.signal)
        .then((r) => {
          if (!stop.signal.aborted) setFound({ key, rows: r.data, failed: false })
        })
        .catch(() => {
          if (!stop.signal.aborted) setFound({ key, rows: [], failed: true })
        })
    }, SEARCH_WAIT_MS)
    return () => {
      clearTimeout(id)
      stop.abort()
    }
  }, [term, key])

  const loading = term !== "" && found.key !== key
  const rows = term ? found.rows : []
  const has = new Set(existing.map(keyOf))
  const free = rows.filter((r) => !has.has(keyOf(r)))
  const chosen = free.find((r) => keyOf(r) === picked) ?? free[0]

  const save = () => {
    setTried(true)
    if (!chosen || busy) return
    const linked = () => {
      if (chosen.kind === "patient") toast.success(t("toasts.linked", { name: personName(chosen.patient).split(" ")[0] }), { description: t("toasts.linkedText", { sex: chosen.patient.sex }) })
      else toast.success(t("toasts.linkedRecord", { label: text(chosen).title }), { description: t("toasts.linkedRecordText") })
      onOpenChange(false)
    }
    if (!thread) {
      onPick?.(chosen, text(chosen))
      return linked()
    }
    setBusy(true)
    linkMailThread(thread.id, chosen.kind, chosen.ref, later)
      .then((r) => {
        linked()
        onDone?.(r.data, later, chosen)
      })
      .catch(() => {
        setBusy(false)
        toast.error(t("inboxLive.linkFailed"), { description: t("inboxLive.saveFailedText"), retry: save })
      })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("linkDlg.title")}
      description={t("linkDlg.sub")}
      icon="link-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={busy || loading}>
          {t("actions.link")}
        </Button>
      }
    >
      {tried && !chosen && <Note tone="destructive">{t("linkDlg.strip")}</Note>}
      <Field label={t("linkDlg.search")} error={tried && !chosen ? t("linkDlg.errPick") : undefined}>
        <div className="relative">
          <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            maxLength={100}
            onChange={(e) => {
              setQ(e.target.value)
              setPicked("")
            }}
            placeholder={t("linkDlg.ph")}
            className="ps-9"
            autoFocus
          />
        </div>
      </Field>
      {!term ? (
        <p className="text-xs text-muted-foreground">{t("linkDlg.hint")}</p>
      ) : loading && rows.length === 0 ? (
        <div aria-busy="true">
          <SkeletonRow cells={[32, 200]} />
        </div>
      ) : found.failed ? (
        <LoadFailed title={t("inboxLive.searchFailed")} onRetry={() => setAttempt((n) => n + 1)} />
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("linkDlg.none", { q: pickText(term, term) })}</p>
      ) : (
        <ChoiceGroup value={chosen ? keyOf(chosen) : ""} onValueChange={setPicked} aria-label={t("linkDlg.title")}>
          {rows.map((r) => {
            const already = has.has(keyOf(r))
            const x = text(r)
            return (
              <ChoiceCard
                key={keyOf(r)}
                value={keyOf(r)}
                disabled={already}
                lead={<IconTile icon={MAIL_LINK_ICON[r.kind]} className="bg-muted group-data-[state=checked]/choice:bg-card" />}
                title={x.title}
                sub={already ? t("linkDlg.already") : x.sub}
              />
            )
          })}
        </ChoiceGroup>
      )}
      {thread ? (
        <CheckRow label={t("linkDlg.later")} checked={later} onChange={setLater} />
      ) : (
        <div className="flex flex-col gap-1">
          <CheckRow label={t("linkDlg.later")} checked disabled />
          <span className="text-xs text-muted-foreground">{tc("availability.notAvailable")}</span>
        </div>
      )}
      {chosen?.kind === "patient" && (
        <Note tone="warning" icon="lock">
          {t("linkDlg.warn", { sex: chosen.patient.sex })}
        </Note>
      )}
    </ResponsiveDialog>
  )
}

/** Assign this email: the people of the mailbox; those who cannot open or answer it show disabled with the reason. The day of the reminder is kept; nothing sends it yet. */
export function LiveAssignDialog({ thread, onDone, onOpenChange }: { thread: Pick<ApiMailThread, "id" | "assignee">; onDone: (to: ApiMailAssignee) => void; onOpenChange: (open: boolean) => void }) {
  const { t, pick, personName } = useLive()
  const tc = useTranslations("common")
  const [data, setData] = React.useState<{ attempt: number; people: ApiMailCandidate[] | null }>({ attempt: -1, people: null })
  const [attempt, setAttempt] = React.useState(0)
  const [picked, setPicked] = React.useState("")
  const [note, setNote] = React.useState("")
  const [remind, setRemind] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    const stop = new AbortController()
    listMailAssignees(thread.id, stop.signal)
      .then((r) => {
        if (!stop.signal.aborted) setData({ attempt, people: r.data })
      })
      .catch(() => {
        if (!stop.signal.aborted) setData({ attempt, people: null })
      })
    return () => stop.abort()
  }, [thread.id, attempt])

  const loading = data.attempt !== attempt
  const people = data.people ?? []
  const able = people.filter((p) => p.why_not === null)
  const who = able.find((p) => String(p.id) === picked) ?? able.find((p) => p.id !== thread.assignee?.id)

  const save = () => {
    setTried(true)
    if (!who || busy) return
    setBusy(true)
    assignMailThread(thread.id, who.id, note.trim() || null, remind)
      .then((r) => {
        toast.success(t("toasts.assigned", { name: personName(r.data) }), { description: t("assign.sub") })
        onOpenChange(false)
        onDone(r.data)
      })
      .catch(() => {
        setBusy(false)
        toast.error(t("inboxLive.assignFailed"), { description: t("inboxLive.saveFailedText"), retry: save })
      })
  }

  const sub = (p: ApiMailCandidate) => {
    if (p.why_not) return t(p.why_not === "cant_open" ? "assign.cantOpen" : "assign.cantReply")
    if (thread.assignee?.id === p.id) return t("assign.current")
    return p.title_en || p.title_ar ? t("assign.load", { team: pick(p.title_en, p.title_ar), n: p.load }) : t("inboxLive.people", { n: p.load })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("assign.title")}
      description={t("assign.sub")}
      icon="user-tag"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} disabled={busy || loading}>
          {t("actions.assign")}
        </Button>
      }
    >
      {tried && !who && <Note tone="destructive">{t("assign.strip")}</Note>}
      {loading ? (
        <div aria-busy="true">
          {[0, 1, 2].map((i) => (
            <SkeletonRow key={i} cells={[32, 180]} />
          ))}
        </div>
      ) : data.people === null ? (
        <LoadFailed title={t("inboxLive.peopleFailed")} onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <ChoiceGroup value={who ? String(who.id) : ""} onValueChange={setPicked} aria-label={t("assign.title")}>
          {people.map((p) => (
            <ChoiceCard key={p.id} value={String(p.id)} disabled={p.why_not !== null} lead={<PersonAvatar initials={initialsOf(personName(p))} />} title={personName(p)} sub={sub(p)} />
          ))}
        </ChoiceGroup>
      )}
      <Field label={t("assign.note")}>
        <Textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={t("assign.notePh")} rows={3} />
      </Field>
      <div className="flex flex-col gap-1">
        <CheckRow label={t("assign.remindM")} checked={remind} onChange={setRemind} />
        <span className="text-xs text-muted-foreground">{t("inboxLive.reminder", { label: tc("availability.notAvailable") })}</span>
      </div>
    </ResponsiveDialog>
  )
}
