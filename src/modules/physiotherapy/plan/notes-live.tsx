"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import {
  ApiError,
  getPhysioNote,
  listPhysioNotes,
  savePhysioNote,
  sendPhysioNote,
  signPhysioNote,
  type ApiPhysioName,
  type ApiPhysioNoteList,
  type ApiPhysioNotePage,
  type ApiPhysioNoteRow,
  type ApiPhysioNoteText,
  type ApiPhysioPlanFrame,
} from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { Pagination } from "@/components/ds/module-controls"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { riyadhTime, riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { UnsavedDialog, useLeaveGuard } from "@/modules/patients/edit/leave-guard"
import { refusalOf, useStepError } from "../dialogs/step-error"
import { Notice, PtCard, PtChip, ltrRun } from "../parts"
import { usePtText } from "../text"
import { FlagBanners, PausedNote } from "./assessment-live"
import { PlanPageLive, riyadhDay, useApiName, usePlanLive, useWhen } from "./frame-live"

const RedFlagLive = dynamic(() => import("../dialogs/red-flag-live").then((m) => m.RedFlagLive), { ssr: false })
const SignNoteLive = dynamic(() => import("../dialogs/note-live").then((m) => m.SignNoteLive), { ssr: false })
const SendBackLive = dynamic(() => import("../dialogs/note-live").then((m) => m.SendBackLive), { ssr: false })
const AddendumLive = dynamic(() => import("../dialogs/note-live").then((m) => m.AddendumLive), { ssr: false })

type Part = "subjective" | "objective" | "treatment" | "plan"
const PARTS: Part[] = ["subjective", "objective", "treatment", "plan"]
const TEXTS = ["subjective", "objective", "treatment", "assessment", "plan", "subjective_detail", "objective_detail", "treatment_detail", "plan_detail"] as const
/** The sessions that took place: they have a note, or wait for one. */
const USED = ["in_session", "note_to_write", "done"]

const formOf = (n: ApiPhysioNotePage["note"]) => Object.fromEntries(TEXTS.map((k) => [k, n?.[k] ?? ""])) as ApiPhysioNoteText
const same = (a: ApiPhysioNoteText, b: ApiPhysioNoteText) => TEXTS.every((k) => a[k] === b[k])

/** The session of the address, else the one of today or that runs, else the last one that took place, else the next booking. */
function sessionOf(p: ApiPhysioPlanFrame, wanted: string | null) {
  const byTime = [...p.sessions].sort((a, z) => a.start_at.localeCompare(z.start_at))
  return (
    byTime.find((s) => s.no === wanted) ??
    byTime.find((s) => s.no === p.current?.no) ??
    byTime.filter((s) => USED.includes(s.status)).at(-1) ??
    byTime.find((s) => s.status === "checked_in" || s.status === "upcoming") ??
    null
  )
}

/** The sessions with the state of their note, 20 a page. `reload` reads the page again after a step. */
function useNoteList(no: string) {
  const [page, setPage] = React.useState(1)
  const [got, setGot] = React.useState<ApiPhysioNoteList | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    const ctl = new AbortController()
    listPhysioNotes(no, page, ctl.signal).then(
      (res) => {
        setGot(res)
        setFailed(false)
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [no, page, attempt])
  const reload = React.useCallback(() => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }, [])
  return { got, failed, page, setPage, reload }
}
type NoteList = ReturnType<typeof useNoteList>

/**
 * Plan page · Session notes on the real API: the note of one session (the parts, a line of detail, the last signed note and what changed), its signature
 * and addenda, and the list of the sessions. Report a red flag from the check-in until the note is signed.
 */
export function PlanNotesLive() {
  const { plan: p } = usePlanLive()
  const wanted = useSearchParams().get("session")
  const list = useNoteList(p.no)
  const s = sessionOf(p, wanted)
  if (s && USED.includes(s.status)) return <NoteBody key={s.no} no={s.no} status={s.status} list={list} />
  return <NoNote session={s} list={list} />
}

/** The session has not started (or there is none): Start session for who runs sessions, and Report a red flag from the check-in. */
function NoNote({ session: s, list }: { session: ApiPhysioPlanFrame["sessions"][number] | null; list: NoteList }) {
  const t = useTranslations("physiotherapy.note")
  const { plan: p, open, apply, refresh } = usePlanLive()
  const mayRun = useHolds("physiotherapy.sessions.run")
  const mayFlag = useHolds("physiotherapy.redflags.log")
  const guard = useLeaveGuard(false)
  const [flagging, setFlagging] = React.useState(false)
  const here = s?.status === "checked_in" && p.current?.no === s.no
  const start = here && mayRun
  const flag = here && mayFlag
  return (
    <PlanPageLive side>
      <FlagBanners p={p} onClear={() => open("clear")} />
      <PausedNote p={p} />
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="note-2"
          title={t("none")}
          description={t("noneText")}
          className="py-12"
          actions={
            start || flag ? (
              <>
                {start && (
                  <Button onClick={() => open("start")} disabled={p.status !== "active"}>
                    {t("start")}
                  </Button>
                )}
                {flag && <FlagButton onClick={() => setFlagging(true)} />}
              </>
            ) : undefined
          }
        />
      </div>
      <SessionsCard list={list} selected={s?.no ?? null} leave={guard.leave} />
      {flagging && s && (
        <RedFlagLive
          session={s.no}
          plan={p}
          onOpenChange={setFlagging}
          onDone={(next) => {
            apply(next)
            list.reload()
          }}
          onChanged={refresh}
        />
      )}
    </PlanPageLive>
  )
}

function FlagButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("physiotherapy.note")
  return (
    <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:text-destructive" onClick={onClick} data-flow="pt-red-flag">
      <Icon name="danger" size={20} />
      {t("redFlag")}
    </Button>
  )
}

function NoteBody({ no, status, list }: { no: string; status: string; list: NoteList }) {
  const t = useTranslations("physiotherapy.note")
  const tl = useTranslations("physiotherapy.plan")
  const tcm = useTranslations("common")
  const { ar } = usePtText()
  const { plan: p, open, apply, refresh } = usePlanLive()
  const name = useApiName()
  const failedStep = useStepError()
  const maySign = useHolds("physiotherapy.notes.sign")
  const [page, setPage] = React.useState<ApiPhysioNotePage | null>(null)
  const [form, setForm] = React.useState<ApiPhysioNoteText>(() => formOf(null))
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  /** Somebody saved a newer note: what is typed stays here until the person opens the new one. */
  const [conflict, setConflict] = React.useState<{ by: string } | null>(null)
  const [template, setTemplate] = React.useState<{ key: string; n: number } | null>(null)
  const [dialog, setDialog] = React.useState<"flag" | "pin" | "back" | "addendum" | null>(null)
  const shown = React.useRef<{ page: ApiPhysioNotePage; form: ApiPhysioNoteText; attempt: number } | null>(null)
  React.useEffect(() => {
    shown.current = page ? { page, form, attempt: shown.current?.attempt ?? attempt } : null
  }, [page, form, attempt])

  React.useEffect(() => {
    // A step answered with the note as it is now: nothing to read again.
    if (shown.current && shown.current.page.status === status && shown.current.attempt === attempt) return
    const ctl = new AbortController()
    getPhysioNote(no, ctl.signal).then(
      ({ data }) => {
        const before = shown.current
        // Typed text that is not saved stays, on top of the version it was typed on.
        const typed = before?.page.can.write && !same(before.form, formOf(before.page.note))
        if (before) shown.current = { ...before, attempt }
        setFailed(false)
        if (before && typed && before.page.version !== data.version) {
          setConflict({ by: "" })
          return
        }
        setPage(data)
        if (!typed || !data.can.write) setForm(formOf(data.note))
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [no, status, attempt])

  const dirty = !!page?.can.write && !same(form, formOf(page.note))
  const guard = useLeaveGuard(dirty)

  /** Show the note a step answered with, and bring the header, the banners and the list in line. What was typed while `sent` was on its way stays. */
  const settle = (next: ApiPhysioNotePage, sent?: ApiPhysioNoteText) => {
    setPage(next)
    setForm((now) => (sent && !same(now, sent) ? now : formOf(next.note)))
    setConflict(null)
    list.reload()
    if (next.status !== status || next.state === "signed") refresh()
  }
  const openAgain = () => {
    shown.current = null
    setConflict(null)
    setTemplate(null)
    setTried(false)
    setPage(null)
    setAttempt((n) => n + 1)
  }
  const refused = (e: unknown, again: () => void) => {
    if (e instanceof ApiError && e.status === 409) {
      const by = e.refused?.by
      setConflict({ by: (by && (ar ? by.name_ar : by.name_en)) || "" })
      return
    }
    if (refusalOf(e) === "incomplete") setTried(true)
    failedStep(e, { again, changed: openAgain })
  }

  /** Save what is on the screen now, also when Try again is pressed after more was typed. */
  const write = async () => {
    const now = shown.current
    if (!now) return null
    const { data } = await savePhysioNote(no, { ...now.form, version: now.page.version, template_key: template?.key || null })
    settle(data, now.form)
    return data
  }
  const save = async () => {
    if (!page || busy) return
    setBusy(true)
    try {
      await write()
      toast.success(t("draft"), { description: t("draftText") })
    } catch (e) {
      refused(e, () => void save())
    } finally {
      setBusy(false)
    }
  }
  const signed = (next: ApiPhysioNotePage) => {
    settle(next)
    toast.success(t("signed"), { description: t("signedText", { n: next.n }) })
  }
  const complete = !!page && [...PARTS, "assessment" as const].every((k) => form[k].trim())
  /** What is typed is saved first; then the note is signed, or sent to the senior therapist. */
  const finish = async () => {
    if (!page || busy) return
    setTried(true)
    if (page.can.write && !complete) return
    if (!dirty && page.version > 0) return conclude(page)
    setBusy(true)
    let next: ApiPhysioNotePage | null = null
    try {
      next = await write()
    } catch (e) {
      refused(e, () => void save())
    } finally {
      setBusy(false)
    }
    if (next) await conclude(next)
  }
  const conclude = async (pg: ApiPhysioNotePage) => {
    setBusy(true)
    try {
      if (!maySign) {
        const { data } = await sendPhysioNote(no, pg.version)
        settle(data)
        toast.success(t("submitted"), { description: t("submittedText") })
      } else if (pg.pin_required) setDialog("pin")
      else signed((await signPhysioNote(no, pg.version)).data)
    } catch (e) {
      if (e instanceof ApiError && e.status === 0 && pg.can.write) toast.error(t("signFirst"), { retry: () => void conclude(pg) })
      else refused(e, () => void conclude(pg))
    } finally {
      setBusy(false)
    }
  }

  const applyTemplate = () => {
    if (!page) return
    const from = page.last ?? page.template?.[ar ? "ar" : "en"]
    if (!from) return
    const fill = (["subjective", "objective", "treatment", "plan"] as Part[]).filter((k) => !form[k].trim() && (k === "plan" ? !!page.last?.plan.trim() : !!from[k].trim()))
    const next = { ...form }
    for (const k of fill) next[k] = k === "plan" ? page.last!.plan : from[k]
    setForm(next)
    if (fill.length > 0) setTemplate({ key: page.last ? "last" : (p.clinical?.area ?? ""), n: fill.length })
  }

  const bannersOf = (
    <>
      <FlagBanners p={p} onClear={() => open("clear")} />
      <PausedNote p={p} />
    </>
  )
  const sessions = <SessionsCard list={list} selected={no} leave={guard.leave} />

  if (!page)
    return (
      <PlanPageLive side>
        {bannersOf}
        {failed ? (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="danger"
              title={t("loadFailed")}
              description={tl("loadFailedText")}
              className="py-12"
              actions={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setFailed(false)
                    setAttempt((n) => n + 1)
                  }}
                >
                  {tcm("actions.tryAgain")}
                </Button>
              }
            />
          </div>
        ) : (
          <div className="flex flex-col gap-4 md:gap-6" role="status" aria-label={t("loading")}>
            <SkeletonCard />
            <Skeleton className="h-72 w-full rounded-xl" />
          </div>
        )}
        {sessions}
      </PlanPageLive>
    )

  const can = page.can
  const signsOnly = can.sign && !can.write
  const actions =
    can.write || signsOnly || can.send_back ? (
      <>
        {can.write && (
          <Button variant="outline" onClick={() => void save()} disabled={busy || !!conflict}>
            {t("save")}
          </Button>
        )}
        {can.send_back && (
          <Button variant="outline" onClick={() => setDialog("back")} disabled={busy || !!conflict}>
            {t("sendBack")}
          </Button>
        )}
        {(can.write || signsOnly) && (
          <Button onClick={() => void finish()} disabled={busy || !!conflict} data-flow="pt-note-sign">
            <Icon name="tick-circle" size={24} />
            {t(maySign ? "sign" : "submit")}
          </Button>
        )}
      </>
    ) : undefined
  const step = { page, onOpenChange: (o: boolean) => !o && setDialog(null), onFailed: refused }

  return (
    <PlanPageLive actions={actions} side>
      {bannersOf}
      {conflict && (
        <Notice
          tone="destructive"
          action={
            <Button variant="outline" onClick={openAgain} className="shrink-0 bg-card">
              {t("openAgain")}
            </Button>
          }
        >
          <bdi>{t("changed", { name: conflict.by || t("somebody") })}</bdi>
        </Notice>
      )}
      {page.note || can.write ? (
        <NoteCard page={page} form={form} setForm={setForm} tried={tried} template={template} onTemplate={applyTemplate} onFlag={() => setDialog("flag")} onAddendum={() => setDialog("addendum")} />
      ) : (
        <Unread page={page} writer={page.writer ? name(page.writer) : null} onFlag={() => setDialog("flag")} />
      )}
      {sessions}
      {dialog === "flag" && (
        <RedFlagLive
          session={no}
          plan={p}
          onOpenChange={step.onOpenChange}
          onDone={(next) => {
            apply(next)
            list.reload()
          }}
          onChanged={() => {
            refresh()
            setAttempt((n) => n + 1)
          }}
        />
      )}
      {dialog === "pin" && <SignNoteLive {...step} onDone={signed} />}
      {dialog === "back" && <SendBackLive {...step} onDone={settle} />}
      {dialog === "addendum" && <AddendumLive {...step} onDone={settle} />}
      <UnsavedDialog guard={guard} count={TEXTS.filter((k) => form[k] !== formOf(page.note)[k]).length} />
    </PlanPageLive>
  )
}

/** "Today 09:15–10:00 · Room 2 · name" of the session. */
function useSessionLine() {
  const t = useTranslations("physiotherapy.note")
  const dates = useDates()
  const name = useApiName()
  return (s: ApiPhysioNotePage) => {
    const at = s.started_at ?? s.start_at
    if (!at) return name(s.therapist)
    const day = riyadhDay(at) === riyadhToday() ? t("today") : dates.dayMonth(riyadhDay(at))
    const time = s.started_at && s.ended_at ? ltrRun(`${riyadhTime(s.started_at)}–${riyadhTime(s.ended_at)}`) : ltrRun(riyadhTime(at))
    return t("text", { day, time, room: s.room ?? "—", therapist: name(s.therapist) })
  }
}

/** A note that the user may not read yet: that it is not signed, and who writes it. */
function Unread({ page, writer, onFlag }: { page: ApiPhysioNotePage; writer: string | null; onFlag: () => void }) {
  const t = useTranslations("physiotherapy.note")
  const line = useSessionLine()
  const none = page.state === "none"
  return (
    <PtCard title={t("title", { n: page.n })} text={<bdi>{line(page)}</bdi>} action={page.can.flag && <FlagButton onClick={onFlag} />}>
      <EmptyState icon="note-2" title={none ? t("none") : t("unsigned")} description={none ? t("otherWrites") : writer ? <bdi>{t("writing", { name: writer })}</bdi> : t("unsignedText")} className="py-12" />
    </PtCard>
  )
}

function NoteCard({
  page: s,
  form,
  setForm,
  tried,
  template,
  onTemplate,
  onFlag,
  onAddendum,
}: {
  page: ApiPhysioNotePage
  form: ApiPhysioNoteText
  setForm: React.Dispatch<React.SetStateAction<ApiPhysioNoteText>>
  tried: boolean
  template: { key: string; n: number } | null
  onTemplate: () => void
  onFlag: () => void
  onAddendum: () => void
}) {
  const t = useTranslations("physiotherapy.note")
  const ta = useTranslations("physiotherapy.area")
  const { plan: p } = usePlanLive()
  const name = useApiName()
  const line = useSessionLine()
  const editable = s.can.write
  const filled = PARTS.filter((k) => form[k].trim()).length
  const set = (k: keyof ApiPhysioNoteText, v: string) => setForm((x) => ({ ...x, [k]: v }))
  const missing = (k: Part | "assessment") => (tried && editable && !form[k].trim()) || undefined
  const templateName = template && (template.key === "last" ? t("lastNote", { n: s.last?.n ?? 0 }) : p.clinical ? ta(p.clinical.area) : "")
  const notice = filled === 4 ? t("allFilled") : form.plan.trim() ? t("filledRest", { n: filled }) : template ? t("filledBy", { name: templateName ?? "", n: template.n }) : t("filledPlain", { n: filled })
  const th = "h-10 px-3 text-start text-xs font-medium text-muted-foreground first:ps-4"
  const td = "px-3 py-2.5 align-middle first:ps-4"
  return (
    <section aria-labelledby="pt-note" className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
      <header className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="pt-note" className="text-lg font-semibold text-foreground">
            {t("title", { n: s.n })}
          </h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            <bdi>{line(s)}</bdi>
          </p>
        </div>
        {s.can.flag && <FlagButton onClick={onFlag} />}
        {editable && (s.last || s.template) && (
          <Button variant="outline" size="sm" onClick={onTemplate} data-flow="pt-note-template">
            <Icon name="refresh" size={20} />
            {t("template")}
          </Button>
        )}
        {s.can.addendum && (
          <Button variant="outline" size="sm" onClick={onAddendum}>
            <Icon name="edit-2" size={20} />
            {t("addendum")}
          </Button>
        )}
      </header>

      {editable && s.note?.returned_note && (
        <Notice tone="warning">
          <bdi>{t("returned", { text: s.note.returned_note })}</bdi>
        </Notice>
      )}
      {editable ? (
        <Notice tone={tried && filled < 4 ? "destructive" : "info"}>
          <bdi>{notice}</bdi>
        </Notice>
      ) : (
        s.note?.signed_at && (
          <Notice flow="pt-note-signed" tone="success">
            <bdi>{t("signedBy", { name: s.note.signed_by ? name(s.note.signed_by) : "—", time: ltrRun(riyadhTime(s.note.signed_at)) })}</bdi>
          </Notice>
        )
      )}
      {s.state === "submitted" && <Notice tone="info">{t("waitingSign")}</Notice>}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[22%]" />
            <col className="w-[24%]" />
            <col className="w-[18%]" />
            <col className="w-[18%]" />
            <col className="w-[18%]" />
          </colgroup>
          <thead className="bg-muted">
            <tr>
              <th className={th}>{t("col.part")}</th>
              <th className={th}>{t("col.note")}</th>
              <th className={th}>{t("col.detail")}</th>
              <th className={th}>{t("col.last")}</th>
              <th className={th}>{t("col.change")}</th>
            </tr>
          </thead>
          <tbody>
            {PARTS.map((k) => {
              const detail = `${k}_detail` as const
              const change = k === "subjective" || k === "objective" ? s.changes[k] : null
              return (
                <tr key={k} className={cn("border-t", k === "plan" && editable && "bg-warning-soft/60")}>
                  <th scope="row" className={cn(td, "text-start font-medium text-foreground")}>
                    {t(`part.${k}`)}
                  </th>
                  <td className={td}>
                    {editable ? (
                      <Textarea
                        data-flow={`pt-note-${k}`}
                        rows={2}
                        dir="auto"
                        maxLength={5000}
                        value={form[k]}
                        onChange={(e) => set(k, e.target.value)}
                        placeholder={k === "plan" ? t("planHint") : undefined}
                        aria-label={t(`part.${k}`)}
                        aria-invalid={missing(k)}
                        className="min-h-0 resize-none py-1.5"
                      />
                    ) : (
                      <span dir="auto" className="block whitespace-pre-line text-foreground">
                        {form[k] || "—"}
                      </span>
                    )}
                  </td>
                  <td className={cn(td, "text-xs text-muted-foreground")}>
                    {editable ? (
                      <Input dir="auto" maxLength={255} value={form[detail]} onChange={(e) => set(detail, e.target.value)} aria-label={`${t(`part.${k}`)} · ${t("col.detail")}`} placeholder={t("detailHint")} />
                    ) : (
                      <bdi>{form[detail] || "—"}</bdi>
                    )}
                  </td>
                  <td className={cn(td, "text-xs text-muted-foreground")}>
                    <span dir="auto" className="block max-h-24 overflow-y-auto whitespace-pre-line">
                      {s.last?.[k] || "—"}
                    </span>
                  </td>
                  <td className={td}>
                    {change === "better" ? <PtChip tone="warning">{t("better")}</PtChip> : change === "worse" ? <PtChip tone="destructive">{t("worse")}</PtChip> : <span className="text-muted-foreground">—</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {s.compare && <Compare compare={s.compare} />}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="pt-assessment" className="text-xs font-medium text-foreground">
          {t("part.assessment")}
        </label>
        {editable ? (
          <>
            <Textarea
              id="pt-assessment"
              data-flow="pt-note-assessment"
              rows={3}
              dir="auto"
              maxLength={5000}
              value={form.assessment}
              onChange={(e) => set("assessment", e.target.value)}
              aria-invalid={missing("assessment")}
              aria-describedby={missing("assessment") && "pt-assessment-error"}
            />
            {missing("assessment") && (
              <p id="pt-assessment-error" className="text-xs text-destructive">
                {t("needAssessment")}
              </p>
            )}
          </>
        ) : (
          <p dir="auto" className="rounded-lg bg-muted p-3 text-sm whitespace-pre-line text-foreground">
            {form.assessment || "—"}
          </p>
        )}
      </div>

      {s.addenda.length > 0 && <Addenda items={s.addenda} />}
    </section>
  )
}

/** The measures of this session against the last one that has them. The days of the home program come from the patients' app, which is not connected yet. */
function Compare({ compare: c }: { compare: NonNullable<ApiPhysioNotePage["compare"]> }) {
  const t = useTranslations("physiotherapy.note")
  const tr = useTranslations("physiotherapy")
  const ts = useTranslations("physiotherapy.measure.sides")
  const tc = useTranslations("common.availability")
  const name = useApiName()
  const change = (x: { delta: number; unit: string | null }) => ltrRun(`${x.delta > 0 ? "+" : "−"}${Math.abs(x.delta)}${x.unit ? (/^[°%]/.test(x.unit) ? x.unit : ` ${x.unit}`) : ""}`)
  const items = c.items.map((x) => [name(x), x.side && ts(x.side), change(x)].filter(Boolean).join(" ")).join(tr("listSep"))
  return (
    <Notice tone="warning" icon="info-circle">
      {items && <bdi className="block">{t("compareReal", { n: c.n, items })}</bdi>}
      <span className="block" data-unavailable>
        {t("homeProgram", { done: "—" })} · {tc("thirdParty")}
      </span>
    </Notice>
  )
}

/** Under a signed note, in the order they were added: the reason, the text, who and when. The first text stays. */
function Addenda({ items }: { items: ApiPhysioNotePage["addenda"] }) {
  const t = useTranslations("physiotherapy.note")
  const ta = useTranslations("records.addendum")
  const name = useApiName()
  const when = useWhen()
  return (
    <ul className="flex flex-col gap-3 border-t pt-4">
      {items.map((a) => (
        <li key={a.id} className="flex flex-col gap-1 rounded-lg bg-muted p-3">
          <span className="text-xs font-medium text-foreground">{`${ta("text")} · ${ta(`reasons.${a.reason}`)}`}</span>
          <span dir="auto" className="text-sm whitespace-pre-line text-foreground">
            {a.text}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            <bdi>{t("addendumBy", { name: a.by ? name(a.by) : "—", when: when(a.at) })}</bdi>
          </span>
        </li>
      ))}
    </ul>
  )
}

const STATE_TONE: Record<"none" | "draft" | "submitted" | "signed" | "unsigned", StatusTone> = { none: "warning", draft: "neutral", submitted: "info", signed: "success", unsigned: "neutral" }

/** The sessions that took place, the newest first, with the state of their note. Pressing one opens its note. */
function SessionsCard({ list, selected, leave }: { list: NoteList; selected: string | null; leave: (href: string) => void }) {
  const t = useTranslations("physiotherapy.note")
  const tl = useTranslations("physiotherapy.plan")
  const tcm = useTranslations("common")
  const { plan: p } = usePlanLive()
  const name = useApiName()
  const when = useWhen()
  const { got, failed, page, setPage, reload } = list
  const state = (r: ApiPhysioNoteRow) => (r.note === "submitted" ? t("sentToSign") : t(`state.${r.note ?? "unsigned"}`))
  const sub = (r: { start_at: string; therapist: ApiPhysioName }) => `${when(r.start_at)} · ${name(r.therapist)}`
  const hrefOf = (no: string) => `${window.location.pathname}?no=${encodeURIComponent(p.no)}&session=${encodeURIComponent(no)}`
  return (
    <PtCard title={t("sessions")}>
      {!got ? (
        failed ? (
          <EmptyState
            icon="danger"
            title={t("sessionsFailed")}
            className="py-8"
            actions={
              <Button variant="outline" size="sm" onClick={reload}>
                {tcm("actions.tryAgain")}
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-3" role="status" aria-label={t("loading")}>
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )
      ) : got.data.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("sessionsNone")}</p>
      ) : (
        <>
          <ul className="flex flex-col">
            {got.data.map((r) => (
              <li key={r.no} className="border-b last:border-b-0">
                <button
                  type="button"
                  aria-current={r.no === selected || undefined}
                  onClick={() => r.no !== selected && leave(hrefOf(r.no))}
                  className={cn("flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-3 text-start outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50", r.no === selected && "bg-muted")}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium text-foreground">{tl("sessionN", { n: r.n })}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>{sub(r)}</bdi>
                    </span>
                  </span>
                  {r.addenda > 0 && <span className="text-xs text-muted-foreground tabular-nums">{t("addenda", { n: r.addenda })}</span>}
                  <StatusBadge tone={STATE_TONE[r.note ?? "unsigned"]}>{state(r)}</StatusBadge>
                </button>
              </li>
            ))}
          </ul>
          {got.meta.last_page > 1 && (
            <Pagination
              page={page}
              pageCount={got.meta.last_page}
              onPage={setPage}
              info={tcm("pagination.showing", { from: (got.meta.page - 1) * got.meta.per_page + 1, to: Math.min(got.meta.total, got.meta.page * got.meta.per_page), total: got.meta.total })}
            />
          )}
        </>
      )}
    </PtCard>
  )
}
