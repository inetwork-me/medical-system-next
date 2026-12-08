"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useDeliver, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { reachOf } from "@/lib/patient-reach"
import { sendEvent, sendNote } from "@/lib/patient-send"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { IMG_NOW, SIGNER, timeOf } from "../data"
import { criticals, isActive, sign, uncalledCriticals } from "../machine"
import { FlagChip, ImgChip, Notice, ltrRun } from "../parts"
import { imgCan } from "../roles"
import { applyStep, useImagingOrder } from "../store"
import { useImgText } from "../text"
import type { FindingFlag, ImagingExam, ImagingOrder } from "../types"

const RANK: FindingFlag[] = ["normal", "mild", "abnormal", "critical"]
const worst = (flags: (FindingFlag | undefined)[]) => flags.reduce<FindingFlag>((w, f) => (f && RANK.indexOf(f) > RANK.indexOf(w) ? f : w), "normal")

/** Report groups for a list: one line per sub-heading ("CT brain · brain"), else per exam, with the worst flag. */
export function useGroups() {
  const { b, examName } = useImgText()
  return (exams: ImagingExam[]) =>
    exams.flatMap((e) => {
      const rows = e.report?.sections ?? []
      const groups = [...new Map(rows.map((r) => [r.group ? b(r.group) : examName(e), r.group])).keys()]
      return groups.map((g) => ({ key: `${e.id}:${g}`, name: g, flag: worst(rows.filter((r) => (r.group ? b(r.group) : examName(e)) === g).map((r) => r.flag)) }))
    })
}

/**
 * Overlay · Sign and send the report?: what's being signed (each report part with its flag), what goes later, the
 * critical-call state, the "Send to the patient" block (v15.4: SMS · WhatsApp · Email · Printed + the Nabdi app), an
 * optional note. Blocked — with Log critical call — while a
 * critical finding isn't called in (Lab's critical-value rule). Swaps to the "report-signed" toast.
 */
export function SignDialog({ orderId, onOpenChange, onLogCall }: { orderId: string; onOpenChange: (open: boolean) => void; onLogCall: () => void }) {
  const o = useImagingOrder(orderId)
  return o ? <SignForm o={o} onOpenChange={onOpenChange} onLogCall={onLogCall} /> : null
}

function SignForm({ o, onOpenChange, onLogCall }: { o: ImagingOrder; onOpenChange: (open: boolean) => void; onLogCall: () => void }) {
  const t = useTranslations("imaging.sign")
  const { examName, ar, doctorName } = useImgText()
  const groups = useGroups()
  const [note, setNote] = React.useState("")
  const reach = React.useMemo(() => reachOf(o.patient), [o.patient])
  const patient = useSendToPatient(reach)
  const words = useSendWords(reach)
  const deliverIt = useDeliver()

  const active = o.exams.filter(isActive)
  const toSign = active.filter((e) => e.status === "to_sign")
  const later = active.filter((e) => e.status !== "to_sign" && e.status !== "reported")
  const reported = active.filter((e) => e.status === "to_sign" || e.status === "reported").length
  const open = uncalledCriticals(o)
  const called = criticals(o).filter((e) => e.critical?.calledAt)
  const blocked = open.length > 0
  const canSign = !blocked && toSign.length > 0 && imgCan("sign")

  const confirm = () => {
    patient.setTried(true)
    if (!canSign || !patient.valid) return
    const c = patient.choice
    const step = applyStep(o.id, (x) => sign(x, SIGNER, IMG_NOW, { event: sendEvent(c, IMG_NOW, SIGNER), note: sendNote(c, reach) }, note.trim() || undefined))
    if (!step.ok) return
    deliverIt(c, reach, { no: o.id, where: "imaging" })
    onOpenChange(false)
    toast.success(t("toast"), { description: <bdi>{words.join([doctorName(o.orderedBy), ...words.parts(c)])}</bdi> })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(o.id), n: reported, m: active.length })}</bdi>}
      icon="tick-circle"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="im-sign-save" onClick={confirm} disabled={!canSign || !patient.valid}>
          <Icon name="tick-circle" size={20} />
          {t("confirm")}
        </Button>
      }
    >
      {blocked ? (
        <Notice
          tone="destructive"
          title={t("blocked", { n: open.length })}
          action={
            imgCan("logCall") && (
              <Button variant="destructive" size="sm" onClick={onLogCall}>
                <Icon name="call-calling" size={18} />
                {t("logCall")}
              </Button>
            )
          }
        >
          {t("blockedText")}
        </Notice>
      ) : called.length > 0 ? (
        <Notice tone="info">{t("called", { n: called.length, time: timeOf(called[0].critical!.calledAt!) })}</Notice>
      ) : null}

      {toSign.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{t("nothing")}</p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-lg border">
          {groups(toSign).map((g) => (
            <li key={g.key} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
              <span className="min-w-0 flex-1 text-sm text-foreground">{g.name}</span>
              <FlagChip flag={g.flag} />
            </li>
          ))}
          {later.length > 0 && (
            <li className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1 text-sm text-muted-foreground">{later.map(examName).join(ar ? " · " : " · ")}</span>
              <ImgChip tone="muted">{t("later")}</ImgChip>
            </li>
          )}
        </ul>
      )}

      <div data-flow="im-sign-patient">
        <SendToPatient state={patient} />
      </div>

      <Field label={t("note")}>{(p) => <Textarea {...p} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("noteHint")} />}</Field>
    </ResponsiveDialog>
  )
}
