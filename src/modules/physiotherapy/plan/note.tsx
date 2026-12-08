"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { HOME_PROGRAMS, LAST_NOTE_0242, NOTE_0242, NOTE_0242_AR, PT_TODAY, SIGNER, timeOf } from "../data"
import { planHref } from "../href"
import { saveDraft, sessionEnds, signNote, submitNote } from "../machine"
import { Notice, PtChip } from "../parts"
import { ptCan } from "../roles"
import { applySession } from "../store"
import { usePtText } from "../text"
import type { Session, SoapNote } from "../types"
import { RedFlagBanner, ReportBanner } from "./assessment"
import { PlanPage, usePlanPage } from "./frame"

type Part = "subjective" | "objective" | "treatment" | "plan"
const PARTS: Part[] = ["subjective", "objective", "treatment", "plan"]
const BLANK: SoapNote = { subjective: "", objective: "", treatment: "", assessment: "", plan: "" }

/** The note as the form starts: what was saved, in Arabic when it's still the design's sample text. */
function startNote(s: Session | undefined, ar: boolean): SoapNote {
  const n = s?.note ?? BLANK
  if (ar && s?.note && s.note.subjective === NOTE_0242.subjective) return { ...n, ...NOTE_0242_AR, plan: n.plan }
  return n
}

/**
 * Plan page · Session notes: the SOAP note of the plan's current session — Subjective, Objective, Treatment and Plan
 * (note, detail, last session, change) plus Assessment. Save draft keeps it private; Sign note closes the session (a
 * therapist without the sign permission sends it to the senior therapist instead). Report a red flag while it runs.
 */
export function PlanNotes() {
  const { session: s } = usePlanPage()
  const { ar } = usePtText()
  // The form starts over when the session or the language changes, not on every store update.
  return <NotesBody key={`${s?.id ?? "none"}-${ar}`} />
}

function NotesBody() {
  const t = useTranslations("physiotherapy.note")
  const { plan: p, session: s, open } = usePlanPage()
  const { ar } = usePtText()
  const [note, setNote] = React.useState<SoapNote>(() => startNote(s, ar))
  const [tried, setTried] = React.useState(false)

  const signed = s?.status === "done" || !!s?.note?.signedAt
  const editable = !!s && !signed && ["in_session", "note_to_write"].includes(s.status) && ptCan("write")
  const canSign = ptCan("sign")
  const save = () => {
    if (!s) return
    const step = applySession(s.id, (x) => saveDraft(x, note))
    if (step.ok) toast.success(t("draft"), { description: t("draftText") })
  }
  const sign = () => {
    if (!s) return
    setTried(true)
    if (!note.plan.trim()) return
    if (!canSign) {
      const step = applySession(s.id, (x) => submitNote(x, note))
      if (step.ok) toast.success(t("submitted"), { description: t("submittedText") })
      return
    }
    const step = applySession(s.id, (x) => signNote(x, note, SIGNER))
    if (step.ok) toast.success(t("signed"), { description: t("signedText", { n: s.n }) })
  }

  const actions = editable ? (
    <>
      <Button variant="outline" onClick={save}>
        {t("save")}
      </Button>
      <Button onClick={sign} data-flow="pt-note-sign">
        <Icon name="tick-circle" size={24} />
        {t(canSign ? "sign" : "submit")}
      </Button>
    </>
  ) : undefined

  return (
    <PlanPage actions={actions} side>
      <RedFlagBanner plan={p} />
      <ReportBanner plan={p} />
      {!s || s.status === "upcoming" || s.status === "checked_in" || s.status === "missed" ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="note-2"
            title={t("none")}
            description={t("noneText")}
            className="py-12"
            actions={
              s && (s.status === "checked_in" || s.status === "upcoming") && ptCan("session") ? (
                <Button onClick={() => open("start", s.id)} disabled={!!p.pausedReason}>
                  {t("start")}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <NoteCard session={s} note={note} setNote={setNote} editable={editable} tried={tried} />
      )}
    </PlanPage>
  )
}

function NoteCard({ session: s, note, setNote, editable, tried }: { session: Session; note: SoapNote; setNote: React.Dispatch<React.SetStateAction<SoapNote>>; editable: boolean; tried: boolean }) {
  const t = useTranslations("physiotherapy.note")
  const { plan: p, open } = usePlanPage()
  const { b, staffName, ar } = usePtText()
  const dates = useDates()
  const last = p.id === "PT-0242" ? LAST_NOTE_0242 : null
  const filled = PARTS.filter((k) => note[k].trim()).length
  const program = HOME_PROGRAMS[p.id]
  const set = (k: keyof SoapNote, v: string) => setNote((x) => ({ ...x, [k]: v }))
  const useTemplate = () => setNote((x) => ({ ...(ar ? { ...NOTE_0242, ...NOTE_0242_AR } : NOTE_0242), plan: x.plan, assessment: x.assessment || (ar ? NOTE_0242_AR.assessment! : NOTE_0242.assessment) }))
  const day = s.start.slice(0, 10) === PT_TODAY ? t("today") : dates.dayMonth(s.start)
  const when = s.startedAt ? `${timeOf(s.startedAt)}–${timeOf(sessionEnds(s))}` : timeOf(s.start)
  const running = s.status === "in_session"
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
            <bdi>{t("text", { day, time: when, room: s.room ? b(s.room) : "—", therapist: staffName(s.therapistId) })}</bdi>
          </p>
        </div>
        {running && ptCan("redFlag") && (
          <Button variant="outline" size="sm" className="border-destructive/40 text-destructive hover:text-destructive" onClick={() => open("redFlag", s.id)} data-flow="pt-red-flag">
            <Icon name="danger" size={20} />
            {t("redFlag")}
          </Button>
        )}
        {editable && (
          <Button variant="outline" size="sm" onClick={useTemplate} data-flow="pt-note-template">
            <Icon name="refresh" size={20} />
            {t("template")}
          </Button>
        )}
      </header>

      {editable ? (
        <Notice tone={tried && !note.plan.trim() ? "destructive" : "info"}>{filled < 4 ? t("filled", { n: filled }) : t("allFilled")}</Notice>
      ) : (
        s.note?.signedAt && (
          <div data-flow="pt-note-signed">
            <Notice tone="success">
              <bdi>{t("signedBy", { name: staffName(s.note.signedBy ?? SIGNER), time: timeOf(s.note.signedAt) })}</bdi>
            </Notice>
          </div>
        )
      )}
      {s.note?.submittedAt && !s.note.signedAt && <Notice tone="info">{t("waitingSign")}</Notice>}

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
              const detail = k === "plan" ? "" : note[`${k}Detail` as keyof SoapNote]
              const change = last?.change[k]
              const highlight = k === "plan" && editable
              return (
                <tr key={k} className={cn("border-t", highlight && "bg-warning-soft/60")}>
                  <th scope="row" className={cn(td, "text-start font-medium text-foreground")}>
                    {t(`part.${k}`)}
                  </th>
                  <td className={td}>
                    {editable ? (
                      <Textarea
                        data-flow={`pt-note-${k}`}
                        rows={2}
                        value={note[k]}
                        onChange={(e) => set(k, e.target.value)}
                        placeholder={k === "plan" ? t("planHint") : undefined}
                        aria-label={t(`part.${k}`)}
                        aria-invalid={(k === "plan" && tried && !note.plan.trim()) || undefined}
                        className="min-h-0 resize-none py-1.5"
                      />
                    ) : (
                      <span className="text-foreground">{note[k] || "—"}</span>
                    )}
                  </td>
                  <td className={cn(td, "text-xs text-muted-foreground")}>{(detail as string) || "—"}</td>
                  <td className={cn(td, "text-xs text-muted-foreground")}>{last ? b(last[k]) : "—"}</td>
                  <td className={td}>{change === "better" ? <PtChip tone="warning">{t("better")}</PtChip> : change === "worse" ? <PtChip tone="destructive">{t("worse")}</PtChip> : <span className="text-muted-foreground">—</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {last && program && (
        <Notice tone="warning" icon="info-circle">
          {t("compare", { n: s.n - 1, done: program.items[0]?.done ?? 0 })}
        </Notice>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="pt-assessment" className="text-xs font-medium text-foreground">
          {t("part.assessment")}
        </label>
        {editable ? (
          <Textarea id="pt-assessment" data-flow="pt-note-assessment" rows={3} value={note.assessment} onChange={(e) => set("assessment", e.target.value)} />
        ) : (
          <p className="rounded-lg bg-muted p-3 text-sm text-foreground">{note.assessment || "—"}</p>
        )}
      </div>
      {!editable && s.status === "note_to_write" && !ptCan("write") && (
        <Button variant="outline" asChild className="w-fit">
          <Link href={planHref(p.id)}>{t("back")}</Link>
        </Button>
      )}
    </section>
  )
}
