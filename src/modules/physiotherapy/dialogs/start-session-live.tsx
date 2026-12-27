"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, getPhysioStartOptions, startPhysioSession, type ApiPhysioName, type ApiPhysioSession, type ApiPhysioStartExercise, type ApiPhysioStartOptions } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhTime, useHolds } from "@/modules/labs/worklist-source"
import { validTime } from "@/modules/imaging/dialogs/start-scan"
import { Latin, Notice, ltrRun } from "../parts"
import { usePtText } from "../text"
import { CARE_TYPE } from "../today-source"
import { ApprovalLive } from "./approval-live"

export type SessionDialogProps = { session: ApiPhysioSession; onOpenChange: (open: boolean) => void; onDone: (session: ApiPhysioSession) => void; onChanged: () => void }

const MIN_REASON = 3

/** Pain from 0 to 10. Nothing is picked in advance: the score is what the patient says. */
export function PainSelect({ value, onChange, placeholder, flow, ...control }: { value: string; onChange: (v: string) => void; placeholder: string; flow?: string; id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string; "aria-required"?: boolean }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger {...control} data-flow={flow} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {Array.from({ length: 11 }, (_, i) => (
          <SelectItem key={i} value={String(i)}>
            <bdi dir="ltr">{`${i}/10`}</bdi>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** The session line under a dialog title: plan number, session n of N and the kind of care for who may see it. */
export function useSessionText() {
  const t = useTranslations("physiotherapy.start")
  const tt = useTranslations("physiotherapy.type")
  return (s: ApiPhysioSession) => {
    const base = { no: ltrRun(s.plan.no), n: s.n, of: s.of }
    return s.plan.care_type ? t("text", { ...base, type: tt(CARE_TYPE[s.plan.care_type]) }) : t("textShort", base)
  }
}

/**
 * Overlay · Start session on the real API: today's exercises, the once-only treatments still to give, the therapists and the approval come
 * from one call when it opens. A paused plan can't start. A missing approval is shown and does not stop the session. A failed save keeps
 * everything typed.
 */
export function StartSessionLive({ session, onOpenChange, onDone, onChanged }: SessionDialogProps) {
  const t = useTranslations("physiotherapy.start")
  const ta = useTranslations("physiotherapy.approval")
  const tr = useTranslations("physiotherapy")
  const tcm = useTranslations("common")
  const { ar } = usePtText()
  const textOf = useSessionText()
  const mayEnter = useHolds("physiotherapy.approvals.edit")
  const [options, setOptions] = React.useState<ApiPhysioStartOptions | null>(null)
  const [row, setRow] = React.useState(session)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [ids, setIds] = React.useState(false)
  /** What the therapist changed. Exercises start ticked; a once-only treatment starts unticked, because ticking it adds it to the invoice. */
  const [changed, setChanged] = React.useState<string[]>([])
  const [therapist, setTherapist] = React.useState("")
  const [time, setTime] = React.useState(() => riyadhTime(Date.now()))
  const [timeError, setTimeError] = React.useState(false)
  const [therapistError, setTherapistError] = React.useState(false)
  const [pain, setPain] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [asked, setAsked] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const name = (n: ApiPhysioName) => (ar ? n.name_ar : n.name_en)

  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioStartOptions(session.no, ctl.signal).then(
      (res) => {
        setFailed(false)
        setRow(res.data)
        setOptions(res.options)
        setTherapist((x) => (res.options.therapists.some((d) => String(d.id) === x) ? x : res.options.therapist_id === null ? "" : String(res.options.therapist_id)))
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [session.no, attempt])

  const dose = (e: ApiPhysioStartExercise) => (e.sets && e.reps ? `${e.sets} × ${e.reps}` : e.reps ? `× ${e.reps}` : "")
  const items = options
    ? [
        ...options.exercises.map((e) => ({ key: `e${e.id}`, kind: "exercises" as const, id: e.id, label: name(e), dose: dose(e) })),
        ...options.treatments.map((x) => ({ key: `t${x.id}`, kind: "treatments" as const, id: x.id, label: name(x), dose: "" })),
      ]
    : []
  const isTicked = (x: { key: string; kind: string }) => (x.kind === "exercises") !== changed.includes(x.key)
  const ticked = items.filter(isTicked)
  const todo = items.filter((x) => !isTicked(x))
  const todoText = todo.map((x) => x.label).join(tr("listSep"))
  const idsOf = (kind: "exercises" | "treatments") => ticked.filter((x) => x.kind === kind).map((x) => x.id)
  const chosen = options?.therapists.find((x) => String(x.id) === therapist)
  const needsReason = asked || (!!chosen && !!options?.busy.includes(chosen.id))
  const approval = options?.approval
  const short = !!approval?.payer && approval.short
  const paused = !!options?.paused
  const reasonOk = !needsReason || reason.trim().length >= MIN_REASON
  const ok = !!options && !paused && ids && (!items.some((x) => x.kind === "exercises") || ticked.length > 0) && validTime(time) && !!therapist && pain !== "" && reasonOk && !saving

  const start = async () => {
    if (!ok) return
    setSaving(true)
    setTimeError(false)
    setTherapistError(false)
    try {
      const res = await startPhysioSession(session.no, {
        identifiers: true,
        therapist_id: Number(therapist),
        time: time,
        pain_before: Number(pain),
        exercises: idsOf("exercises"),
        treatments: idsOf("treatments"),
        double_reason: needsReason ? reason.trim() : undefined,
      })
      onOpenChange(false)
      onDone(res.data)
      const room = res.data.room
      toast.success(t("toast"), { description: todo.length ? (room ? t("toastTodo", { room, todo: todoText }) : t("todoNote", { todo: todoText })) : (room ?? undefined) })
      if (res.report_due) toast.message(t("reportDue"), { description: t("reportDueText", { n: res.data.n }) })
    } catch (e) {
      setSaving(false)
      const why = e instanceof ApiError ? e.reason : undefined
      if (why === "time_in_future") return setTimeError(true)
      if (why === "double_reason") return setAsked(true)
      if (why === "no_therapist") return setTherapistError(true)
      if (e instanceof ApiError && (e.status === 409 || why === "paused" || why === "plan_closed")) {
        toast.warning(t(why === "plan_closed" ? "closed" : "changed"))
        onChanged()
        if (why === "paused") setAttempt((n) => n + 1)
        else onOpenChange(false)
        return
      }
      toast.error(t("failed"), { description: t("failedText"), retry: () => void start() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { name: name(row.patient) })}
      description={<bdi>{textOf(row)}</bdi>}
      icon="activity"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void start()} disabled={!ok} data-flow="pt-s-confirm">
          {t("confirm")}
        </Button>
      }
    >
      {!options && failed && (
        <EmptyState
          icon="danger"
          title={t("loadFailed")}
          className="py-8"
          actions={
            <Button variant="outline" size="sm" onClick={() => (setFailed(false), setAttempt((n) => n + 1))}>
              {tcm("actions.tryAgain")}
            </Button>
          }
        />
      )}
      {!options && !failed && (
        <div className="flex flex-col gap-3" role="status" aria-label={t("loading")}>
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}
      {options && (
        <>
          {paused && (
            <Notice tone="destructive" title={t("paused")}>
              {t("pausedText")}
            </Notice>
          )}
          {short && !paused && approval?.payer && (
            <>
              <Notice tone="warning" title={t("approvalTitle")}>
                <span className="flex flex-col items-start gap-2">
                  <bdi>{approval.approved > 0 ? t("approvalText", { payer: name(approval.payer), n: approval.approved, session: row.n }) : ta("none")}</bdi>
                  <UnavailableTip reason="thirdParty">
                    <Button size="sm" variant="outline" disabled>
                      {t("approveStart")}
                    </Button>
                  </UnavailableTip>
                </span>
              </Notice>
              {mayEnter && <ApprovalLive planNo={row.plan.no} check={[]} onSaved={(c) => setOptions((o) => (o ? { ...o, approval: c.approval } : o))} />}
            </>
          )}
          <label data-flow="pt-s-ids" className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm">
            <Checkbox checked={ids} onCheckedChange={(v) => setIds(v === true)} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span>{t("ids")}</span>
              <span className="text-xs text-muted-foreground">
                <bdi>
                  {name(row.patient)} · <Latin>{row.patient.mrn}</Latin>
                </bdi>
              </span>
            </span>
          </label>

          {items.length > 0 && (
            <fieldset data-flow="pt-s-exercises" className="flex flex-col gap-2">
              <legend className="pb-1.5 text-xs font-medium text-foreground">{t("exercises")}</legend>
              <ul className="flex flex-col overflow-hidden rounded-lg border">
                {items.map((x) => (
                  <li key={x.key} className="border-b last:border-b-0">
                    <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-sm">
                      <Checkbox checked={isTicked(x)} onCheckedChange={() => setChanged((c) => (c.includes(x.key) ? c.filter((k) => k !== x.key) : [...c, x.key]))} />
                      <span className="min-w-0 flex-1">
                        {x.label}
                        {x.dose && (
                          <>
                            {" · "}
                            <Latin>{x.dose}</Latin>
                          </>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("therapist")} error={therapistError ? t("therapistError") : undefined}>
              {(f) => (
                <Select
                  value={therapist}
                  onValueChange={(v) => {
                    setTherapist(v)
                    setAsked(false)
                    setTherapistError(false)
                  }}
                >
                  <SelectTrigger {...f} data-flow="pt-s-therapist" className="w-full">
                    <SelectValue placeholder={t("therapist")} />
                  </SelectTrigger>
                  <SelectContent>
                    {options.therapists.map((x) => (
                      <SelectItem key={x.id} value={String(x.id)}>
                        {name(x)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("time")} required error={timeError ? t("timeError") : undefined}>
              {(f) => (
                <Input
                  {...f}
                  data-flow="pt-s-time"
                  inputMode="numeric"
                  maxLength={5}
                  placeholder="HH:MM"
                  value={time}
                  onChange={(e) => {
                    setTime(e.target.value.replace(/[^\d:]/g, ""))
                    setTimeError(false)
                  }}
                  aria-invalid={timeError || !validTime(time) || undefined}
                  dir="ltr"
                  startIcon={<Icon name="clock" size={20} />}
                  className="tabular-nums rtl:text-right"
                />
              )}
            </Field>
            {needsReason && (
              <Field label={t("doubleReason")} required className="sm:col-span-2">
                <Input value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} />
              </Field>
            )}
            <Field label={t("pain")} helper={chosen ? t("painAsked", { name: name(chosen).split(" ")[0] }) : undefined} required className="sm:col-span-2">
              {(f) => <PainSelect {...f} flow="pt-s-pain" value={pain} onChange={setPain} placeholder={t("painPick")} />}
            </Field>
          </div>
          {todo.length > 0 && (
            <Notice tone="info">
              <bdi>{t("todoNote", { todo: todoText })}</bdi>
            </Notice>
          )}
        </>
      )}
    </ResponsiveDialog>
  )
}
