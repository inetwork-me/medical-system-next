"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Combobox } from "@/components/ds/pickers"
import { EmptyState } from "@/components/ds/states"
import { SendToPatientDialog, useSendWords } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { reachOf } from "@/lib/patient-reach"
import { sendEvent } from "@/lib/patient-send"
import { Button } from "@/components/ui/button"
import { AIDS, PT_NOW } from "../data"
import { DotLabel, Latin, PtCard, PtChip, ltrRun } from "../parts"
import { ptCan } from "../roles"
import { putProgram, usePrograms } from "../store"
import { usePtText } from "../text"
import type { HomeProgram } from "../types"
import { PlanPage, usePlanPage } from "./frame"

const AREA_DOT: Record<string, string> = { knee: "amber", balance: "violet", back_neck: "sky", shoulder: "amber", hip: "violet", ankle: "sky", neuro: "gray", pediatric: "amber", womens_health: "violet" }
const DONE_TONE = ["info", "success", "muted"] as const
const TAG_DOT: Record<string, string> = { info: "bg-success", success: "bg-success", warning: "bg-success", neutral: "bg-success" }

/**
 * Plan page · Prescriptions: the home exercise program (each exercise with its code, dose and how many days the
 * patient did it; Send to patient — SMS · WhatsApp · Email · Printed + the Nabdi app, v15.4) and Aids and advice (brace, crutches, ice, return to sport). Medicines show read-only
 * from the doctor's prescription — a physiotherapist can't prescribe drugs. Edit program adds or removes exercises
 * from the library; Print for patient prints the program with the shared document header.
 */
export function PlanPrescriptions() {
  const t = useTranslations("physiotherapy.rx")
  const { plan: p } = usePlanPage()
  const { exName } = usePtText()
  const prog = usePrograms()[p.id] as HomeProgram | undefined
  const [editing, setEditing] = React.useState(false)
  const items = prog?.items ?? []
  const print = () => toast.success(t("printed"), { description: t("printedText", { n: Math.max(1, Math.ceil(items.length / 2)) }) })
  const actions = (
    <>
      {ptCan("prescribe") && (
        <Button variant="outline" onClick={() => setEditing((v) => !v)} aria-pressed={editing} data-flow="pt-rx-edit">
          <Icon name={editing ? "tick-circle" : "edit-2"} size={24} />
          {t(editing ? "done" : "edit")}
        </Button>
      )}
      <Button onClick={print} disabled={!items.length}>
        <Icon name="printer" size={24} />
        {t("print")}
      </Button>
    </>
  )
  const [sending, setSending] = React.useState(false)
  const reach = React.useMemo(() => reachOf(p.patient), [p.patient])
  const words = useSendWords(reach)
  const tt = useTranslations("send")
  const sent = (c: Parameters<typeof sendEvent>[0]) => {
    putProgram(p.id, { planId: p.id, items, perDay: prog?.perDay ?? 2, sentToApp: c.app && reach.app, sent: sendEvent(c, PT_NOW, p.therapistId) })
    toast.success(t("sent"), { description: <bdi>{`${words.cap(words.sentBy(c))} · ${items.map((x) => exName(x.exerciseCode)).join(t("sep"))}`}</bdi> })
  }
  return (
    <PlanPage actions={actions} side>
      <ProgramCard program={prog} editing={editing} onSend={() => setSending(true)} />
      <AidsCard />
      {sending && (
        <SendToPatientDialog title={tt("program.title")} description={<bdi>{`${exName(items[0]?.exerciseCode ?? "")}${items.length > 1 ? ` +${items.length - 1}` : ""} · ${ltrRun(p.id)}`}</bdi>} reach={reach} no={p.id} where="physiotherapy" onSent={sent} onOpenChange={setSending} flow="pt-rx-sendto" />
      )}
    </PlanPage>
  )
}

function ProgramCard({ program, editing, onSend }: { program?: HomeProgram; editing: boolean; onSend: () => void }) {
  const t = useTranslations("physiotherapy.rx")
  const { plan: p } = usePlanPage()
  const words = useSendWords(React.useMemo(() => reachOf(p.patient), [p.patient]))
  const { b, exName, exercises, ar } = usePtText()
  const items = program?.items ?? []
  const perDay = program?.perDay ?? 2
  const options = exercises.filter((e) => e.active && !items.some((x) => x.exerciseCode === e.code)).map((e) => ({ value: e.code, label: `${ar ? e.nameAr : e.nameEn} · ${e.code}` }))
  const add = (code: string) => {
    const e = exercises.find((x) => x.code === code)
    if (!e) return
    putProgram(p.id, { planId: p.id, perDay, sentToApp: false, items: [...items, { exerciseCode: code, dose: e.defaultDose.text, isNew: true }] })
  }
  const remove = (code: string) => putProgram(p.id, { planId: p.id, perDay, sentToApp: false, items: items.filter((x) => x.exerciseCode !== code) })
  return (
    <PtCard
      flow="pt-rx-program"
      title={t("program")}
      text={
        items.length
          ? program?.sent
            ? t("programTextVia", { n: items.length, perDay, times: perDay, via: words.sentBy(program.sent) })
            : t(program?.sentToApp ? "programTextSent" : "programText", { n: items.length, perDay, times: perDay })
          : t("programEmpty")
      }
      action={
        items.length > 0 &&
        ptCan("prescribe") && (
          <Button variant="outline" size="sm" onClick={onSend} data-flow="pt-rx-send">
            <Icon name="send-2" size={20} />
            {t("send")}
          </Button>
        )
      }
    >
      {items.length === 0 && !editing ? (
        <EmptyState icon="clipboard-text" title={t("none")} description={t("noneText")} className="py-6" />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((x, i) => {
            const e = exercises.find((y) => y.code === x.exerciseCode)
            return (
              <li key={x.exerciseCode} data-flow={x.isNew ? "pt-rx-new" : undefined} className="flex h-full flex-col gap-3 rounded-lg border p-4">
                <div className="flex items-center gap-2">
                  <DotLabel tone={AREA_DOT[e?.area ?? "knee"]} className="min-w-0 flex-1 text-sm font-medium text-foreground">
                    {exName(x.exerciseCode)}
                  </DotLabel>
                  {editing && (
                    <Button variant="ghost" size="icon-sm" onClick={() => remove(x.exerciseCode)} aria-label={t("remove", { name: exName(x.exerciseCode) })}>
                      <Icon name="trash" size={18} />
                    </Button>
                  )}
                </div>
                <span className="flex h-9 items-center justify-center rounded-md bg-muted text-xs font-medium text-foreground">
                  <Latin>{x.exerciseCode}</Latin>
                </span>
                <p className="text-xs text-muted-foreground">{b(x.dose)}</p>
                <div className="mt-auto">
                  {x.isNew ? (
                    <PtChip tone="muted">{t("newToday")}</PtChip>
                  ) : x.done !== undefined ? (
                    <PtChip tone={DONE_TONE[i % 3]}>{t("doneDays", { n: x.done })}</PtChip>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {editing && (
        <div data-flow="pt-rx-add">
          <Combobox flow="pt-rx-pick" options={options} value="" onChange={add} placeholder={t("addFrom")} searchPlaceholder={t("addFrom")} emptyText={t("addEmpty")} />
        </div>
      )}
    </PtCard>
  )
}

function AidsCard() {
  const t = useTranslations("physiotherapy.rx")
  const { plan: p } = usePlanPage()
  const { b, doctorName } = usePtText()
  const items = AIDS[p.id]?.items ?? []
  return (
    <PtCard title={t("aids")} text={t("aidsText")}>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("noAids")}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((x) => (
            <li key={x.title.en} className="grid grid-cols-[64px_minmax(0,1fr)] items-start gap-3">
              <span className="pt-0.5 text-xs text-muted-foreground tabular-nums">{b(x.tag)}</span>
              <div className="flex items-start gap-3">
                <span aria-hidden className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", x.kind === "advice" && x.tag.en.startsWith("Wk") ? "bg-primary" : TAG_DOT[x.tone])} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
                    {b(x.title)}
                    {x.kind === "medicine" && (
                      <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                        <Icon name="lock" size={14} />
                        {t("readOnly")}
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    <bdi>{b(x.text)}</bdi>
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {items.some((x) => x.kind === "medicine") && (
        <p className="border-t pt-3 text-xs text-muted-foreground">
          <bdi>{t("medNote", { doctor: doctorName(p.referral.doctorId), no: ltrRun(p.id) })}</bdi>
        </p>
      )}
    </PtCard>
  )
}
