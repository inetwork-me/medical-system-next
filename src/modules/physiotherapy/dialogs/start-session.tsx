"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { validTime } from "@/modules/imaging/dialogs/start-scan"
import { PT_NOW, PT_TODAY, THERAPISTS, THERAPIST_ROOM, sessionExercises, timeOf } from "../data"
import { approvalShort, requestApproval, startSession } from "../machine"
import { Latin, Notice, ltrRun } from "../parts"
import { ptCan } from "../roles"
import { applyBoth, applyPlan, applySession, getPlan, useSessions, usePlans } from "../store"
import { usePtText } from "../text"

/**
 * Overlay · Start session: the patient's ID checked with 2 identifiers, a tick per exercise for today (unticked ones
 * stay on today's list as "to do"), therapist, time and pain before. Stops on a paused plan; when the insurer approved
 * fewer sessions than this one, it asks for approval first. Swaps to the "session-started" toast.
 */
export function StartSessionDialog({ sessionId, onOpenChange }: { sessionId: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("physiotherapy.start")
  const tt = useTranslations("physiotherapy")
  const { b, exName, staffName } = usePtText()
  const s = useSessions().find((x) => x.id === sessionId)
  const p = usePlans().find((x) => x.id === s?.planId)
  const [ids, setIds] = React.useState(false)
  const [ticks, setTicks] = React.useState<Record<string, boolean>>(() => {
    const list = p ? sessionExercises(p) : []
    // The last exercise starts unticked (design: balance stays "to do").
    return Object.fromEntries(list.map((c, i) => [c, list.length < 3 || i < list.length - 1]))
  })
  const [therapist, setTherapist] = React.useState(s?.therapistId ?? THERAPISTS[0].key)
  const [time, setTime] = React.useState(timeOf(PT_NOW))
  const [pain, setPain] = React.useState("2")
  if (!s || !p) return null

  const short = approvalShort(p, s)
  const paused = !!p.pausedReason
  const list = Object.keys(ticks)
  const done = list.filter((c) => ticks[c])
  const todo = list.filter((c) => !ticks[c])
  const ok = ids && done.length > 0 && validTime(time) && !paused && ptCan("session")

  const start = () => {
    if (!ok) return
    if (short) applyPlan(p.id, requestApproval)
    const step = applyBoth(s.id, (x, y) => startSession(x, y, { at: `${PT_TODAY}T${time}`, therapistId: therapist, painBefore: Number(pain), done, todo }))
    if (!step.ok) return
    applySession(s.id, (x) => ({ ok: true, value: { ...x, room: x.room ?? THERAPIST_ROOM[therapist] } }))
    onOpenChange(false)
    const room = b(s.room ?? THERAPIST_ROOM[therapist])
    toast.success(t("toast"), { description: todo.length ? t("toastTodo", { room, todo: todo.map(exName).join(tt("listSep")).toLowerCase() }) : room })
    const after = getPlan(p.id)
    if (after && after.sessionsUsed - after.lastReportAt >= after.reportEvery) toast.message(t("reportDue"), { description: t("reportDueText", { n: after.sessionsUsed }) })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { name: b(p.patient.name) })}
      description={<bdi>{t("text", { no: ltrRun(p.id), n: s.n, of: p.sessionsPlanned, type: tt(`type.${p.type}`) })}</bdi>}
      icon="activity"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={start} disabled={!ok} data-flow="pt-s-confirm">
          {short ? t("approveStart") : t("confirm")}
        </Button>
      }
    >
      {paused && <Notice tone="destructive" title={t("paused")}>{t("pausedText")}</Notice>}
      {short && !paused && (
        <Notice tone="warning" title={t("approvalTitle")}>
          <bdi>{t("approvalText", { payer: p.insurer ? b(p.insurer) : "", n: p.approvedSessions ?? 0, session: s.n })}</bdi>
        </Notice>
      )}
      <label data-flow="pt-s-ids" className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm">
        <Checkbox checked={ids} onCheckedChange={(v) => setIds(v === true)} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span>{t("ids")}</span>
          <span className="text-xs text-muted-foreground">
            <bdi>
              {b(p.patient.name)} · <Latin>{p.patient.mrn}</Latin>
            </bdi>
          </span>
        </span>
      </label>

      <fieldset data-flow="pt-s-exercises" className="flex flex-col gap-2">
        <legend className="pb-1.5 text-xs font-medium text-foreground">{t("exercises")}</legend>
        <ul className="flex flex-col overflow-hidden rounded-lg border">
          {list.map((c) => (
            <li key={c} className="border-b last:border-b-0">
              <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-sm">
                <Checkbox checked={ticks[c]} onCheckedChange={(v) => setTicks((x) => ({ ...x, [c]: v === true }))} />
                <span className="min-w-0 flex-1">
                  <bdi>
                    {exName(c)} · <ExDose code={c} />
                  </bdi>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("therapist")}>
          {(f) => (
            <Select value={therapist} onValueChange={setTherapist}>
              <SelectTrigger {...f} data-flow="pt-s-therapist" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {THERAPISTS.map((x) => (
                  <SelectItem key={x.key} value={x.key}>
                    {staffName(x.key)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("time")} required>
          {(f) => (
            <Input
              {...f}
              data-flow="pt-s-time"
              inputMode="numeric"
              maxLength={5}
              placeholder="HH:MM"
              value={time}
              onChange={(e) => setTime(e.target.value.replace(/[^\d:]/g, ""))}
              aria-invalid={!validTime(time) || undefined}
              dir="ltr"
              startIcon={<Icon name="clock" size={20} />}
              className="tabular-nums rtl:text-right"
            />
          )}
        </Field>
        <Field label={t("pain")} helper={t("painAsked", { name: staffName(therapist).split(" ")[0] })} className="sm:col-span-2">
          {(f) => (
            <Select value={pain} onValueChange={setPain}>
              <SelectTrigger {...f} data-flow="pt-s-pain" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 11 }, (_, i) => (
                  <SelectItem key={i} value={String(i)}>
                    {`${i}/10`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {todo.length > 0 && (
        <Notice tone="info">
          <bdi>{t("todoNote", { todo: todo.map(exName).join(tt("listSep")) })}</bdi>
        </Notice>
      )}
    </ResponsiveDialog>
  )
}

/** "3 × 12" from the library. */
export function ExDose({ code }: { code: string }) {
  const { b, exercises } = usePtText()
  const e = exercises.find((x) => x.code === code)
  return <>{e ? b(e.defaultDose.text) : ""}</>
}
